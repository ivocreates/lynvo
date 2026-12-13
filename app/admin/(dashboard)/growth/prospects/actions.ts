"use server";

import { registerLeadKeys, type LeadInput } from "@/lib/lead-dedupe";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAudit, requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { AiUnavailable, draftSequence } from "@/lib/ai";
import { isEmail } from "@/lib/mail";
import { researchCompany, sendable, type EmailCandidate, type Person, type Signal } from "@/lib/growth/research";
import { nextWindow, type Sequence } from "@/lib/growth/sequences";

const UUID = /^[0-9a-f-]{36}$/i;
/** Mailbox ids are slugs such as "mbx-sales" (migration 0008) or UUIDs. */
const ID = /^[\w-]{1,64}$/;
type Result = { ok: boolean; message: string };
export type ResearchResult = { ok: true; signals: Signal[]; people: Person[]; emails: EmailCandidate[]; savedEmail: string | null } | { ok: false; message: string };

/** Research one lead's website and save what was found (never overwrites what a person typed). */
export async function researchLead(leadId: string): Promise<ResearchResult> {
  await requirePermission("prospecting");
  if (!UUID.test(leadId)) return { ok: false, message: "Unknown lead." };
  const db = createAdminClient();
  const { data } = await db.from("crm_leads").select("id, website, contact_name, designation, email, email_status").eq("id", leadId).maybeSingle();
  const lead = data as { id: string; website: string | null; contact_name: string | null; designation: string | null; email: string | null; email_status: string | null } | null;
  if (!lead) return { ok: false, message: "Unknown lead." };
  if (!lead.website) return { ok: false, message: "This lead has no website to research. Add one on the lead first." };

  const research = await researchCompany({ website: lead.website, contactName: lead.contact_name, knownEmail: lead.email });
  const updates: Record<string, unknown> = { signals: research.signals.map(({ key, label, pitch }) => ({ key, label, pitch })), researched_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  const person = research.people[0];
  if (!lead.contact_name && person) Object.assign(updates, { contact_name: person.name, ...(lead.designation ? {} : { designation: person.role }) });
  let savedEmail: string | null = null;
  if (!lead.email && research.best) {
    savedEmail = research.best.email;
    Object.assign(updates, { email: research.best.email, email_status: research.best.status });
  } else if (lead.email) {
    const match = research.emails.find((candidate) => candidate.email === lead.email!.toLowerCase());
    if (match && match.status !== "manual") updates.email_status = match.status;
    else if (!lead.email_status) updates.email_status = "manual";
  }
  await db.from("crm_leads").update(updates).eq("id", leadId);
  const { data: fresh } = await db.from("crm_leads").select("company, phone, email, website, city").eq("id", leadId).maybeSingle();
  if (fresh) await registerLeadKeys(leadId, fresh as LeadInput);
  revalidatePath("/admin/growth/prospects");
  return { ok: true, signals: research.signals, people: research.people, emails: research.emails, savedEmail };
}

/** Choose or confirm the address a sequence may send to. "manual" = a person vouches for it. */
export async function setLeadEmail(leadId: string, email: string, status: "manual" | "valid" | "risky" | "guess"): Promise<Result> {
  await requirePermission("prospecting");
  const clean = email.trim().toLowerCase();
  if (!UUID.test(leadId) || !isEmail(clean)) return { ok: false, message: "Enter a valid email." };
  const db = createAdminClient();
  await db.from("crm_leads").update({ email: clean, email_status: status, updated_at: new Date().toISOString() }).eq("id", leadId);
  const { data: fresh } = await db.from("crm_leads").select("company, phone, email, website, city").eq("id", leadId).maybeSingle();
  if (fresh) await registerLeadKeys(leadId, fresh as LeadInput);
  revalidatePath("/admin/growth/prospects");
  return { ok: true, message: status === "manual" ? "Email confirmed: sequences may use it." : "Email saved." };
}

// ---------------------------------------------------------------- sequences

const stepSchema = z.object({ delayDays: z.coerce.number().int().min(0).max(60), subject: z.string().max(200), body: z.string().trim().min(10).max(4000) });
const sequenceSchema = z.object({
  id: z.string().regex(UUID).optional(),
  name: z.string().trim().min(1).max(100),
  mailbox_id: z.string().regex(ID),
  steps: z.array(stepSchema).min(1).max(6),
  daily_limit: z.coerce.number().int().min(1).max(200),
  window_start: z.coerce.number().int().min(0).max(23),
  window_end: z.coerce.number().int().min(1).max(24),
  weekdays_only: z.boolean(),
});

export async function saveSequence(input: z.input<typeof sequenceSchema>): Promise<Result & { id?: string }> {
  const actor = await requirePermission("prospecting");
  const parsed = sequenceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0] ? `${parsed.error.issues[0].path.join(".")}: ${parsed.error.issues[0].message}` : "Check the fields." };
  if (parsed.data.window_end <= parsed.data.window_start) return { ok: false, message: "The sending window must end after it starts." };
  const db = createAdminClient();
  const { data: mailbox } = await db.from("mailboxes").select("id, outreach, active").eq("id", parsed.data.mailbox_id).maybeSingle();
  const box = mailbox as { outreach: boolean; active: boolean } | null;
  if (!box?.active) return { ok: false, message: "Pick an active mailbox." };
  if (!box.outreach) return { ok: false, message: "Cold email must go from an outreach mailbox (it adds the postal address and opt-out link). Turn on “Outreach” for it in LYNVO OS → Mailboxes." };
  const steps = parsed.data.steps.map((step, index) => ({ ...step, delayDays: index === 0 ? 0 : Math.max(1, step.delayDays) }));
  const values = { ...parsed.data, steps, updated_at: new Date().toISOString() };
  delete (values as { id?: string }).id;
  if (parsed.data.id) {
    await db.from("email_sequences").update(values).eq("id", parsed.data.id);
    revalidatePath("/admin/growth/prospects");
    return { ok: true, message: "Sequence saved.", id: parsed.data.id };
  }
  const id = crypto.randomUUID();
  await db.from("email_sequences").insert({ id, ...values, active: true, created_by: actor.id });
  await recordAudit("create", "email_sequences", id, { steps: steps.length });
  revalidatePath("/admin/growth/prospects");
  return { ok: true, message: "Sequence created.", id };
}

