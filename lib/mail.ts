import "server-only";

import { cache } from "react";
import { createAdminClient } from "@/lib/db/server";
import { getMediaBucket } from "@/lib/db/cloudflare";
import { ROLE_RANK, isRole, type Role } from "@/lib/roles";
import type { Profile } from "@/lib/auth";
import { brandedHtml } from "@/lib/email-template";
import { getAppUrl } from "@/lib/env";
import { outreachFooter, suppressedAmong } from "@/lib/compliance";
import { undeliverableAmong } from "@/lib/email-check";

/**
 * LYNVO mailboxes (migration 0008). Incoming mail is stored by worker.ts
 * (Cloudflare Email Routing → Worker); replies and new messages go out
 * through Resend from the mailbox's own address.
 *
 * Who can open a mailbox:
 *  - personal: its owner, plus anyone added as a member (never everyone)
 *  - shared: members, people whose job role is listed, anyone at or above
 *    min_role, and super admins
 * All reads use the system client, so every page and action must go through
 * mailboxFor() / messageFor() first.
 */

export type Mailbox = {
  id: string;
  address: string;
  display_name: string;
  purpose: string | null;
  kind: "shared" | "personal";
  owner_id: string | null;
  min_role: string | null;
  job_roles: string[];
  forward_to: string | null;
  signature: string | null;
  catch_all: boolean;
  active: boolean;
  /** Send in the LYNVO email design with the logo (migration 0009). */
  branded: boolean;
  /** Commercial outreach: postal address, opt-out link, List-Unsubscribe, do-not-contact check (migration 0010). */
  outreach: boolean;
};

export type MailAttachment = { filename: string; mimeType: string; size: number; key: string };

export type MailMessage = {
  id: string;
  mailbox_id: string;
  direction: "in" | "out";
  folder: "inbox" | "sent" | "archive" | "spam" | "trash";
  from_address: string;
  from_name: string | null;
  to_addresses: string[];
  cc_addresses: string[];
  reply_to: string | null;
  subject: string;
  text_body: string | null;
  html_body: string | null;
  snippet: string | null;
  message_id: string | null;
  in_reply_to: string | null;
  thread_id: string | null;
  attachments: MailAttachment[];
  read_at: string | null;
  starred: boolean;
  sent_by: string | null;
  received_at: string;
  /** Outgoing mail only, from the Resend webhook (migration 0016). */
  resend_id?: string | null;
  delivery_status?: "sent" | "delivered" | "delayed" | "bounced" | "complained" | "failed" | null;
  delivery_detail?: string | null;
};

export const FOLDERS = [
  { value: "inbox", label: "Inbox" },
  { value: "sent", label: "Sent" },
  { value: "archive", label: "Archive" },
  { value: "spam", label: "Spam" },
  { value: "trash", label: "Trash" },
] as const;
export type Folder = (typeof FOLDERS)[number]["value"];
export const isFolder = (value: unknown): value is Folder => FOLDERS.some((folder) => folder.value === value);

export const MAIL_DOMAINS = ["lynvo.studio", "lynvo.tech"] as const;
const EMAIL = /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/;
export const isEmail = (value: string) => EMAIL.test(value);

async function jobRoleOf(profileId: string) {
  const { data } = await createAdminClient().from("profiles").select("job_role").eq("id", profileId).maybeSingle();
  return ((data as { job_role?: string | null } | null)?.job_role ?? null) as string | null;
}

export function canOpen(mailbox: Mailbox, profile: Pick<Profile, "id" | "role">, jobRole: string | null, memberOf: Set<string>) {
  if (!mailbox.active) return false;
  if (mailbox.owner_id === profile.id || memberOf.has(mailbox.id)) return true;
  if (mailbox.kind === "personal") return false;
  if (profile.role === "super_admin") return true;
  if (jobRole && mailbox.job_roles.includes(jobRole)) return true;
  return Boolean(mailbox.min_role && isRole(mailbox.min_role) && ROLE_RANK[profile.role as Role] >= ROLE_RANK[mailbox.min_role as Role]);
}

/** The mailboxes this person can open, personal first, with unread counts (once per request). */
export const mailboxesFor = cache(async function mailboxesFor(profile: Profile) {
  const db = createAdminClient();
  const [{ data: boxes }, { data: memberships }, jobRole, { data: unread }] = await Promise.all([
    db.from("mailboxes").select("*").eq("active", true).order("address", { ascending: true }),
    db.from("mailbox_members").select("mailbox_id").eq("profile_id", profile.id),
    jobRoleOf(profile.id),
    db.from("mail_messages").select("mailbox_id").eq("folder", "inbox").is("read_at", null).limit(5000),
  ]);
  const memberOf = new Set(((memberships ?? []) as { mailbox_id: string }[]).map((row) => row.mailbox_id));
  const counts = new Map<string, number>();
  for (const row of (unread ?? []) as { mailbox_id: string }[]) counts.set(row.mailbox_id, (counts.get(row.mailbox_id) ?? 0) + 1);
  return ((boxes ?? []) as Mailbox[])
    .filter((box) => canOpen(box, profile, jobRole, memberOf))
    .map((box) => ({ ...box, unread: counts.get(box.id) ?? 0 }))
    .sort((a, b) => Number(b.owner_id === profile.id) - Number(a.owner_id === profile.id) || a.address.localeCompare(b.address));
});

