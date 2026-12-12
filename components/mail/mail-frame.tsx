"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Archive, Inbox, Layers, Mail, MailOpen, OctagonAlert, Send, Star, Trash2 } from "lucide-react";
import { isMailView, mailHref, type MailView } from "@/lib/mail-search";
import ComposeButton from "./compose-button";
import ComposeWindow from "./compose-window";
import MailToaster from "./mail-toaster";
import ShortcutHelp from "./shortcut-help";

export type RailMailbox = { id: string; address: string; display_name: string; unread: number; mine: boolean };

const VIEWS: { value: MailView; label: string; icon: typeof Inbox }[] = [
  { value: "inbox", label: "Inbox", icon: Inbox },
  { value: "starred", label: "Starred", icon: Star },
  { value: "unread", label: "Unread", icon: MailOpen },
  { value: "sent", label: "Sent", icon: Send },
  { value: "archive", label: "Archive", icon: Archive },
  { value: "spam", label: "Spam", icon: OctagonAlert },
  { value: "trash", label: "Trash", icon: Trash2 },
];

/**
 * Gmail-style frame for every Mail page: Compose, folders and mailboxes on
 * the left (a scrollable strip on phones), the floating compose window and
 * the Undo toast.
 */
export default function MailFrame({ mailboxes, fallbackBox, children }: { mailboxes: RailMailbox[]; fallbackBox: string; children: ReactNode }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const requested = params.get("box");
  const box = requested === "all" || mailboxes.some((entry) => entry.id === requested) ? requested! : fallbackBox;
  const folder = params.get("folder");
  // In a conversation, no folder is "current" unless the list it came from said so.
  const view: MailView | null = isMailView(folder) ? folder : pathname === "/staff/mail" ? "inbox" : null;
  const current = box === "all" ? null : mailboxes.find((entry) => entry.id === box) ?? null;
  const unread = current ? current.unread : mailboxes.reduce((sum, entry) => sum + entry.unread, 0);
  const label = (entry: RailMailbox) => (entry.mine ? "My mailbox" : entry.display_name);
  const composeFrom = current?.id ?? mailboxes[0]?.id;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[14.5rem_minmax(0,1fr)] lg:gap-6">
      <aside className="hidden lg:block">
        <div className="sticky top-6 space-y-5">
          <ComposeButton mailboxId={composeFrom} />
          <nav aria-label="Folders" className="space-y-0.5">
            {VIEWS.map(({ value, label: text, icon: Icon }) => {
              const active = view === value;
              const count = value === "inbox" || value === "unread" ? unread : 0;
              return (
                <Link
                  key={value}
                  href={mailHref(box, value)}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-r-full py-1.5 pl-3 pr-3 text-sm ${active ? "bg-sand-400/40 font-semibold text-ink-900" : "text-text-primary/80 hover:bg-sand-400/20"}`}
                >
                  <Icon aria-hidden className="h-4 w-4 shrink-0" />
                  <span className="flex-1">{text}</span>
                  {count > 0 && value === "inbox" && <span className="text-xs font-semibold">{count}</span>}
                </Link>
              );
            })}
          </nav>
          {mailboxes.length > 1 && (
            <nav aria-label="Mailboxes">
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-text-primary/50">Mailboxes</p>
              <div className="space-y-0.5">
                <Link
                  href={mailHref("all", view ?? "inbox")}
                  aria-current={box === "all" ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-r-full py-1.5 pl-3 pr-3 text-sm ${box === "all" ? "bg-ink-900 font-medium text-text-inverse" : "text-text-primary/80 hover:bg-sand-400/20"}`}
                >
                  <Layers aria-hidden className="h-4 w-4 shrink-0" />
                  <span className="flex-1">All mailboxes</span>
                </Link>
                {mailboxes.map((entry) => (
                  <Link
                    key={entry.id}
                    href={mailHref(entry.id, view ?? "inbox")}
                    aria-current={entry.id === box ? "page" : undefined}
                    title={entry.address}
                    className={`flex items-center gap-3 rounded-r-full py-1.5 pl-3 pr-3 text-sm ${entry.id === box ? "bg-ink-900 font-medium text-text-inverse" : "text-text-primary/80 hover:bg-sand-400/20"}`}
                  >
                    <Mail aria-hidden className="h-4 w-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{label(entry)}</span>
                    {entry.unread > 0 && <span className="text-xs font-semibold">{entry.unread}</span>}
                  </Link>
                ))}
              </div>
            </nav>
          )}
          <p className="px-3 text-xs leading-5 text-text-primary/50">
            Press <kbd className="rounded border border-border bg-surface px-1 font-mono">?</kbd> for keyboard shortcuts.
          </p>
        </div>
      </aside>

      {/* Phones and tablets: folders and mailboxes as two scrollable strips. */}
      <div className="space-y-2 lg:hidden">
        <nav aria-label="Folders" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1">
          {VIEWS.map(({ value, label: text }) => (
            <Link
              key={value}
              href={mailHref(box, value)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${view === value ? "border-ink-900 bg-ink-900 text-text-inverse" : "border-border bg-surface"}`}
            >
              {text}
              {value === "inbox" && unread > 0 ? ` · ${unread}` : ""}
            </Link>
          ))}
        </nav>
        {mailboxes.length > 1 && (
          <nav aria-label="Mailboxes" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1">
            {[{ id: "all", name: "All mailboxes", unread: 0 }, ...mailboxes.map((entry) => ({ id: entry.id, name: label(entry), unread: entry.unread }))].map((entry) => (
              <Link
                key={entry.id}
                href={mailHref(entry.id, view ?? "inbox")}
                className={`shrink-0 rounded-full border px-3 py-1 text-xs ${entry.id === box ? "border-brand-700 bg-brand-700 text-text-inverse" : "border-border bg-surface text-text-primary/80"}`}
              >
                {entry.name}
                {entry.unread > 0 ? ` · ${entry.unread}` : ""}
              </Link>
            ))}
          </nav>
        )}
      </div>

      <div className="min-w-0">{children}</div>

      <ComposeButton mailboxId={composeFrom} floating />
      <ComposeWindow mailboxes={mailboxes.map(({ id, address, display_name }) => ({ id, address, display_name }))} defaultMailboxId={composeFrom ?? ""} />
      <MailToaster />
      <ShortcutHelp />
    </div>
  );
}