export async function setSequenceActive(id: string, active: boolean): Promise<Result> {
  await requirePermission("prospecting");
  if (!UUID.test(id)) return { ok: false, message: "Unknown sequence." };
  await createAdminClient().from("email_sequences").update({ active, updated_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/admin/growth/prospects");
  return { ok: true, message: active ? "Sequence running." : "Sequence paused: nothing will send until you resume it." };
}

export async function writeSequence(input: { offer: string; audience: string; steps: number }) {
  const actor = await requirePermission("prospecting");
  try {
    const since = new Date(Date.now() - 3_600_000).toISOString();
    const { count } = await createAdminClient().from("audit_logs").select("id", { count: "exact", head: true }).eq("actor_id", actor.id).eq("action", "ai").gte("created_at", since);
    if ((count ?? 0) >= 60) throw new AiUnavailable("You've used the AI a lot this hour. Try again in a little while.");
    await recordAudit("ai", "growth", null, { what: "sequence_draft" });
    const draft = await draftSequence({ offer: input.offer.slice(0, 400), audience: input.audience.slice(0, 300), steps: Math.min(5, Math.max(2, input.steps)) });
    return { ok: true as const, steps: draft.steps.map((step, index) => ({ ...step, subject: index === 0 ? step.subject : "", delayDays: index === 0 ? 0 : step.delayDays })) };
  } catch (error) {
    return { ok: false as const, message: error instanceof AiUnavailable ? error.message : "The AI couldn't write the sequence. Try again." };
  }
}

/** Add leads to a sequence. Only addresses that were verified or confirmed by a person are enrolled. */
export async function enrollLeads(sequenceId: string, leadIds: string[]): Promise<Result> {
  const actor = await requirePermission("prospecting");
  if (!UUID.test(sequenceId)) return { ok: false, message: "Pick a sequence." };
  const ids = leadIds.filter((id) => UUID.test(id)).slice(0, 200);
  const db = createAdminClient();
  const [{ data: sequenceRow }, { data: leadRows }] = await Promise.all([
    db.from("email_sequences").select("*").eq("id", sequenceId).maybeSingle(),
    db.from("crm_leads").select("id, email, email_status, status").in("id", ids),
  ]);
  const sequence = sequenceRow as Sequence | null;
  if (!sequence) return { ok: false, message: "Unknown sequence." };
  const leads = (leadRows ?? []) as { id: string; email: string | null; email_status: string | null; status: string }[];
  const ready = leads.filter((lead) => lead.email && sendable(lead.email_status) && !["won", "lost"].includes(lead.status));
  const skipped = leads.length - ready.length;
  let added = 0;
  const start = nextWindow(new Date(), sequence);
  for (const lead of ready) {
    const { data: existing } = await db.from("sequence_enrollments").select("id").eq("sequence_id", sequenceId).eq("email", lead.email!.toLowerCase()).maybeSingle();
    if (existing) continue;
    await db.from("sequence_enrollments").insert({
      sequence_id: sequenceId,
      lead_id: lead.id,
      email: lead.email!.toLowerCase(),
      step: 0,
      status: "active",
      // Spread the first emails over the window instead of sending them all at once.
      next_send_at: new Date(start.getTime() + added * 7 * 60_000).toISOString(),
      enrolled_by: actor.id,
    });
    added += 1;
  }
  revalidatePath("/admin/growth/prospects");
  return {
    ok: added > 0,
    message:
      `${added} lead${added === 1 ? "" : "s"} added.` +
      (skipped ? ` ${skipped} skipped: no email yet, or it isn't verified or confirmed (research the lead, then confirm the address).` : "") +
      (added ? " Emails go out in the sending window, a few minutes apart." : ""),
  };
}

export async function stopEnrollment(id: string): Promise<Result> {
  await requirePermission("prospecting");
  if (!UUID.test(id)) return { ok: false, message: "Unknown." };
  await createAdminClient().from("sequence_enrollments").update({ status: "stopped", next_send_at: null, updated_at: new Date().toISOString() }).eq("id", id).eq("status", "active");
  revalidatePath("/admin/growth/prospects");
  return { ok: true, message: "Stopped for this person." };
}
