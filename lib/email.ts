import "server-only";

import { brandedHtml, textToBranded, type BrandedEmail } from "@/lib/email-template";
import { getAppUrl } from "@/lib/env";

/**
 * Sends email through Resend in the LYNVO design. Returns false when email is
 * not configured or sending failed (callers never fail their main action on it).
 *
 * From address: EMAIL_FROM (default "LYNVO <contact@lynvo.tech>"). If Resend
 * rejects it because lynvo.tech is not verified yet, the message is retried
 * from EMAIL_FALLBACK_FROM (default notifications@lynvo.studio), so nothing is
 * lost while the domain is being set up.
 */

export type EmailAttachment = { filename: string; content: Uint8Array };

export type EmailMessage = {
  to: string | string[];
  subject: string;
  /** Plain-text body; also turned into the branded HTML when `branded` is not given. */
  text: string;
  branded?: BrandedEmail;
  replyTo?: string;
  cc?: string[];
  attachments?: EmailAttachment[];
};

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const DEFAULT_FROM = "LYNVO <contact@lynvo.tech>";
const FALLBACK_FROM = "LYNVO <notifications@lynvo.studio>";

function toBase64(bytes: Uint8Array) {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  return btoa(binary);
}

async function post(key: string, body: Record<string, unknown>) {
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { ok: response.ok, status: response.status, detail: response.ok ? "" : (await response.text()).slice(0, 300) };
  } catch (error) {
    return { ok: false, status: 0, detail: error instanceof Error ? error.message : "network" };
  }
}

export async function sendEmail(message: EmailMessage) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const to = (Array.isArray(message.to) ? message.to : [message.to]).map((value) => value.trim()).filter((value) => EMAIL.test(value));
  if (to.length === 0) return false;
  const cc = (message.cc ?? []).map((value) => value.trim()).filter((value) => EMAIL.test(value) && !to.includes(value));

  const body: Record<string, unknown> = {
    to,
    subject: message.subject.slice(0, 250),
    text: message.text,
    html: brandedHtml(message.branded ?? textToBranded(message.subject, message.text), getAppUrl()),
    reply_to: message.replyTo && EMAIL.test(message.replyTo) ? message.replyTo : "contact@lynvo.tech",
    ...(cc.length ? { cc } : {}),
    ...(message.attachments?.length
      ? { attachments: message.attachments.map((file) => ({ filename: file.filename.replace(/[^\w.\- ]+/g, "_").slice(0, 120), content: toBase64(file.content) })) }
      : {}),
  };

  const from = process.env.EMAIL_FROM || DEFAULT_FROM;
  const first = await post(key, { ...body, from });
  if (first.ok) return true;
  // Unverified sending domain (403/422): try the address that is already verified.
  const fallback = process.env.EMAIL_FALLBACK_FROM || FALLBACK_FROM;
  if ((first.status === 403 || first.status === 422) && fallback !== from) {
    console.warn(`[email] ${from} rejected (${first.status}): ${first.detail}. Retrying from ${fallback}.`);
    return (await post(key, { ...body, from: fallback })).ok;
  }
  console.warn(`[email] send failed (${first.status}): ${first.detail}`);
  return false;
}
