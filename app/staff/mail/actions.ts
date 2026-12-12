"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireTeamMember } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { suppress } from "@/lib/compliance";
import { MAX_ATTACHMENT_BYTES, mailboxFor, mailboxesFor, messageFor, parseAddressList, sendFromMailbox, type Folder } from "@/lib/mail";

export type SendState = { ok: boolean; message: string; id?: string };

/** New message, reply or forward, sent from a mailbox the person can open. */
export async function sendMail(_prev: SendState, formData: FormData): Promise<SendState> {
  const profile = await requireTeamMember();
  const mailbox = await mailboxFor(profile, String(formData.get("mailbox_id") ?? ""));
  if (!mailbox) return { ok: false, message: "You don't have access to that mailbox." };

  const replyToId = String(formData.get("reply_to_id") ?? "");
  const original = replyToId ? await messageFor(profile, replyToId) : null;
  if (replyToId && (!original || original.mailbox.id !== mailbox.id)) return { ok: false, message: "That conversation is no longer available." };

  const forwardId = String(formData.get("forward_id") ?? "");
  const forwarded = forwardId ? await messageFor(profile, forwardId) : null;
  if (forwardId && !forwarded) return { ok: false, message: "The message you're forwarding is no longer available." };
  const keep = new Set(formData.getAll("forward_attachment").map(String));

  const text = String(formData.get("body") ?? "").slice(0, 50_000);
  if (!text.trim()) return { ok: false, message: "Write a message first." };

  const uploads = formData.getAll("files").filter((entry): entry is File => typeof entry === "object" && entry !== null && "arrayBuffer" in entry && entry.size > 0);
  if (uploads.reduce((sum, file) => sum + file.size, 0) > MAX_ATTACHMENT_BYTES) return { ok: false, message: "Attachments are over 5 MB in total. Share a Drive link for big files instead." };
  const files = await Promise.all(
    uploads.slice(0, 10).map(async (file) => ({ filename: file.name || "attachment", mimeType: file.type || "application/octet-stream", bytes: new Uint8Array(await file.arrayBuffer()) }))
  );

  const result = await sendFromMailbox({
    mailbox,
    senderId: profile.id,
    senderName: profile.display_name && !profile.display_name.includes("@") ? profile.display_name : "LYNVO",
    to: parseAddressList(String(formData.get("to") ?? "")),
    cc: parseAddressList(String(formData.get("cc") ?? "")),
    bcc: parseAddressList(String(formData.get("bcc") ?? "")),
    subject: String(formData.get("subject") ?? "").trim(),
    text,
    inReplyTo: original?.message ?? null,
    files,
    forwarded: forwarded ? forwarded.message.attachments.filter((file) => keep.has(file.key)) : [],
  });
  if (!result.ok) return { ok: false, message: result.message };

  revalidatePath("/staff/mail");
  return { ok: true, message: "Message sent.", id: result.id };
}

export type BulkOp = "archive" | "trash" | "spam" | "inbox" | "read" | "unread" | "star" | "unstar";
export type MailSnapshot = { id: string; folder: Folder; read_at: string | null; starred: boolean };
type Row = MailSnapshot & { mailbox_id: string; direction: "in" | "out" };

/** Only messages in a mailbox this person can open. */
async function ownRows(ids: string[]) {
  const profile = await requireTeamMember();
  const unique = [...new Set(ids.map(String))].slice(0, 500);
  if (!unique.length) return [];
  const allowed = new Set((await mailboxesFor(profile)).map((box) => box.id));
  const { data } = await createAdminClient().from("mail_messages").select("id, mailbox_id, direction, folder, read_at, starred").in("id", unique);
  return ((data ?? []) as Row[]).filter((row) => allowed.has(row.mailbox_id));
}

/** Writes rows grouped by identical values, so a bulk action is a handful of queries. */
async function apply(rows: Row[], change: (row: Row) => Partial<MailSnapshot> | null) {
  const groups = new Map<string, { values: Partial<MailSnapshot>; ids: string[] }>();
  for (const row of rows) {
    const values = change(row);
    if (!values) continue;
    const key = JSON.stringify(values);
    const group = groups.get(key) ?? { values, ids: [] };
    group.ids.push(row.id);
    groups.set(key, group);
  }
  const db = createAdminClient();
  for (const { values, ids } of groups.values()) await db.from("mail_messages").update(values).in("id", ids);
}

/**
 * Archive / delete / spam / move to inbox / read / unread / star many
 * messages at once. Returns what they were before, for Undo.
 */
export async function bulkMail(ids: string[], op: BulkOp): Promise<{ ok: boolean; count: number; undo: MailSnapshot[] }> {
  const rows = await ownRows(ids);
  const now = new Date().toISOString();
  await apply(rows, (row) => {
    switch (op) {
      case "archive":
        return row.folder === "inbox" ? { folder: "archive" } : null;
      case "trash":
        return { folder: "trash" };
      case "spam":
        return row.direction === "in" ? { folder: "spam" } : null;
      case "inbox":
        return { folder: row.direction === "out" ? "sent" : "inbox" };
      case "read":
        return row.read_at ? null : { read_at: now };
      case "unread":
        return row.direction === "in" ? { read_at: null } : null;
      case "star":
        return { starred: true };
      case "unstar":
        return { starred: false };
    }
  });
  revalidatePath("/staff/mail", "layout");
  return { ok: true, count: rows.length, undo: rows.map(({ id, folder, read_at, starred }) => ({ id, folder, read_at, starred })) };
}

/** Undo: put messages back exactly as they were. */
export async function restoreMail(snapshots: MailSnapshot[]) {
  const before = new Map(snapshots.map((entry) => [entry.id, entry]));
  const rows = await ownRows([...before.keys()]);
  await apply(rows, (row) => {
    const previous = before.get(row.id)!;
    return { folder: previous.folder, read_at: previous.read_at, starred: Boolean(previous.starred) };
  });
  revalidatePath("/staff/mail", "layout");
  return { ok: true };
}

/** The sender asked not to get sales or marketing email: put them on the do-not-contact list. */
export async function doNotContact(formData: FormData) {
  const profile = await requireTeamMember();
  const found = await messageFor(profile, String(formData.get("id") ?? ""));
  if (!found) redirect("/staff/mail");
  await suppress(found.message.from_address, "manual", { source: `from mail to ${found.mailbox.address}`, note: found.message.subject.slice(0, 200), by: profile.id });
  revalidatePath(`/staff/mail/${found.message.id}`);
  redirect(`/staff/mail/${found.message.id}?dnc=1`);
}
