import "server-only";

import { createAdminClient } from "@/lib/db/server";
import { getDb } from "@/lib/db/cloudflare";
import { toE164Digits, whatsappEnv } from "@/lib/growth/config";
import { listTemplates, type Template } from "@/lib/growth/meta-setup";
import { contactFor, sendTemplate } from "@/lib/growth/whatsapp";

/**
 * WhatsApp template broadcasts (wacrm-style): pick an approved template,
 * an audience (a tag, a call list, a lead stage or everyone), and LYNVO OS
 * sends it in batches from the cron, skipping anyone who replied STOP.
 * Delivery and read ticks come back through the webhook.
 */

export type Audience = { kind: "all" } | { kind: "tag"; value: string } | { kind: "call_list"; value: string } | { kind: "lead_status"; value: string };
export type Recipient = { phone: string; name: string | null; company: string | null };

/** Meta's default limit for a new number: 250 people a day who haven't written first. */
export const MAX_RECIPIENTS = 1000;
const BATCH = 60;

let templateCache: { at: number; list: Template[] } | null = null;

/** Approved templates, cached for five minutes. */
export async function approvedTemplates(): Promise<{ ok: true; data: Template[] } | { ok: false; error: string }> {
  if (templateCache && Date.now() - templateCache.at < 300_000) return { ok: true, data: templateCache.list };
  const { token, businessAccountId } = await whatsappEnv();
  if (!token || !businessAccountId) return { ok: false, error: "Add the WhatsApp Business Account ID in Connections to load templates." };
  const result = await listTemplates(token, businessAccountId);
  if (!result.ok) return result;
  const list = result.data.filter((template) => template.status === "APPROVED");
  templateCache = { at: Date.now(), list };
  return { ok: true, data: list };
}

export async function resolveAudience(audience: Audience): Promise<Recipient[]> {
  const db = createAdminClient();
  let rows: Recipient[] = [];
  if (audience.kind === "all" || audience.kind === "tag") {
    let query = db.from("wa_contacts").select("phone, name").eq("opted_out", false);
    if (audience.kind === "tag") query = query.ilike("tags", `%${JSON.stringify(audience.value.replace(/[%_\\]/g, ""))}%`);
    const { data } = await query.limit(MAX_RECIPIENTS * 2);
    rows = ((data ?? []) as { phone: string; name: string | null }[]).map((row) => ({ phone: row.phone, name: row.name, company: null }));
  } else if (audience.kind === "call_list") {
    const { data } = await db
      .from("call_list_rows")
      .select("phone, name, company")
      .eq("list_id", audience.value)
      .not("status", "in", "(not_interested,wrong_number)")
      .neq("phone", null)
      .limit(MAX_RECIPIENTS * 2);
    rows = (data ?? []) as Recipient[];
  } else {
    const { data } = await db.from("crm_leads").select("phone, contact_name, company").eq("status", audience.value).neq("phone", null).limit(MAX_RECIPIENTS * 2);
    rows = ((data ?? []) as { phone: string; contact_name: string | null; company: string | null }[]).map((row) => ({ phone: row.phone, name: row.contact_name, company: row.company }));
  }

  // One message per number, never to anyone who opted out.
  const seen = new Map<string, Recipient>();
  for (const row of rows) {
    const phone = toE164Digits(row.phone);
    if (phone.length >= 11 && phone.length <= 15 && !seen.has(phone)) seen.set(phone, { ...row, phone });
  }
  const phones = [...seen.keys()];
  for (let index = 0; index < phones.length; index += 90) {
    const { data } = await db.from("wa_contacts").select("phone").eq("opted_out", true).in("phone", phones.slice(index, index + 90));
    for (const row of (data ?? []) as { phone: string }[]) seen.delete(row.phone);
  }
  return [...seen.values()].slice(0, MAX_RECIPIENTS);
}

/** "{{first_name}}", "{{name}}", "{{company}}" inside a parameter are filled per person. */
export function fillParams(sources: string[], recipient: Recipient) {
  const name = (recipient.name ?? "").trim();
  return sources.map((source) =>
    source
      .replace(/\{\{\s*first_name\s*\}\}/gi, name.split(/\s+/)[0] || "there")
      .replace(/\{\{\s*name\s*\}\}/gi, name || "there")
      .replace(/\{\{\s*company\s*\}\}/gi, recipient.company?.trim() || "your business")
      .slice(0, 1000)
  );
}

