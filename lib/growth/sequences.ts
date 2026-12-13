import "server-only";

import { createAdminClient } from "@/lib/db/server";
import { getDb } from "@/lib/db/cloudflare";
import { suppressedAmong } from "@/lib/compliance";
import { sendFromMailbox, type Mailbox, type MailMessage } from "@/lib/mail";

/**
 * Email follow-up sequences: step 1 now, step 2 a few days later as a reply in
 * the same thread, and so on. Sent from an outreach mailbox (postal address,
 * opt-out link, do-not-contact check: lib/compliance.ts), inside business
 * hours, under a daily limit. A sequence stops for a person the moment they
 * reply, unsubscribe or are put on the do-not-contact list.
 */

export type Step = { delayDays: number; subject: string; body: string };
export type Sequence = {
  id: string;
  name: string;
  mailbox_id: string | null;
  steps: Step[];
  daily_limit: number;
  window_start: number;
  window_end: number;
  weekdays_only: boolean;
  active: boolean;
  created_by: string | null;
};
type Enrollment = { id: string; sequence_id: string; lead_id: string | null; email: string; step: number; created_at: string; enrolled_by: string | null };
type Lead = { id: string; company: string; contact_name: string | null; website: string | null; city: string | null; signals: { label: string; pitch: string }[] };

const DAY = 86_400_000;
const IST_OFFSET = 330 * 60_000;
const PER_RUN = 25;

/** Hour (0–23) and weekday (0 = Sunday) in India. */
function istParts(date: Date) {
  const ist = new Date(date.getTime() + IST_OFFSET);
  return { hour: ist.getUTCHours(), weekday: ist.getUTCDay(), dayStart: new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - IST_OFFSET) };
}

/** The next moment inside the sending window, at or after `from`. */
export function nextWindow(from: Date, sequence: Pick<Sequence, "window_start" | "window_end" | "weekdays_only">) {
  let candidate = new Date(from);
  for (let guard = 0; guard < 10; guard++) {
    const { hour, weekday, dayStart } = istParts(candidate);
    const weekend = sequence.weekdays_only && (weekday === 0 || weekday === 6);
    if (!weekend && hour >= sequence.window_start && hour < sequence.window_end) return candidate;
    // Jump to window_start today (if still ahead) or tomorrow.
    const startToday = new Date(dayStart.getTime() + sequence.window_start * 3_600_000);
    candidate = !weekend && hour < sequence.window_start ? startToday : new Date(startToday.getTime() + DAY);
    // A few minutes of spread so a batch doesn't land at the same second.
    candidate = new Date(candidate.getTime() + Math.floor(Math.random() * 20) * 60_000);
  }
  return candidate;
}

/** {{first_name}}, {{company}}, {{city}}, {{website}}, {{signal}}, {{pitch}}, {{my_name}} */
export function personalise(template: string, lead: Lead | null, email: string, myName: string) {
  const first = (lead?.contact_name ?? "").trim().split(/\s+/)[0] || "there";
  const signal = lead?.signals?.[0];
  return template
    .replace(/\{\{\s*first_name\s*\}\}/gi, first)
    .replace(/\{\{\s*name\s*\}\}/gi, lead?.contact_name?.trim() || "there")
    .replace(/\{\{\s*company\s*\}\}/gi, lead?.company || email.split("@")[1] || "your company")
    .replace(/\{\{\s*city\s*\}\}/gi, lead?.city || "your city")
    .replace(/\{\{\s*website\s*\}\}/gi, lead?.website || "your website")
    .replace(/\{\{\s*signal\s*\}\}/gi, signal?.label.toLowerCase() || "a few quick wins on your website")
    .replace(/\{\{\s*pitch\s*\}\}/gi, signal?.pitch || "a faster, clearer website that brings more enquiries")
    .replace(/\{\{\s*my_name\s*\}\}/gi, myName);
}

async function setEnrollment(id: string, values: Record<string, unknown>) {
  await createAdminClient().from("sequence_enrollments").update({ ...values, updated_at: new Date().toISOString() }).eq("id", id);
}

