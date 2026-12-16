import { notFound } from "next/navigation";
import { requireTeamMember } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { messageFor, type MailMessage } from "@/lib/mail";
import { isMailView, mailHref } from "@/lib/mail-search";
import { suppressedAmong } from "@/lib/compliance";
import Conversation, { type ConversationMessage } from "@/components/mail/conversation";

export const metadata = { title: "Mail" };

const when = (iso: string, style: "full" | "short") => {
  const date = new Date(iso);
  if (style === "full") return date.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full", timeStyle: "short" });
  const sameDay = date.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) === new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
  return sameDay
    ? date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })
    : date.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
};

const plain = (message: MailMessage) =>
  message.text_body ??
  (message.html_body ?? "")
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

function quote(message: MailMessage) {
  const body = plain(message).split("\n").slice(0, 60).map((line) => `> ${line}`).join("\n");
  return `\n\nOn ${when(message.received_at, "full")}, ${message.from_name || message.from_address} wrote:\n${body}`;
}

const prefixed = (prefix: "Re" | "Fwd", subject: string) => (new RegExp(`^${prefix}:`, "i").test(subject) ? subject : `${prefix}: ${subject}`);

export default async function MailMessagePage({ params, searchParams }: { params: { id: string }; searchParams: { box?: string; folder?: string; q?: string; page?: string; dnc?: string } }) {
  const profile = await requireTeamMember();
  const found = await messageFor(profile, params.id);
  if (!found) notFound();
  const { message, mailbox } = found;
  const db = createAdminClient();

  const { data: threadRows } = await db
    .from("mail_messages")
    .select("*")
    .eq("mailbox_id", mailbox.id)
    .eq("thread_id", message.thread_id ?? message.id)
    .order("received_at", { ascending: true })
    .limit(100);
  // Trash and spam stay out of a normal conversation, unless that is where you opened it.
  const hide = message.folder === "trash" || message.folder === "spam" ? [] : ["trash", "spam"];
  const thread = ((threadRows ?? []) as MailMessage[]).filter((entry) => !hide.includes(entry.folder) || entry.id === message.id);
  const conversation = thread.length > 0 ? thread : [message];

  // Opening a conversation reads all of it.
  const unreadIds = conversation.filter((entry) => entry.direction === "in" && !entry.read_at).map((entry) => entry.id);
  if (unreadIds.length) await db.from("mail_messages").update({ read_at: new Date().toISOString() }).in("id", unreadIds);

  const latest = conversation[conversation.length - 1];
  const latestIncoming = [...conversation].reverse().find((entry) => entry.direction === "in") ?? null;
  const replyBase = latestIncoming ?? latest;
  const own = mailbox.address.toLowerCase();
  const replyTo = latestIncoming ? latestIncoming.reply_to || latestIncoming.from_address : latest.to_addresses.join(", ");
  const others = latestIncoming
    ? [...new Set([...latestIncoming.to_addresses, ...latestIncoming.cc_addresses].map((address) => address.toLowerCase()))].filter(
        (address) => !address.startsWith("bcc:") && address !== own && address !== replyTo.toLowerCase()
      )
    : [];
  const subject = message.subject || "(no subject)";
  const blocked = latestIncoming ? (await suppressedAmong([latestIncoming.from_address])).size > 0 : false;

  const view = isMailView(searchParams.folder) ? searchParams.folder : message.folder;
  const box = searchParams.box ?? mailbox.id;
  const extra = `${searchParams.q ? `&q=${encodeURIComponent(searchParams.q)}` : ""}${Number(searchParams.page) > 1 ? `&page=${Number(searchParams.page)}` : ""}`;

  const forwardHeader = [
    "",
    "",
    "---------- Forwarded message ----------",
    `From: ${latest.from_name ? `${latest.from_name} <${latest.from_address}>` : latest.from_address}`,
    `Date: ${when(latest.received_at, "full")}`,
    `Subject: ${latest.subject}`,
    `To: ${latest.to_addresses.join(", ")}`,
    "",
    plain(latest),
  ].join("\n");

  const messages: ConversationMessage[] = conversation.map((entry) => ({
    id: entry.id,
    outgoing: entry.direction === "out",
    fromName: entry.direction === "out" ? (entry.from_name ?? mailbox.display_name).split(" · ")[0] : entry.from_name ?? "",
    fromAddress: entry.from_address,
    to: entry.to_addresses,
    cc: entry.cc_addresses.filter((address) => !address.startsWith("bcc:")),
    bcc: entry.cc_addresses.filter((address) => address.startsWith("bcc:")).map((address) => address.slice(4)),
    date: when(entry.received_at, "full"),
    dateShort: when(entry.received_at, "short"),
    html: entry.html_body,
    text: entry.text_body,
    snippet: entry.snippet ?? "",
    attachments: entry.attachments.map((file, index) => ({ index, key: file.key, filename: file.filename, size: file.size })),
    wasUnread: unreadIds.includes(entry.id),
    delivery: entry.direction === "out" && entry.delivery_status ? { status: entry.delivery_status, detail: entry.delivery_detail ?? null } : null,
  }));

  return (
    <Conversation
      mailbox={{ id: mailbox.id, address: mailbox.address, display_name: mailbox.display_name }}
      subject={subject}
      folder={message.folder}
      starred={conversation.some((entry) => entry.starred)}
      messages={messages}
      backHref={mailHref(box, view, extra)}
      replyToId={replyBase.id}
      drafts={{
        reply: { to: replyTo, subject: prefixed("Re", subject), body: quote(replyBase) },
        replyAll: others.length ? { to: replyTo, cc: others.join(", "), subject: prefixed("Re", subject), body: quote(replyBase) } : null,
        forward: { id: latest.id, to: "", subject: prefixed("Fwd", subject), body: forwardHeader, files: latest.attachments.map((file) => ({ key: file.key, filename: file.filename, size: file.size })) },
      }}
      blocked={blocked}
      dncId={latestIncoming && !blocked ? latestIncoming.id : null}
      notice={
        (searchParams.dnc || blocked) && latestIncoming
          ? `${latestIncoming.from_address} is on the do-not-contact list: outreach mailboxes and the CRM won't email them. A reply to their own question is still fine.`
          : null
      }
    />
  );
}
