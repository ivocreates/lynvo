"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArrowLeft, Ban, Forward, Inbox, Mail, OctagonAlert, Paperclip, Reply, ReplyAll, Star, Trash2 } from "lucide-react";
import { bulkMail, doNotContact, restoreMail, type BulkOp } from "@/app/staff/mail/actions";
import ComposeForm, { type ComposeMailbox, type ForwardFile } from "./compose-form";
import MailBody from "./mail-body";
import { isTyping, toast } from "./events";

export type ConversationMessage = {
  id: string;
  outgoing: boolean;
  fromName: string;
  fromAddress: string;
  to: string[];
  cc: string[];
  bcc: string[];
  date: string;
  dateShort: string;
  html: string | null;
  text: string | null;
  snippet: string;
  attachments: (ForwardFile & { index: number })[];
  wasUnread: boolean;
  /** Sent mail: what Resend reported (migration 0016). */
  delivery?: { status: string; detail: string | null } | null;
};

const DELIVERY: Record<string, { label: string; tone: string }> = {
  delivered: { label: "Delivered", tone: "border-success/40 bg-success/10 text-success" },
  delayed: { label: "Delayed", tone: "border-warning/40 bg-warning/10 text-warning" },
  bounced: { label: "Bounced: not delivered", tone: "border-error/40 bg-error/10 text-error" },
  complained: { label: "Marked as spam by recipient", tone: "border-error/40 bg-error/10 text-error" },
  failed: { label: "Failed to send", tone: "border-error/40 bg-error/10 text-error" },
};

type Draft = { to: string; cc?: string; subject: string; body: string };

function initials(name: string) {
  return name
    .replace(/["']/g, "")
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

function ToolbarButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} className="inline-flex h-9 w-9 items-center justify-center rounded-full text-text-primary/75 hover:bg-sand-400/30 hover:text-ink-900">
      {children}
    </button>
  );
}

