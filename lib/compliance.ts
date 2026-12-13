import "server-only";

import { createAdminClient } from "@/lib/db/server";
import { getStudioUrl } from "@/lib/env";

/**
 * Rules for commercial email (sales and marketing outreach), so mail to
 * clients in India and abroad stays legal and out of spam folders:
 *
 *  - US CAN-SPAM: real sender, honest subject, the sender's postal address,
 *    a working opt-out honoured within 10 business days (we do it at once).
 *  - EU/UK GDPR + PECR: B2B outreach under legitimate interest must be
 *    relevant to the person's role, say who we are and where we got the
 *    address, and offer an easy opt-out in every message.
 *  - Canada CASL: needs consent; a published business address relevant to
 *    the offer counts as implied consent. Identify sender + opt-out.
 *  - Australia Spam Act: consent (inferred from a published address is OK),
 *    identify the sender, functional unsubscribe.
 *  - Gmail / Yahoo / Outlook bulk-sender rules: SPF, DKIM, DMARC on the
 *    domain, one-click List-Unsubscribe (RFC 8058), spam rate under 0.3%.
 *
 * In code: every outreach mailbox email carries the postal address and an
 * opt-out link plus List-Unsubscribe headers, and nobody on the
 * do-not-contact list (email_suppressions) is emailed by a mailbox, the CRM
 * or subscriber updates. See docs/for-ivo/EMAIL-COMPLIANCE.md.
 */

export const SUPPRESSION_REASONS = {
  opt_out: "Clicked opt-out / unsubscribe",
  reply: "Replied asking to be removed",
  complaint: "Marked as spam",
  bounce: "Address bounced",
  manual: "Added by the team",
} as const;
export type SuppressionReason = keyof typeof SUPPRESSION_REASONS;

const normalise = (email: string) => email.trim().toLowerCase();

/** Which of these addresses must not be emailed. */
export async function suppressedAmong(emails: string[]): Promise<Set<string>> {
  const list = [...new Set(emails.map(normalise).filter(Boolean))];
  if (list.length === 0) return new Set();
  const { data } = await createAdminClient().from("email_suppressions").select("email").in("email", list);
  return new Set(((data ?? []) as { email: string }[]).map((row) => normalise(row.email)));
}

export async function suppress(email: string, reason: SuppressionReason, details: { source?: string; note?: string; by?: string | null } = {}) {
  const address = normalise(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) return false;
  const db = createAdminClient();
  const { data } = await db.from("email_suppressions").select("id").eq("email", address).maybeSingle();
  if (!data) {
    await db.from("email_suppressions").insert({
      id: crypto.randomUUID(),
      email: address,
      reason,
      source: details.source?.slice(0, 120) ?? null,
      note: details.note?.slice(0, 300) ?? null,
      created_by: details.by ?? null,
    });
  }
  // Updates subscribers are opted out too, so one click stops everything.
  await db.from("subscribers").update({ status: "unsubscribed", updated_at: new Date().toISOString() }).eq("email", address);
  return true;
}

// ---------------------------------------------------------------- signed opt-out links

const encoder = new TextEncoder();

async function sign(email: string) {
  const secret = process.env.BETTER_AUTH_SECRET || process.env.OPT_OUT_SECRET || "lynvo-opt-out";
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(`opt-out:${normalise(email)}`)));
  return [...bytes.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function verifyOptOut(email: string, token: string) {
  if (!email || !/^[a-f0-9]{32}$/.test(token)) return false;
  const expected = await sign(email);
  let diff = 0;
  for (let index = 0; index < expected.length; index += 1) diff |= expected.charCodeAt(index) ^ token.charCodeAt(index);
  return diff === 0;
}

/** The page link (people) and the one-click endpoint (mail apps). */
export async function optOutLinks(email: string) {
  const token = await sign(email);
  const query = `e=${encodeURIComponent(normalise(email))}&t=${token}`;
  return { page: `${getStudioUrl()}/optout?${query}`, oneClick: `${getStudioUrl()}/api/optout?${query}` };
}

// ---------------------------------------------------------------- sender identity

/** Registered name and postal address, required in commercial email. */
export async function senderIdentity() {
  const { data } = await createAdminClient()
    .from("site_settings")
    .select("key, value")
    .in("key", ["billing_legal_name", "billing_registered_address"]);
  const values = Object.fromEntries(((data ?? []) as { key: string; value: { text?: string } | null }[]).map((row) => [row.key, row.value?.text ?? ""]));
  const name = values.billing_legal_name?.trim() || "LYNVO Creative Solutions LLP";
  const address = (values.billing_registered_address ?? "").replace(/\s*\n\s*/g, ", ").trim();
  return { name, address, line: address ? `${name}, ${address}` : name };
}

/** Footer for outreach: who we are, where, and how to stop hearing from us. */
export async function outreachFooter(email: string) {
  const [identity, links] = await Promise.all([senderIdentity(), optOutLinks(email)]);
  return {
    text: `${identity.line}\nYou're receiving this because your business contact details are public and we thought this could be useful. Don't want emails from us? ${links.page} (or reply "unsubscribe").`,
    html: `${identity.line}\nNot interested? Opt out: ${links.page} or reply "unsubscribe".`,
    links,
  };
}

/** Replies like "unsubscribe", "remove me", "stop" count as an opt-out. */
export function isOptOutReply(subject: string, text: string) {
  const firstLines = text.replace(/\r\n/g, "\n").split("\n").filter((line) => line.trim() && !line.startsWith(">")).slice(0, 2).join(" ");
  const pattern = /^\s*(unsubscribe|stop|remove me|opt[\s-]?out|please remove|take me off|do not (email|contact)|don'?t (email|contact))\b/i;
  return pattern.test(subject.replace(/^\s*(re|aw)\s*:\s*/i, "")) || pattern.test(firstLines);
}