export async function createBroadcast(input: { name: string; template: string; language: string; params: string[]; audience: Audience; by: string }) {
  const recipients = await resolveAudience(input.audience);
  if (!recipients.length) return { ok: false as const, error: "Nobody in that audience has a WhatsApp number (or they all opted out)." };
  const db = createAdminClient();
  const id = crypto.randomUUID();
  await db.from("wa_broadcasts").insert({
    id,
    name: input.name.slice(0, 120),
    template_name: input.template,
    template_language: input.language,
    params: input.params,
    audience: input.audience,
    status: "queued",
    total: recipients.length,
    created_by: input.by,
  });
  for (let index = 0; index < recipients.length; index += 50) {
    await db.from("wa_broadcast_recipients").insert(
      recipients.slice(index, index + 50).map((recipient) => ({ broadcast_id: id, phone: recipient.phone, name: recipient.name, params: fillParams(input.params, recipient), status: "queued" }))
    );
  }
  return { ok: true as const, id, total: recipients.length };
}

/** Cron: send the next batch of every running broadcast. */
export async function processBroadcasts() {
  const db = createAdminClient();
  const { data: running } = await db.from("wa_broadcasts").select("id, template_name, template_language, created_by").in("status", ["queued", "sending"]).order("created_at", { ascending: true }).limit(5);
  let sent = 0;
  for (const broadcast of (running ?? []) as { id: string; template_name: string; template_language: string; created_by: string | null }[]) {
    if (sent >= BATCH) break;
    const { data: queue } = await db.from("wa_broadcast_recipients").select("id, phone, name, params").eq("broadcast_id", broadcast.id).eq("status", "queued").limit(BATCH - sent);
    const batch = (queue ?? []) as { id: string; phone: string; name: string | null; params: string[] }[];
    if (!batch.length) {
      await db.from("wa_broadcasts").update({ status: "done", updated_at: new Date().toISOString() }).eq("id", broadcast.id);
      continue;
    }
    await db.from("wa_broadcasts").update({ status: "sending", updated_at: new Date().toISOString() }).eq("id", broadcast.id);
    for (const recipient of batch) {
      // Claim the row first, so two overlapping cron runs never send twice.
      const claimed = await getDb()
        .prepare(`update wa_broadcast_recipients set status = 'sending', updated_at = ? where id = ? and status = 'queued'`)
        .bind(new Date().toISOString(), recipient.id)
        .run();
      if (!claimed.meta.changes) continue;
      const { contact } = await contactFor(recipient.phone, recipient.name);
      if (contact.opted_out) {
        await db.from("wa_broadcast_recipients").update({ status: "skipped", error: "Opted out", updated_at: new Date().toISOString() }).eq("id", recipient.id);
        continue;
      }
      const result = await sendTemplate(contact, { name: broadcast.template_name, language: broadcast.template_language, params: recipient.params }, broadcast.created_by);
      await db
        .from("wa_broadcast_recipients")
        .update(result.ok ? { status: "sent", wa_message_id: result.id, updated_at: new Date().toISOString() } : { status: "failed", error: result.error.slice(0, 300), updated_at: new Date().toISOString() })
        .eq("id", recipient.id);
      sent += 1;
    }
  }
  return sent;
}

const RANK: Record<string, number> = { queued: 0, sending: 1, sent: 2, delivered: 3, read: 4, failed: 5 };

/** Webhook status → broadcast recipient (only ever moves forward). */
export async function recordBroadcastStatus(wamid: string, status: string, error?: string) {
  const db = createAdminClient();
  const { data } = await db.from("wa_broadcast_recipients").select("id, status").eq("wa_message_id", wamid).limit(1);
  const row = ((data ?? []) as { id: string; status: string }[])[0];
  if (!row || (RANK[status] ?? 0) <= (RANK[row.status] ?? 0)) return;
  await db.from("wa_broadcast_recipients").update({ status, ...(error ? { error: error.slice(0, 300) } : {}), updated_at: new Date().toISOString() }).eq("id", row.id);
}
