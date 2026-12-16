"use server";

import { saveLead } from "@/lib/lead-dedupe";
import { suppressedAmong } from "@/lib/compliance";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/db/server";
import { recordAudit, requirePermission } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { mailboxFor, mailboxesFor, sendFromMailbox } from "@/lib/mail";
import { getAppUrl } from "@/lib/env";
import { istToIso } from "@/lib/calendar";
import { PROJECT_STAGE_VALUES, REFERRAL_STATUS_VALUES, REFERRER_TYPE_VALUES, isIsoDate } from "@/lib/company";
import { LEAD_SOURCES } from "@/lib/crm";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const money = (value: FormDataEntryValue | null) => {
  const number = Number(String(value ?? "").replace(/[,\s₹]/g, ""));
  return Number.isFinite(number) && number > 0 ? Math.round(number * 100) / 100 : null;
};

function revalidateLead(id: string) {
  revalidatePath("/admin/crm");
  revalidatePath("/admin/crm/leads");
  revalidatePath(`/admin/crm/leads/${id}`);
  revalidatePath("/staff/pay");
  revalidatePath("/staff");
}

/** Deal value, advance and the after-sale stage. Commission follows automatically (lib/db/hooks.ts syncCommission). */
export async function updateDeal(formData: FormData) {
  await requirePermission("crm");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const stage = String(formData.get("project_stage") ?? "");
  const advance = Number(formData.get("advance_percent") ?? "");

  const db = createClient();
  const changes: Record<string, unknown> = {
    deal_value: money(formData.get("deal_value")),
    advance_percent: Number.isFinite(advance) && advance > 0 && advance <= 100 ? advance : null,
    project_stage: (PROJECT_STAGE_VALUES as string[]).includes(stage) ? stage : null,
  };
  if (changes.project_stage && changes.project_stage !== "cancelled") changes.status = "won";
  const { error } = await db.from("crm_leads").update(changes).eq("id", id);
  if (!error) {
    await db.from("crm_activities").insert({
      lead_id: id,
      kind: "note",
      summary: `Deal updated: ${changes.project_stage ?? "no stage"}${changes.deal_value ? `, value ${changes.deal_value}` : ""}${changes.advance_percent ? `, ${changes.advance_percent}% advance` : ""}.`,
    });
    await recordAudit("deal", "crm_leads", id, changes);
  }
  revalidateLead(id);
  redirect(`/admin/crm/leads/${id}?${error ? "error=deal" : "saved=1"}#deal`);
}