export async function mailboxFor(profile: Profile, mailboxId: string) {
  return (await mailboxesFor(profile)).find((box) => box.id === mailboxId) ?? null;
}

export async function messageFor(profile: Profile, messageId: string) {
  const { data } = await createAdminClient().from("mail_messages").select("*").eq("id", messageId).maybeSingle();
  const message = data as MailMessage | null;
  if (!message) return null;
  const mailbox = await mailboxFor(profile, message.mailbox_id);
  return mailbox ? { message, mailbox } : null;
}

export const normalizeSubject = (subject: string) => subject.replace(/^\s*((re|fwd?|aw|wg)\s*:\s*)+/i, "").trim().toLowerCase();

export function parseAddressList(value: string) {
  return value
    .split(/[,;\s]+/)
    .map((part) => part.trim().replace(/^.*<([^>]+)>.*$/, "$1").toLowerCase())
    .filter(Boolean);
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

/**
 * Sales outreach goes out as a plain personal letter: no logo image, banner or
 * colour blocks. Gmail and Outlook treat heavily designed mail from a new
 * domain as marketing (Promotions or Spam); a letter lands in the inbox.
 */
function letterHtml(body: string, footer: string | null) {
  const foot = footer
    ? `<p style="margin:28px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#6b7780">${escapeHtml(footer)
        .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#6b7780">$1</a>')
        .replace(/\n/g, "<br>")}</p>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body style="margin:0;padding:12px;background:#ffffff">${textToHtml(body)}${foot}</body></html>`;
}

function textToHtml(text: string) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#1c2e3a">${escapeHtml(text)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')
    .replace(/\n/g, "<br>")}</div>`;
}

/**
 * Sales / marketing mail in the LYNVO design: logo header, brand colours,
 * the message as paragraphs, the signature as a sender block. Quoted replies
 * (lines starting with ">") stay plain at the end.
 */
export function mailboxBrandedHtml(mailbox: Pick<Mailbox, "address" | "display_name">, message: string, signature: string | null, senderName?: string, legalFooter?: string) {
  const lines = message.replace(/\r\n/g, "\n").split("\n");
  const quoteStart = lines.findIndex((line, index) => line.startsWith(">") || (/^On .+wrote:$/.test(line) && lines[index + 1]?.startsWith(">")));
  const own = (quoteStart >= 0 ? lines.slice(0, quoteStart) : lines).join("\n").trim();
  const quoted = quoteStart >= 0 ? lines.slice(quoteStart).join("\n").trim() : "";
  const paragraphs = own.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  if (quoted) paragraphs.push(quoted);
  return brandedHtml(
    {
      heading: "",
      paragraphs,
      signature: signature?.trim() || [senderName, mailbox.display_name, mailbox.address].filter(Boolean).join("\n"),
      contactLine: `Reply to this email or write to ${mailbox.address}.`,
      ...(legalFooter ? { footerNote: legalFooter } : {}),
    },
    getAppUrl()
  );
}

export type SendInput = {
  mailbox: Mailbox;
  senderId: string;
  senderName: string;
  to: string[];
  cc: string[];
  bcc?: string[];
  subject: string;
  text: string;
  inReplyTo?: MailMessage | null;
  /** New files from the composer. */
  files?: { filename: string; mimeType: string; bytes: Uint8Array }[];
  /** Attachments already in R2 (forwarding a message). */
  forwarded?: MailAttachment[];
};

/** Resend takes attachments as base64; the total is capped by the composer and the server action. */
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

const safeFilename = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120) || "attachment";

/** Sends from the mailbox address through Resend and files a copy in Sent. */
export async function sendFromMailbox(input: SendInput): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, message: "Email sending is not set up (RESEND_API_KEY is missing)." };
  const to = input.to.filter(isEmail).slice(0, 20);
  const cc = input.cc.filter((address) => isEmail(address) && !to.includes(address)).slice(0, 20);
  const bcc = (input.bcc ?? []).filter((address) => isEmail(address) && !to.includes(address) && !cc.includes(address)).slice(0, 20);
  if (to.length === 0) return { ok: false, message: "Add at least one valid recipient." };

  // Attachments: new uploads plus (when forwarding) the original's files from R2.
  const outgoing: { filename: string; mimeType: string; bytes: Uint8Array; key?: string }[] = (input.files ?? []).map((file) => ({ ...file, filename: safeFilename(file.filename) }));
  for (const file of input.forwarded ?? []) {
    const object = await readAttachment(file.key);
    if (object) outgoing.push({ filename: file.filename, mimeType: file.mimeType, bytes: new Uint8Array(await new Response(object.body).arrayBuffer()), key: file.key });
  }
  const totalBytes = outgoing.reduce((sum, file) => sum + file.bytes.length, 0);
  if (totalBytes > MAX_ATTACHMENT_BYTES) return { ok: false, message: "Attachments are over 5 MB in total. Share a Drive link for big files instead." };

  // Outreach mailboxes never write to anyone on the do-not-contact list.
  if (input.mailbox.outreach) {
    const blocked = await suppressedAmong([...to, ...cc, ...bcc]);
    if (blocked.size > 0) {
      return { ok: false, message: `${[...blocked].join(", ")} asked not to be contacted (do-not-contact list). Remove them from the recipients.` };
    }
  }

  // Typos and dead domains bounce, and bounces are what send a new domain to spam.
  const undeliverable = await undeliverableAmong([...to, ...cc, ...bcc]);
  if (undeliverable.size > 0) {
    return {
      ok: false,
      message: `Not sent: ${[...undeliverable].map(([address, reason]) => `${address} (${reason})`).join(", ")}. Check the address.`,
    };
  }

  const signature = input.mailbox.signature?.trim();
  const fromName = input.mailbox.kind === "personal" ? input.mailbox.display_name : `${input.senderName} · ${input.mailbox.display_name}`;
  const footer = input.mailbox.outreach ? await outreachFooter(to[0]) : null;
  const signed = signature ? `${input.text.trim()}\n\n--\n${signature}` : input.text.trim();
  const body = footer ? `${signed}\n\n—\n${footer.text}` : signed;
  const references = input.inReplyTo?.message_id ? [input.inReplyTo.message_id] : [];
  const headers: Record<string, string> = {
    ...(references.length ? { "In-Reply-To": references[0], References: references.join(" ") } : {}),
    // RFC 8058 one-click unsubscribe, required by Gmail and Yahoo for marketing mail.
    ...(footer
      ? { "List-Unsubscribe": `<${footer.links.oneClick}>, <mailto:${input.mailbox.address}?subject=unsubscribe>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
      : {}),
  };

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `${fromName.replace(/[<>"]/g, "")} <${input.mailbox.address}>`,
      to,
      ...(cc.length ? { cc } : {}),
      ...(bcc.length ? { bcc } : {}),
      ...(outgoing.length ? { attachments: outgoing.map((file) => ({ filename: file.filename, content: toBase64(file.bytes), content_type: file.mimeType })) } : {}),
      reply_to: input.mailbox.address,
      subject: input.subject.slice(0, 250) || "(no subject)",
      text: body,
      html: input.mailbox.outreach
        ? letterHtml(signed, footer?.html ?? null)
        : input.mailbox.branded
          ? mailboxBrandedHtml(input.mailbox, input.text.trim(), signature ?? null, input.senderName, footer?.html) : textToHtml(body),
      ...(Object.keys(headers).length ? { headers } : {}),
    }),
  }).catch((error: unknown) => ({ ok: false, status: 0, text: async () => String(error) }) as Response);

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    console.warn(`[mail] send from ${input.mailbox.address} failed (${response.status}): ${detail}`);
    const domain = input.mailbox.address.split("@")[1];
    return {
      ok: false,
      message:
        response.status === 403 || response.status === 422
          ? `Resend refused to send from ${input.mailbox.address}. Verify ${domain} in Resend (see docs/app/MAILBOXES.md).`
          : "The email could not be sent. Try again in a minute.",
    };
  }
  const resendId = ((await response.json().catch(() => ({}))) as { id?: string }).id ?? null;

  const id = crypto.randomUUID();
  // Keep a copy of what was attached, so Sent shows it and it can be forwarded later.
  const stored: MailAttachment[] = [];
  for (const [index, file] of outgoing.entries()) {
    let key = file.key;
    if (!key) {
      key = `mail/${input.mailbox.id}/${id}/${index}-${file.filename}`;
      await getMediaBucket().put(key, file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength) as ArrayBuffer, { httpMetadata: { contentType: file.mimeType || "application/octet-stream" } });
    }
    stored.push({ filename: file.filename, mimeType: file.mimeType || "application/octet-stream", size: file.bytes.length, key });
  }
  await createAdminClient()
    .from("mail_messages")
    .insert({
      id,
      mailbox_id: input.mailbox.id,
      direction: "out",
      folder: "sent",
      from_address: input.mailbox.address,
      from_name: fromName,
      to_addresses: to,
      cc_addresses: bcc.length ? [...cc, ...bcc.map((address) => `bcc:${address}`)] : cc,
      subject: input.subject.slice(0, 250) || "(no subject)",
      text_body: body,
      attachments: stored,
      snippet: body.replace(/\s+/g, " ").slice(0, 180),
      message_id: resendId ? `<${resendId}@resend.dev>` : null,
      resend_id: resendId,
      in_reply_to: input.inReplyTo?.message_id ?? null,
      thread_id: input.inReplyTo?.thread_id ?? input.inReplyTo?.id ?? id,
      read_at: new Date().toISOString(),
      sent_by: input.senderId,
    });
  return { ok: true, id };
}

export async function readAttachment(key: string) {
  return getMediaBucket().get(key);
}
