"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/db/server";
import { recordAudit, requireTeamMember, type Profile } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/env";
import { allowedAudiences, istToIso } from "@/lib/calendar";
import { EVENT_KIND_LABELS, EVENT_KIND_VALUES, isIsoDate } from "@/lib/company";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^\d{2}:\d{2}$/;

async function parseEvent(profile: Profile, formData: FormData) {
  const title = String(formData.get("title") ?? "").trim().slice(0, 200);
  const date = String(formData.get("date") ?? "");
  const endDate = String(formData.get("end_date") ?? "") || date;
  const allDay = formData.get("all_day") === "1";
  const startTime = String(formData.get("start_time") ?? "");
  const endTime = String(formData.get("end_time") ?? "");
  const kind = String(formData.get("kind") ?? "event");
  const audience = String(formData.get("audience") ?? "everyone");
  if (title.length < 2 || !isIsoDate(date) || !isIsoDate(endDate)) return null;
  if (!allDay && !TIME.test(startTime)) return null;
  if (!(await allowedAudiences(profile)).includes(audience)) return null;

  const startsAt = istToIso(date, allDay ? "00:00" : startTime);
  let endsAt: string | null = allDay ? (endDate !== date ? istToIso(endDate) : null) : TIME.test(endTime) ? istToIso(endDate, endTime) : null;
  if (endsAt && endsAt <= startsAt) endsAt = null;
  const url = String(formData.get("meeting_url") ?? "").trim();
  const attendees = formData.getAll("attendee_ids").map(String).filter((id) => UUID.test(id)).slice(0, 50);

  return {
    title,
    description: String(formData.get("description") ?? "").trim().slice(0, 4000) || null,
    kind: EVENT_KIND_VALUES.includes(kind) ? kind : "event",
    starts_at: startsAt,
    ends_at: endsAt,
    all_day: allDay,
    location: String(formData.get("location") ?? "").trim().slice(0, 300) || null,
    meeting_url: /^https?:\/\//i.test(url) ? url.slice(0, 500) : null,
    audience,
    attendee_ids: audience === "people" || kind.endsWith("meeting") ? attendees : [],
  };
}

async function emailAttendees(actor: Profile, ids: string[], event: { title: string; kind: string; starts_at: string; location: string | null; meeting_url: string | null }) {
  if (!ids.length) return;
  const db = createClient();
  const { data } = await db.from("profiles").select("id, email").in("id", ids);
  const when = new Date(event.starts_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full", timeStyle: "short" });
  await Promise.all(
    ((data ?? []) as { id: string; email: string }[])
      .filter((person) => person.id !== actor.id)
      .map((person) =>
        sendEmail({
          to: person.email,
          subject: `${EVENT_KIND_LABELS[event.kind] ?? "Event"}: ${event.title} — ${when}`,
          text: `${actor.display_name ?? "A teammate"} added you to "${event.title}".\n\nWhen: ${when} (IST)${event.location ? `\nWhere: ${event.location}` : ""}${event.meeting_url ? `\nLink: ${event.meeting_url}` : ""}\n\nCompany calendar: ${getAppUrl()}/staff/calendar`,
        })
      )
  );
}

export async function saveEvent(formData: FormData) {
  const profile = await requireTeamMember();
  const id = String(formData.get("id") ?? "");
  const back = String(formData.get("back") ?? "/staff/calendar");
  const safeBack = back.startsWith("/staff/calendar") || back.startsWith("/admin/crm") ? back : "/staff/calendar";
  const values = await parseEvent(profile, formData);
  if (!values) redirect(`${safeBack}${safeBack.includes("?") ? "&" : "?"}error=event`);

  const db = createClient();
  if (UUID.test(id)) {
    // Policy: the creator or an admin.
    const { data } = await db.from("calendar_events").update(values).eq("id", id).select("id");
    if (!data || (data as unknown[]).length === 0) redirect(`${safeBack}${safeBack.includes("?") ? "&" : "?"}error=denied`);
    await recordAudit("update", "calendar_events", id, { title: values.title });
  } else {
    const leadId = String(formData.get("lead_id") ?? "");
    const { data } = await db
      .from("calendar_events")
      .insert({ ...values, created_by: profile.id, lead_id: UUID.test(leadId) ? leadId : null })
      .select("id")
      .maybeSingle();
    if (data) await recordAudit("create", "calendar_events", (data as { id: string }).id, { title: values.title, audience: values.audience });
  }
  if (formData.get("notify") === "1") await emailAttendees(profile, values.attendee_ids, values);

  revalidatePath("/staff/calendar");
  redirect(`${safeBack}${safeBack.includes("?") ? "&" : "?"}saved=1`);
}

export async function deleteEvent(formData: FormData) {
  await requireTeamMember();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const db = createClient();
  await db.from("calendar_events").delete().eq("id", id);
  await recordAudit("delete", "calendar_events", id);
  revalidatePath("/staff/calendar");
}

/** Creates (or replaces) the secret in the personal calendar feed URL. */
export async function rotateCalendarToken() {
  const profile = await requireTeamMember();
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const db = createClient();
  await db.from("profiles").update({ calendar_token: token }).eq("id", profile.id);
  revalidatePath("/staff/calendar");
  redirect("/staff/calendar?subscribe=1");
}