/** Books a meeting with the partners: a sales-meeting calendar event, the lead moves to "Meeting", attendees get an email. */
export async function scheduleMeeting(formData: FormData) {
  const actor = await requirePermission("crm");
  const id = String(formData.get("lead_id") ?? "");
  const date = String(formData.get("date") ?? "");
  const time = String(formData.get("time") ?? "");
  if (!UUID.test(id) || !isIsoDate(date) || !/^\d{2}:\d{2}$/.test(time)) redirect(`/admin/crm/leads/${id}?error=meeting#meeting`);
  const minutes = Math.min(240, Math.max(15, Number(formData.get("duration") ?? 30) || 30));
  const attendees = formData.getAll("attendee_ids").map(String).filter((value) => UUID.test(value)).slice(0, 20);
  const mode = String(formData.get("mode") ?? "");
  const location = String(formData.get("location") ?? "").trim().slice(0, 300) || null;
  const url = String(formData.get("meeting_url") ?? "").trim();

  const db = createClient();
  const { data: lead } = await db.from("crm_leads").select("company, contact_name, phone, email, notes, research_notes").eq("id", id).maybeSingle();
  if (!lead) redirect("/admin/crm/leads?error=missing");
  const startsAt = istToIso(date, time);
  const endsAt = new Date(Date.parse(startsAt) + minutes * 60_000).toISOString();
  const title = `${mode === "client_meeting" ? "Meeting" : "Sales meeting"}: ${lead.company}`;
  const description = [
    lead.contact_name && `With ${lead.contact_name}${lead.phone ? ` (${lead.phone})` : ""}`,
    String(formData.get("agenda") ?? "").trim().slice(0, 2000),
    lead.research_notes && `Research: ${String(lead.research_notes).slice(0, 1500)}`,
    `Lead: ${getAppUrl()}/admin/crm/leads/${id}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  await db.from("calendar_events").insert({
    title,
    description,
    kind: "sales_meeting",
    starts_at: startsAt,
    ends_at: endsAt,
    location,
    meeting_url: /^https?:\/\//i.test(url) ? url.slice(0, 500) : null,
    audience: "sales",
    attendee_ids: [...new Set([actor.id, ...attendees])],
    lead_id: id,
    created_by: actor.id,
  });
  await db.from("crm_leads").update({ meeting_at: startsAt, status: "meeting", next_follow_up: date }).eq("id", id);
  await db.from("crm_activities").insert({
    lead_id: id,
    kind: "meeting",
    outcome: "meeting_booked",
    summary: `Meeting scheduled for ${new Date(startsAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}.`,
    created_by: actor.id,
  });

  if (attendees.length) {
    const { data: people } = await db.from("profiles").select("id, email").in("id", attendees);
    const when = new Date(startsAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full", timeStyle: "short" });
    await Promise.all(
      ((people ?? []) as { id: string; email: string }[])
        .filter((person) => person.id !== actor.id)
        .map((person) =>
          sendEmail({
            to: person.email,
            subject: `${title} — ${when}`,
            text: `${actor.display_name ?? "The sales team"} booked a meeting with ${lead.company} for ${when} (IST), ${minutes} minutes.${location ? `\nWhere: ${location}` : ""}${/^https?:/.test(url) ? `\nLink: ${url}` : ""}\n\n${description}`,
          })
        )
    );
  }
  await recordAudit("meeting", "crm_leads", id, { starts_at: startsAt });
  revalidateLead(id);
  revalidatePath("/staff/calendar");
  redirect(`/admin/crm/leads/${id}?saved=meeting#meeting`);
}

/** Sends an email to the lead from the platform and logs it on the timeline. */
export async function sendLeadEmail(formData: FormData) {
  const actor = await requirePermission("crm");
  const id = String(formData.get("lead_id") ?? "");
  const subject = String(formData.get("subject") ?? "").trim().slice(0, 200);
  const body = String(formData.get("body") ?? "").trim().slice(0, 8000);
  if (!UUID.test(id)) return;

  const db = createClient();
  const { data: lead } = await db.from("crm_leads").select("email").eq("id", id).maybeSingle();
  const to = String(lead?.email ?? "");
  if (!EMAIL.test(to) || subject.length < 2 || body.length < 10) redirect(`/admin/crm/leads/${id}?error=email#outreach`);
  // Sales email is commercial: never write to someone who opted out.
  if ((await suppressedAmong([to])).size > 0) redirect(`/admin/crm/leads/${id}?error=optout#outreach`);

  // From a LYNVO mailbox (sales@, hello@, your own) when one is picked: the reply lands in Mail.
  // With none picked, a sales (outreach) mailbox is used, so the email carries the opt-out link,
  // postal address and List-Unsubscribe header that keep sales mail out of spam.
  const picked = formData.get("mailbox_id") ? await mailboxFor(actor, String(formData.get("mailbox_id"))) : null;
  const mailbox = picked ?? (await mailboxesFor(actor)).find((box) => box.outreach) ?? null;
  let sent: boolean;
  let failure = "send";
  if (mailbox) {
    const result = await sendFromMailbox({
      mailbox,
      senderId: actor.id,
      senderName: actor.display_name && !actor.display_name.includes("@") ? actor.display_name : "LYNVO",
      to: [to],
      cc: [],
      subject,
      text: body,
    });
    sent = result.ok;
    if (!result.ok) failure = `mailbox&why=${encodeURIComponent(result.message)}`;
  } else {
    sent = await sendEmail({ to, subject, text: body, replyTo: actor.email });
  }
  if (sent) {
    await db.from("crm_activities").insert({
      lead_id: id,
      kind: "email",
      outcome: "sent",
      summary: `Emailed “${subject}”${mailbox ? ` from ${mailbox.address}` : ""}\n\n${body.slice(0, 1500)}`,
      follow_up_on: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10),
      created_by: actor.id,
    });
  }
  revalidateLead(id);
  redirect(`/admin/crm/leads/${id}?${sent ? "logged=1" : `error=${failure}`}#outreach`);
}

// ---------------------------------------------------------------- referrals

export async function saveReferral(formData: FormData) {
  const actor = await requirePermission("crm");
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "new");
  const type = String(formData.get("referrer_type") ?? "client");
  const values = {
    referrer_name: String(formData.get("referrer_name") ?? "").trim().slice(0, 160),
    referrer_contact: String(formData.get("referrer_contact") ?? "").trim().slice(0, 200) || null,
    referrer_type: REFERRER_TYPE_VALUES.includes(type) ? type : "other",
    prospect_name: String(formData.get("prospect_name") ?? "").trim().slice(0, 160),
    prospect_contact: String(formData.get("prospect_contact") ?? "").trim().slice(0, 200) || null,
    job: String(formData.get("job") ?? "").trim().slice(0, 500) || null,
    notes: String(formData.get("notes") ?? "").trim().slice(0, 4000) || null,
    value: money(formData.get("value")),
    status: REFERRAL_STATUS_VALUES.includes(status) ? status : "new",
    reward_note: String(formData.get("reward_note") ?? "").trim().slice(0, 500) || null,
  };
  if (values.referrer_name.length < 2 || values.prospect_name.length < 2) redirect("/admin/crm/referrals?error=fields");

  const db = createClient();
  if (UUID.test(id)) await db.from("crm_referrals").update(values).eq("id", id);
  else await db.from("crm_referrals").insert({ ...values, created_by: actor.id });
  revalidatePath("/admin/crm/referrals");
  redirect("/admin/crm/referrals?saved=1");
}