export default function Conversation({
  mailbox,
  subject,
  folder,
  starred: initiallyStarred,
  messages,
  backHref,
  replyToId,
  drafts,
  blocked,
  dncId,
  notice,
}: {
  mailbox: ComposeMailbox;
  subject: string;
  folder: "inbox" | "sent" | "archive" | "spam" | "trash";
  starred: boolean;
  messages: ConversationMessage[];
  backHref: string;
  replyToId: string;
  drafts: { reply: Draft; replyAll: Draft | null; forward: Draft & { id: string; files: ForwardFile[] } };
  blocked: boolean;
  dncId: string | null;
  notice: string | null;
}) {
  const router = useRouter();
  const ids = messages.map((message) => message.id);
  const lastIndex = messages.length - 1;
  const [open, setOpen] = useState<Set<string>>(() => new Set(messages.filter((message, index) => index === lastIndex || message.wasUnread).map((message) => message.id)));
  const [mode, setMode] = useState<"reply" | "replyAll" | "forward" | null>(null);
  const [starred, setStarred] = useState(initiallyStarred);

  async function act(op: BulkOp, leave: boolean) {
    const result = await bulkMail(ids, op);
    const labels: Partial<Record<BulkOp, string>> = { archive: "Conversation archived.", trash: "Conversation moved to Trash.", spam: "Reported as spam.", inbox: "Moved to Inbox.", unread: "Marked as unread." };
    if (op === "star" || op === "unstar") {
      setStarred(op === "star");
      return;
    }
    toast({
      message: labels[op] ?? "Done.",
      undo:
        op === "unread"
          ? undefined
          : async () => {
              await restoreMail(result.undo);
              router.refresh();
            },
    });
    if (leave) router.push(backHref);
    else router.refresh();
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event) || event.ctrlKey || event.metaKey || event.altKey) return;
      const keys: Record<string, () => void> = {
        r: () => setMode("reply"),
        a: () => setMode(drafts.replyAll ? "replyAll" : "reply"),
        f: () => setMode("forward"),
        u: () => router.push(backHref),
        e: () => void act(folder === "inbox" ? "archive" : "inbox", true),
        "#": () => void act("trash", true),
        "!": () => void act("spam", true),
        s: () => void act(starred ? "unstar" : "star", false),
        U: () => void act("unread", true),
      };
      const handler = keys[event.key];
      if (!handler) return;
      event.preventDefault();
      handler();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (mode) document.getElementById("mail-reply")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [mode]);

  const draft = mode === "forward" ? drafts.forward : mode === "replyAll" && drafts.replyAll ? drafts.replyAll : drafts.reply;

  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-border px-2 py-1 sm:px-3">
        <Link href={backHref} title="Back (u)" aria-label="Back to the list" className="inline-flex h-9 w-9 items-center justify-center rounded-full text-text-primary/75 hover:bg-sand-400/30">
          <ArrowLeft aria-hidden className="h-4 w-4" />
        </Link>
        <span className="mx-1 h-5 w-px bg-border" />
        {folder === "inbox" ? (
          <ToolbarButton label="Archive (e)" onClick={() => void act("archive", true)}>
            <Archive aria-hidden className="h-4 w-4" />
          </ToolbarButton>
        ) : (
          <ToolbarButton label={folder === "spam" ? "Not spam" : "Move to inbox"} onClick={() => void act("inbox", true)}>
            <Inbox aria-hidden className="h-4 w-4" />
          </ToolbarButton>
        )}
        {folder !== "spam" && folder !== "sent" && (
          <ToolbarButton label="Report spam (!)" onClick={() => void act("spam", true)}>
            <OctagonAlert aria-hidden className="h-4 w-4" />
          </ToolbarButton>
        )}
        {folder !== "trash" && (
          <ToolbarButton label="Delete (#)" onClick={() => void act("trash", true)}>
            <Trash2 aria-hidden className="h-4 w-4" />
          </ToolbarButton>
        )}
        <span className="mx-1 h-5 w-px bg-border" />
        <ToolbarButton label="Mark as unread (Shift+U)" onClick={() => void act("unread", true)}>
          <Mail aria-hidden className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton label={starred ? "Unstar (s)" : "Star (s)"} onClick={() => void act(starred ? "unstar" : "star", false)}>
          <Star aria-hidden className={`h-4 w-4 ${starred ? "fill-warning text-warning" : ""}`} />
        </ToolbarButton>
        {dncId && !blocked && (
          <form action={doNotContact} className="contents">
            <input type="hidden" name="id" value={dncId} />
            <button type="submit" title="They asked not to get sales or marketing email" className="ml-1 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-text-primary/75 hover:bg-sand-400/30">
              <Ban aria-hidden className="h-3.5 w-3.5" /> Do not contact
            </button>
          </form>
        )}
        <span className="ml-auto hidden truncate pl-2 text-xs text-text-primary/55 sm:block">{mailbox.address}</span>
      </div>

      <div className="px-4 pb-6 pt-5 sm:px-8">
        <h1 className="font-display text-xl font-semibold text-ink-900 sm:text-2xl">{subject}</h1>
        {notice && <p className="mt-3 rounded-card border border-warning/40 bg-warning/10 px-4 py-2 text-sm text-warning">{notice}</p>}

        <div className="mt-5 divide-y divide-border">
          {messages.map((message, index) => {
            const expanded = open.has(message.id);
            const toggle = () =>
              setOpen((current) => {
                const next = new Set(current);
                if (next.has(message.id) && index !== lastIndex) next.delete(message.id);
                else next.add(message.id);
                return next;
              });
            // Long threads: collapse the middle into one "N older messages" bar.
            if (messages.length > 4 && index > 0 && index < lastIndex - 1 && !expanded && !open.has("__all")) {
              if (index !== 1) return null;
              const hiddenCount = messages.slice(1, lastIndex - 1).filter((entry) => !open.has(entry.id)).length;
              return (
                <button key="older" type="button" onClick={() => setOpen((current) => new Set([...current, "__all"]))} className="relative block w-full py-3 text-center text-xs font-medium text-brand-700 hover:underline">
                  {hiddenCount} older message{hiddenCount === 1 ? "" : "s"}
                </button>
              );
            }
            return (
              <article key={message.id} className="py-3">
                <header className={`flex items-start gap-3 ${index === lastIndex ? "" : "cursor-pointer"}`} onClick={index === lastIndex ? undefined : toggle}>
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${message.outgoing ? "bg-brand-700 text-text-inverse" : "bg-sand-400 text-ink-900"}`}>
                    {initials(message.fromName || message.fromAddress)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <p className="min-w-0 truncate text-sm">
                        <span className="font-semibold text-ink-900">{message.fromName || message.fromAddress}</span>
                        {expanded && <span className="text-xs text-text-primary/60"> &lt;{message.fromAddress}&gt;</span>}
                      </p>
                      <time title={message.date} className="ml-auto shrink-0 text-xs text-text-primary/60">
                        {message.dateShort}
                      </time>
                    </div>
                    {expanded ? (
                      <p className="truncate text-xs text-text-primary/60">
                        to {message.to.join(", ")}
                        {message.cc.length > 0 && `, cc ${message.cc.join(", ")}`}
                        {message.bcc.length > 0 && `, bcc ${message.bcc.join(", ")}`}
                      </p>
                    ) : (
                      <p className="truncate text-sm text-text-primary/60">{message.snippet}</p>
                    )}
                  </div>
                </header>
                {expanded && (
                  <div className="mt-3 sm:pl-12">
                    {message.delivery && DELIVERY[message.delivery.status] && (
                      <p className={`mb-3 rounded-card border px-3 py-2 text-xs ${DELIVERY[message.delivery.status].tone}`}>
                        <span className="font-semibold">{DELIVERY[message.delivery.status].label}</span>
                        {message.delivery.detail ? ` · ${message.delivery.detail}` : ""}
                        {message.delivery.status === "bounced" && " The address is now on the do-not-contact list; find a correct one before writing again."}
                      </p>
                    )}
                    {message.html ? (
                      <MailBody html={message.html} title={`Message from ${message.fromAddress}`} />
                    ) : (
                      <pre className="whitespace-pre-wrap break-words font-body text-sm leading-6 text-text-primary/90">{message.text}</pre>
                    )}
                    {message.attachments.length > 0 && (
                      <ul className="mt-4 flex flex-wrap gap-2">
                        {message.attachments.map((file) => (
                          <li key={file.key}>
                            <a
                              href={`/staff/mail/attachment/${message.id}/${file.index}`}
                              className="inline-flex max-w-[16rem] items-center gap-2 rounded-card border border-border px-3 py-2 text-xs text-ink-900 hover:bg-canvas-warm"
                            >
                              <Paperclip aria-hidden className="h-4 w-4 shrink-0 text-text-primary/60" />
                              <span className="min-w-0">
                                <span className="block truncate font-medium">{file.filename}</span>
                                <span className="text-text-primary/60">{Math.max(1, Math.round(file.size / 1024))} KB</span>
                              </span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>

        <div id="mail-reply" className="mt-4 sm:pl-12">
          {mode ? (
            <div className="flex flex-col overflow-hidden rounded-card border border-border shadow-sm">
              <div className="flex items-center gap-2 border-b border-border bg-canvas-warm px-3 py-1.5 text-xs text-text-primary/70">
                {mode === "forward" ? <Forward aria-hidden className="h-4 w-4" /> : mode === "replyAll" ? <ReplyAll aria-hidden className="h-4 w-4" /> : <Reply aria-hidden className="h-4 w-4" />}
                {mode === "forward" ? "Forward" : mode === "replyAll" ? "Reply all" : "Reply"} from {mailbox.address}
              </div>
              <ComposeForm
                key={mode}
                mailboxes={[mailbox]}
                defaults={{ mailboxId: mailbox.id, to: draft.to, cc: draft.cc, subject: draft.subject, body: draft.body }}
                replyToId={mode === "forward" ? undefined : replyToId}
                forward={mode === "forward" ? { id: drafts.forward.id, files: drafts.forward.files } : undefined}
                draftKey={`lynvo-mail-draft:${mode}:${replyToId}`}
                autoFocus={mode === "forward" ? "to" : "body"}
                bodyRows={8}
                onSent={() => {
                  setMode(null);
                  toast({ message: mode === "forward" ? "Forwarded." : "Reply sent." });
                  router.refresh();
                }}
                onDiscard={() => setMode(null)}
              />
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setMode("reply")} className="inline-flex items-center gap-2 rounded-full border border-border px-5 py-2 text-sm font-medium text-ink-900 hover:bg-canvas-warm">
                <Reply aria-hidden className="h-4 w-4" /> Reply
              </button>
              {drafts.replyAll && (
                <button type="button" onClick={() => setMode("replyAll")} className="inline-flex items-center gap-2 rounded-full border border-border px-5 py-2 text-sm font-medium text-ink-900 hover:bg-canvas-warm">
                  <ReplyAll aria-hidden className="h-4 w-4" /> Reply all
                </button>
              )}
              <button type="button" onClick={() => setMode("forward")} className="inline-flex items-center gap-2 rounded-full border border-border px-5 py-2 text-sm font-medium text-ink-900 hover:bg-canvas-warm">
                <Forward aria-hidden className="h-4 w-4" /> Forward
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
