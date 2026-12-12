"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireTeamMember } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { suppress } from "@/lib/compliance";
import { isFolder, mailboxFor, messageFor, parseAddressList, sendFromMailbox } from "@/lib/mail";

export type SendState = { ok: boolean; message: string };

/** New message or reply, sent from a mailbox the person can open. */
export async function sendMail(_prev: SendState, formData: FormData): Promise<SendState> {
  const profile = await requireTeamMember();
  const mailbox = await mailboxFor(profile, String(formData.get("mailbox_id") ?? ""));
  if (!mailbox) return { ok: false, message: "You don't have access to that mailbox." };

  const replyToId = String(formData.get("reply_to_id") ?? "");
  const original = replyToId ? await messageFor(profile, replyToId) : null;
  if (replyToId && (!original || original.mailbox.id !== mailbox.id)) return { ok: false, message: "That conversation is no longer available." };

  const text = String(formData.get("body") ?? "").slice(0, 50_000);
  if (!text.trim()) return { ok: false, message: "Write a message first." };

  const result = await sendFromMailbox({
    mailbox,
    senderId: profile.id,
    senderName: profile.display_name && !profile.display_name.includes("@") ? profile.display_name : "LYNVO",
    to: parseAddressList(String(formData.get("to") ?? "")),
    cc: parseAddressList(String(formData.get("cc") ?? "")),
    subject: String(formData.get("subject") ?? "").trim(),
    text,
    inReplyTo: original?.message ?? null,
  });
  if (!result.ok) return { ok: false, message: result.message };

  revalidatePath("/staff/mail");
  redirect(original ? `/staff/mail/${original.message.id}?sent=1` : `/staff/mail?box=${mailbox.id}&folder=sent&sent=1`);
}

export async function moveMessage(formData: FormData) {
  const profile = await requireTeamMember();
  const found = await messageFor(profile, String(formData.get("id") ?? ""));
  const folder = formData.get("folder");
  if (!found || !isFolder(folder)) redirect("/staff/mail");
  await createAdminClient().from("mail_messages").update({ folder }).eq("id", found.message.id);
  revalidatePath("/staff/mail");
  redirect(`/staff/mail?box=${found.mailbox.id}&folder=${found.message.folder}`);
}

export async function toggleStar(formData: FormData) {
  const profile = await requireTeamMember();
  const found = await messageFor(profile, String(formData.get("id") ?? ""));
  if (!found) redirect("/staff/mail");
  await createAdminClient().from("mail_messages").update({ starred: !found.message.starred }).eq("id", found.message.id);
  revalidatePath(`/staff/mail/${found.message.id}`);
  redirect(`/staff/mail/${found.message.id}`);
}

export async function markUnread(formData: FormData) {
  const profile = await requireTeamMember();
  const found = await messageFor(profile, String(formData.get("id") ?? ""));
  if (!found) redirect("/staff/mail");
  await createAdminClient().from("mail_messages").update({ read_at: null }).eq("id", found.message.id);
  revalidatePath("/staff/mail");
  redirect(`/staff/mail?box=${found.mailbox.id}&folder=${found.message.folder}`);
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