/** Adds the referred job to the pipeline as a lead (source: referral) and links it. */
export async function referralToLead(formData: FormData) {
  const actor = await requirePermission("crm");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const db = createClient();
  const { data: referral } = await db.from("crm_referrals").select("*").eq("id", id).maybeSingle();
  if (!referral) redirect("/admin/crm/referrals?error=missing");
  if (referral.lead_id) redirect(`/admin/crm/leads/${referral.lead_id}`);
  const contact = String(referral.prospect_contact ?? "");
  const savedLead = await saveLead({
      company: referral.prospect_name,
      phone: /\d{6,}/.test(contact.replace(/\D/g, "")) && !contact.includes("@") ? contact : null,
      email: EMAIL.test(contact) ? contact : null,
      source: LEAD_SOURCES.some((source) => source.value === "referral") ? "referral" : "other",
      notes: [`Referred by ${referral.referrer_name}${referral.referrer_contact ? ` (${referral.referrer_contact})` : ""}.`, referral.job, referral.notes].filter(Boolean).join("\n"),
      estimated_value: referral.value,
      priority: "high",
      owner_id: actor.id,
      created_by: actor.id,
    });
  const lead = "error" in savedLead ? null : { id: savedLead.id };
  if (!lead) redirect("/admin/crm/referrals?error=lead");
  await db.from("crm_referrals").update({ lead_id: lead.id, status: referral.status === "new" ? "contacted" : referral.status }).eq("id", id);
  revalidatePath("/admin/crm/referrals");
  redirect(`/admin/crm/leads/${lead.id}?created=1`);
}

export async function deleteReferral(formData: FormData) {
  await requirePermission("crm");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const db = createClient();
  await db.from("crm_referrals").delete().eq("id", id);
  revalidatePath("/admin/crm/referrals");
}