/** Cron: send every due step that is allowed right now. */
export async function processSequences() {
  const db = createAdminClient();
  const now = new Date();
  const { data } = await db.from("sequence_enrollments").select("id, sequence_id, lead_id, email, step, created_at, enrolled_by").eq("status", "active").lte("next_send_at", now.toISOString()).order("next_send_at").limit(PER_RUN);
  const due = (data ?? []) as Enrollment[];
  if (!due.length) return { sent: 0, stopped: 0 };

  const sequenceIds = [...new Set(due.map((entry) => entry.sequence_id))];
  const { data: sequenceRows } = await db.from("email_sequences").select("*").in("id", sequenceIds);
  const sequences = new Map(((sequenceRows ?? []) as Sequence[]).map((sequence) => [sequence.id, sequence]));
  const mailboxIds = [...new Set([...sequences.values()].map((sequence) => sequence.mailbox_id).filter(Boolean))] as string[];
  const { data: mailboxRows } = mailboxIds.length ? await db.from("mailboxes").select("*").in("id", mailboxIds) : { data: [] };
  const mailboxes = new Map(((mailboxRows ?? []) as Mailbox[]).map((mailbox) => [mailbox.id, mailbox]));
  const blocked = await suppressedAmong(due.map((entry) => entry.email));
  const sentToday = new Map<string, number>();
  let sent = 0;
  let stopped = 0;

  for (const enrollment of due) {
    const sequence = sequences.get(enrollment.sequence_id);
    if (!sequence || !sequence.active) continue;
    const mailbox = sequence.mailbox_id ? mailboxes.get(sequence.mailbox_id) : undefined;
    if (!mailbox || !mailbox.active || !mailbox.outreach) {
      await setEnrollment(enrollment.id, { error: "The sequence needs an active outreach mailbox." });
      continue;
    }
    if (blocked.has(enrollment.email)) {
      await setEnrollment(enrollment.id, { status: "opted_out" });
      stopped += 1;
      continue;
    }

    // Stop as soon as they've written back to any of our mailboxes.
    const { data: replies } = await db.from("mail_messages").select("id").eq("direction", "in").ilike("from_address", enrollment.email.replace(/[\\%_]/g, (char) => `\\${char}`)).gt("received_at", enrollment.created_at).limit(1);
    if (((replies ?? []) as unknown[]).length) {
      await setEnrollment(enrollment.id, { status: "replied" });
      if (enrollment.lead_id) await db.from("crm_leads").update({ status: "follow_up", next_follow_up: now.toISOString().slice(0, 10) }).eq("id", enrollment.lead_id).in("status", ["new", "researching", "contacted"]);
      stopped += 1;
      continue;
    }

    // Business hours and the daily limit.
    const window = nextWindow(now, sequence);
    if (window.getTime() - now.getTime() > 60_000) {
      await setEnrollment(enrollment.id, { next_send_at: window.toISOString() });
      continue;
    }
    if (!sentToday.has(sequence.id)) {
      const { count } = await db.from("sequence_enrollments").select("id", { count: "exact", head: true }).eq("sequence_id", sequence.id).gte("last_sent_at", istParts(now).dayStart.toISOString());
      sentToday.set(sequence.id, count ?? 0);
    }
    if ((sentToday.get(sequence.id) ?? 0) >= sequence.daily_limit) {
      await setEnrollment(enrollment.id, { next_send_at: nextWindow(new Date(istParts(now).dayStart.getTime() + DAY), sequence).toISOString() });
      continue;
    }

    const step = sequence.steps[enrollment.step];
    if (!step) {
      await setEnrollment(enrollment.id, { status: "finished", next_send_at: null });
      continue;
    }

    // Claim it, so overlapping cron runs never send the same step twice.
    const claim = await getDb()
      .prepare(`update sequence_enrollments set next_send_at = null, updated_at = ? where id = ? and status = 'active' and step = ? and next_send_at is not null`)
      .bind(now.toISOString(), enrollment.id, enrollment.step)
      .run();
    if (!claim.meta.changes) continue;

    const [{ data: leadRow }, { data: sender }] = await Promise.all([
      enrollment.lead_id ? db.from("crm_leads").select("id, company, contact_name, website, city, signals").eq("id", enrollment.lead_id).maybeSingle() : Promise.resolve({ data: null }),
      db.from("profiles").select("id, display_name").eq("id", enrollment.enrolled_by ?? sequence.created_by ?? "").maybeSingle(),
    ]);
    const lead = leadRow as Lead | null;
    const me = (sender as { display_name: string | null } | null)?.display_name?.split(" ")[0] || "The LYNVO team";

    // Follow-ups go in the same thread as the first email.
    let previous: MailMessage | null = null;
    if (enrollment.step > 0) {
      const { data: last } = await db.from("mail_messages").select("*").eq("mailbox_id", mailbox.id).eq("direction", "out").ilike("to_addresses", `%"${enrollment.email}"%`).order("received_at", { ascending: false }).limit(1);
      previous = ((last ?? []) as MailMessage[])[0] ?? null;
    }
    const subject = step.subject.trim() ? personalise(step.subject, lead, enrollment.email, me) : previous ? `Re: ${previous.subject.replace(/^re:\s*/i, "")}` : `Quick question for ${lead?.company ?? "you"}`;
    const result = await sendFromMailbox({
      mailbox,
      senderId: enrollment.enrolled_by ?? sequence.created_by ?? "",
      senderName: me,
      to: [enrollment.email],
      cc: [],
      subject,
      text: personalise(step.body, lead, enrollment.email, me),
      inReplyTo: previous,
    });

    if (!result.ok) {
      await setEnrollment(enrollment.id, { status: "failed", error: result.message.slice(0, 300) });
      continue;
    }
    const next = sequence.steps[enrollment.step + 1];
    await setEnrollment(enrollment.id, {
      step: enrollment.step + 1,
      last_sent_at: now.toISOString(),
      error: null,
      ...(next ? { next_send_at: nextWindow(new Date(now.getTime() + Math.max(1, next.delayDays) * DAY), sequence).toISOString() } : { status: "finished", next_send_at: null }),
    });
    sentToday.set(sequence.id, (sentToday.get(sequence.id) ?? 0) + 1);
    sent += 1;
    if (enrollment.lead_id) {
      await db.from("crm_activities").insert({ lead_id: enrollment.lead_id, kind: "email", direction: "outbound", outcome: "sent", summary: `Sequence "${sequence.name}" step ${enrollment.step + 1}: ${subject}`.slice(0, 1000), occurred_at: now.toISOString(), created_by: enrollment.enrolled_by });
      await db.from("crm_leads").update({ last_contacted_at: now.toISOString() }).eq("id", enrollment.lead_id).then(undefined, () => undefined);
      await db.from("crm_leads").update({ status: "contacted" }).eq("id", enrollment.lead_id).in("status", ["new", "researching"]).then(undefined, () => undefined);
    }
  }
  return { sent, stopped };
}
