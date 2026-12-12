import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Paperclip, Star } from "lucide-react";
import { requireTeamMember } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { messageFor, type MailMessage } from "@/lib/mail";
import MailComposer from "@/components/mail/mail-composer";
import { doNotContact, markUnread, moveMessage, toggleStar } from "../actions";
import { suppressedAmong } from "@/lib/compliance";

export const metadata = { title: "Mail" };

const BUTTON = "rounded-card border border-border bg-surface px-3 py-1.5 text-sm hover:bg-canvas-warm";

/** Email HTML is shown in a sandbox (no scripts, no access to the app); links open in a new tab. */
function htmlDocument(html: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; form-action 'none'"><base target="_blank"><style>body{font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1c2e3a;margin:0;padding:16px;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>${html}</body></html>`;
}

function quote(message: MailMessage) {
  const body = (message.text_body ?? "").split("\n").slice(0, 40).map((line) => `> ${line}`).join("\n");
  const date = new Date(message.received_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  return `\n\nOn ${date}, ${message.from_name || message.from_address} wrote:\n${body}`;
}

export default async function MailMessagePage({ params, searchParams }: { params: { id: string }; searchParams: { sent?: string; dnc?: string } }) {
  const profile = await requireTeamMember();
  const found = await messageFor(profile, params.id);
  if (!found) notFound();
  const { message, mailbox } = found;
  const db = createAdminClient();
  const blocked = message.direction === "in" && (await suppressedAmong([message.from_address])).size > 0;

  if (message.direction === "in" && !message.read_at) {
    await db.from("mail_messages").update({ read_at: new Date().toISOString() }).eq("id", message.id);
  }

  const { data: threadRows } = await db
    .from("mail_messages")
    .select("*")
    .eq("mailbox_id", mailbox.id)
    .eq("thread_id", message.thread_id ?? message.id)
    .order("received_at", { ascending: true })
    .limit(50);
  const thread = ((threadRows ?? []) as MailMessage[]).filter((entry) => entry.folder !== "trash" || entry.id === message.id);
  const conversation = thread.length > 0 ? thread : [message];
  const latestIncoming = [...conversation].reverse().find((entry) => entry.direction === "in") ?? message;
  const replyTo = latestIncoming.direction === "in" ? latestIncoming.reply_to || latestIncoming.from_address : latestIncoming.to_addresses.join(", ");
  const subject = /^re:/i.test(message.subject) ? message.subject : `Re: ${message.subject}`;

  return (
    <div className="max-w-4xl">
      <Link href={`/staff/mail?box=${mailbox.id}&folder=${message.folder}`} className="inline-flex items-center gap-1 text-sm text-brand-700">
        <ArrowLeft aria-hidden className="h-4 w-4" /> {mailbox.display_name}
      </Link>
      <h1 className="mt-3 font-display text-2xl font-semibold text-ink-900 sm:text-3xl">{message.subject}</h1>
      {searchParams.sent && <p className="mt-3 rounded-card border border-success/40 bg-success/10 px-4 py-2 text-sm text-success">Reply sent.</p>}
      {(searchParams.dnc || blocked) && message.direction === "in" && (
        <p className="mt-3 rounded-card border border-warning/40 bg-warning/10 px-4 py-2 text-sm text-warning">
          {message.from_address} is on the do-not-contact list: outreach mailboxes and the CRM won&apos;t email them. A reply to their own question is still fine.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <form action={toggleStar}>
          <input type="hidden" name="id" value={message.id} />
          <button type="submit" className={`${BUTTON} inline-flex items-center gap-1`}>
            <Star aria-hidden className={`h-4 w-4 ${message.starred ? "fill-warning text-warning" : ""}`} /> {message.starred ? "Starred" : "Star"}
          </button>
        </form>
        {message.direction === "in" && (
          <form action={markUnread}>
            <input type="hidden" name="id" value={message.id} />
            <button type="submit" className={BUTTON}>Mark unread</button>
          </form>
        )}
        {(["inbox", "archive", "spam", "trash"] as const)
          .filter((folder) => folder !== message.folder && !(message.direction === "out" && folder === "inbox"))
          .map((folder) => (
            <form key={folder} action={moveMessage}>
              <input type="hidden" name="id" value={message.id} />
              <input type="hidden" name="folder" value={folder} />
              <button type="submit" className={BUTTON}>
                {folder === "inbox" ? "Move to inbox" : folder === "archive" ? "Archive" : folder === "spam" ? "Spam" : "Delete"}
              </button>
            </form>
          ))}
        {message.direction === "in" && !blocked && (
          <form action={doNotContact}>
            <input type="hidden" name="id" value={message.id} />
            <button type="submit" className={BUTTON} title="They asked not to get sales or marketing email">
              Do not contact
            </button>
          </form>
        )}
      </div>

      <div className="mt-6 space-y-4">
        {conversation.map((entry) => (
          <article key={entry.id} className={`rounded-card border bg-surface ${entry.id === message.id ? "border-ink-900/30" : "border-border"}`}>
            <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3">
              <div className="min-w-0 text-sm">
                <p className="font-medium text-ink-900">
                  {entry.from_name || entry.from_address} <span className="font-normal text-text-primary/60">&lt;{entry.from_address}&gt;</span>
                </p>
                <p className="truncate text-xs text-text-primary/60">
                  To {entry.to_addresses.join(", ")}
                  {entry.cc_addresses.length > 0 && ` · Cc ${entry.cc_addresses.join(", ")}`}
                </p>
              </div>
              <time className="text-xs text-text-primary/60" dateTime={entry.received_at}>
                {new Date(entry.received_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}
              </time>
            </header>
            {entry.html_body ? (
              <iframe
                title={`Message from ${entry.from_address}`}
                sandbox="allow-popups allow-popups-to-escape-sandbox"
                srcDoc={htmlDocument(entry.html_body)}
                className="h-[60vh] w-full rounded-b-card bg-white"
              />
            ) : (
              <pre className="whitespace-pre-wrap break-words px-4 py-4 font-body text-sm leading-6 text-text-primary/90">{entry.text_body}</pre>
            )}
            {entry.attachments.length > 0 && (
              <ul className="flex flex-wrap gap-2 border-t border-border px-4 py-3">
                {entry.attachments.map((file, index) => (
                  <li key={file.key}>
                    <a
                      href={`/staff/mail/attachment/${entry.id}/${index}`}
                      className="inline-flex items-center gap-1 rounded-card border border-border px-2.5 py-1 text-xs text-ink-900 hover:bg-canvas-warm"
                    >
                      <Paperclip aria-hidden className="h-3.5 w-3.5" /> {file.filename} · {Math.max(1, Math.round(file.size / 1024))} KB
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </div>

      <h2 className="mt-8 font-display text-lg font-semibold text-ink-900">Reply from {mailbox.address}</h2>
      <div className="mt-3">
        <MailComposer
          mailboxes={[mailbox]}
          replyToId={latestIncoming.id}
          defaults={{ mailboxId: mailbox.id, to: replyTo, subject, body: latestIncoming.direction === "in" ? quote(latestIncoming) : "" }}
        />
      </div>
    </div>
  );
}
