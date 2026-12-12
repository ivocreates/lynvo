"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ChevronLeft, ChevronRight, Inbox, Mail, MailOpen, OctagonAlert, Paperclip, RefreshCw, Star, Trash2 } from "lucide-react";
import { bulkMail, restoreMail, type BulkOp } from "@/app/staff/mail/actions";
import type { MailView } from "@/lib/mail-search";
import { isTyping, toast } from "./events";

export type ThreadRow = {
  key: string;
  ids: string[];
  href: string;
  participants: string;
  count: number;
  subject: string;
  snippet: string;
  date: string;
  dateTitle: string;
  unread: boolean;
  starred: boolean;
  attachment: boolean;
  mailbox: string | null;
  outgoing: boolean;
};

const DONE: Record<BulkOp, string> = {
  archive: "archived",
  trash: "moved to Trash",
  spam: "marked as spam",
  inbox: "moved to Inbox",
  read: "marked as read",
  unread: "marked as unread",
  star: "starred",
  unstar: "unstarred",
};

/** Ops that take the conversation out of the current list. */
const LEAVES: Partial<Record<MailView, BulkOp[]>> = {
  inbox: ["archive", "trash", "spam"],
  starred: ["trash", "spam", "unstar"],
  unread: ["archive", "trash", "spam", "read"],
  sent: ["trash"],
  archive: ["inbox", "trash", "spam"],
  spam: ["inbox", "trash"],
  trash: ["inbox"],
};

function IconButton({ label, onClick, children, disabled }: { label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className="inline-flex h-9 w-9 items-center justify-center rounded-full text-text-primary/75 hover:bg-sand-400/30 hover:text-ink-900 disabled:opacity-40"
    >
      {children}
    </button>
  );
}

export default function ThreadList({
  threads,
  view,
  heading,
  unreadTotal,
  page,
  pageCount,
  total,
  pageHref,
  searchBox,
  emptyText,
}: {
  threads: ThreadRow[];
  view: MailView;
  heading: string;
  unreadTotal: number;
  page: number;
  pageCount: number;
  total: string;
  pageHref: { prev: string | null; next: string | null };
  searchBox: React.ReactNode;
  emptyText: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [starOverride, setStarOverride] = useState<Map<string, boolean>>(new Map());
  const [readOverride, setReadOverride] = useState<Map<string, boolean>>(new Map());
  const [cursor, setCursor] = useState(0);
  const [refreshing, startRefresh] = useTransition();
  const listRef = useRef<HTMLUListElement>(null);

  // New data from the server replaces local guesses.
  useEffect(() => {
    setHidden(new Set());
    setStarOverride(new Map());
    setReadOverride(new Map());
    setSelected((current) => new Set([...current].filter((key) => threads.some((thread) => thread.key === key))));
  }, [threads]);

  const visible = useMemo(
    () =>
      threads
        .filter((thread) => !hidden.has(thread.key))
        .map((thread) => ({ ...thread, starred: starOverride.get(thread.key) ?? thread.starred, unread: readOverride.has(thread.key) ? !readOverride.get(thread.key) : thread.unread })),
    [threads, hidden, starOverride, readOverride]
  );

  // Tab title shows unread mail, like Gmail's "Inbox (3)".
  useEffect(() => {
    const previous = document.title;
    document.title = unreadTotal > 0 ? `(${unreadTotal}) ${heading} · LYNVO Mail` : `${heading} · LYNVO Mail`;
    return () => {
      document.title = previous;
    };
  }, [unreadTotal, heading]);

  // Check for new mail every minute while the tab is open and nothing is selected.
  useEffect(() => {
    const tick = setInterval(() => {
      if (document.visibilityState === "visible" && selected.size === 0) startRefresh(() => router.refresh());
    }, 60_000);
    return () => clearInterval(tick);
  }, [router, selected.size]);

  const run = useCallback(
    async (op: BulkOp, keys: string[]) => {
      const rows = threads.filter((thread) => keys.includes(thread.key));
      if (!rows.length) return;
      const ids = rows.flatMap((thread) => thread.ids);
      if ((LEAVES[view] ?? []).includes(op)) setHidden((current) => new Set([...current, ...keys]));
      if (op === "star" || op === "unstar") setStarOverride((current) => new Map([...current, ...keys.map((key) => [key, op === "star"] as const)]));
      if (op === "read" || op === "unread") setReadOverride((current) => new Map([...current, ...keys.map((key) => [key, op === "read"] as const)]));
      setSelected(new Set());
      const result = await bulkMail(ids, op);
      const what = rows.length === 1 ? "Conversation" : `${rows.length} conversations`;
      toast({
        message: `${what} ${DONE[op]}.`,
        undo: ["read", "unread", "star", "unstar"].includes(op)
          ? undefined
          : async () => {
              await restoreMail(result.undo);
              toast({ message: "Action undone." });
              router.refresh();
            },
      });
      router.refresh();
    },
    [threads, view, router]
  );

  const selectedKeys = [...selected];
  const target = () => (selectedKeys.length ? selectedKeys : visible[cursor] ? [visible[cursor].key] : []);
  const anyUnread = visible.some((thread) => selected.has(thread.key) && thread.unread);
  const allSelected = visible.length > 0 && visible.every((thread) => selected.has(thread.key));

  function toggle(key: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  // Keyboard: j/k move, x select, o/Enter open, e archive, # delete, s star, Shift+I/U read/unread, / search.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event) || event.ctrlKey || event.metaKey || event.altKey) return;
      const current = visible[cursor];
      const keys = selected.size ? [...selected] : current ? [current.key] : [];
      switch (event.key) {
        case "j":
        case "ArrowDown":
          if (event.key === "ArrowDown" && document.activeElement && document.activeElement !== document.body && !listRef.current?.contains(document.activeElement)) return;
          setCursor((value) => Math.min(value + 1, visible.length - 1));
          break;
        case "k":
        case "ArrowUp":
          if (event.key === "ArrowUp" && document.activeElement && document.activeElement !== document.body && !listRef.current?.contains(document.activeElement)) return;
          setCursor((value) => Math.max(value - 1, 0));
          break;
        case "x":
          if (current) toggle(current.key);
          break;
        case "o":
        case "Enter":
          if (!current || (event.key === "Enter" && document.activeElement?.tagName === "BUTTON")) return;
          router.push(current.href);
          break;
        case "e":
          void run(view === "archive" || view === "trash" || view === "spam" ? "inbox" : "archive", keys);
          break;
        case "#":
          void run("trash", keys);
          break;
        case "!":
          void run("spam", keys);
          break;
        case "s":
          if (current) void run(current.starred ? "unstar" : "star", keys);
          break;
        case "I":
          void run("read", keys);
          break;
        case "U":
          void run("unread", keys);
          break;
        case "/":
          (document.getElementById("mail-search") as HTMLInputElement | null)?.focus();
          break;
        default:
          return;
      }
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, cursor, selected, run, view, router]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const moveOps =
    view === "trash"
      ? [{ op: "inbox" as const, label: "Restore to inbox", icon: Inbox }]
      : view === "spam"
        ? [
            { op: "inbox" as const, label: "Not spam", icon: Inbox },
            { op: "trash" as const, label: "Delete", icon: Trash2 },
          ]
        : view === "archive"
          ? [
              { op: "inbox" as const, label: "Move to inbox", icon: Inbox },
              { op: "spam" as const, label: "Report spam", icon: OctagonAlert },
              { op: "trash" as const, label: "Delete", icon: Trash2 },
            ]
          : view === "sent"
            ? [{ op: "trash" as const, label: "Delete", icon: Trash2 }]
            : [
                { op: "archive" as const, label: "Archive", icon: Archive },
                { op: "spam" as const, label: "Report spam", icon: OctagonAlert },
                { op: "trash" as const, label: "Delete", icon: Trash2 },
              ];

  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface">
      <div className="border-b border-border px-2 py-2 sm:px-3">{searchBox}</div>

      {/* Toolbar: select all, then actions for the selection (or refresh / paging). */}
      <div className="flex items-center gap-1 border-b border-border px-2 py-1 sm:px-3">
        <label className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full hover:bg-sand-400/30" title="Select all">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand-700"
            checked={allSelected}
            ref={(element) => {
              if (element) element.indeterminate = selected.size > 0 && !allSelected;
            }}
            onChange={() => setSelected(allSelected ? new Set() : new Set(visible.map((thread) => thread.key)))}
            aria-label="Select all conversations on this page"
          />
        </label>
        {selected.size > 0 ? (
          <>
            {moveOps.map(({ op, label, icon: Icon }) => (
              <IconButton key={op} label={label} onClick={() => void run(op, target())}>
                <Icon aria-hidden className="h-4 w-4" />
              </IconButton>
            ))}
            <span className="mx-1 h-5 w-px bg-border" />
            <IconButton label={anyUnread ? "Mark as read" : "Mark as unread"} onClick={() => void run(anyUnread ? "read" : "unread", target())}>
              {anyUnread ? <MailOpen aria-hidden className="h-4 w-4" /> : <Mail aria-hidden className="h-4 w-4" />}
            </IconButton>
            <IconButton label="Star" onClick={() => void run("star", target())}>
              <Star aria-hidden className="h-4 w-4" />
            </IconButton>
            <span className="ml-2 text-sm text-text-primary/70">{selected.size} selected</span>
          </>
        ) : (
          <>
            <IconButton label="Refresh" onClick={() => startRefresh(() => router.refresh())}>
              <RefreshCw aria-hidden className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            </IconButton>
            <h1 className="ml-1 truncate font-display text-base font-semibold text-ink-900">{heading}</h1>
          </>
        )}
        <div className="ml-auto flex items-center gap-1 text-xs text-text-primary/60">
          <span className="hidden sm:inline">{total}</span>
          {pageHref.prev ? (
            <Link href={pageHref.prev} aria-label="Newer" className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-sand-400/30">
              <ChevronLeft aria-hidden className="h-4 w-4" />
            </Link>
          ) : (
            <span className="inline-flex h-8 w-8 items-center justify-center opacity-30"><ChevronLeft aria-hidden className="h-4 w-4" /></span>
          )}
          {pageHref.next ? (
            <Link href={pageHref.next} aria-label="Older" className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-sand-400/30">
              <ChevronRight aria-hidden className="h-4 w-4" />
            </Link>
          ) : (
            <span className="inline-flex h-8 w-8 items-center justify-center opacity-30"><ChevronRight aria-hidden className="h-4 w-4" /></span>
          )}
          <span className="sr-only">
            Page {page} of {pageCount}
          </span>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="px-6 py-16 text-center text-sm text-text-primary/60">{emptyText}</p>
      ) : (
        <ul ref={listRef} className="divide-y divide-border">
          {visible.map((thread, index) => {
            const isSelected = selected.has(thread.key);
            return (
              <li
                key={thread.key}
                data-index={index}
                onMouseEnter={() => setCursor(index)}
                className={`group relative flex items-center gap-1 pl-1 pr-2 sm:pl-2 ${isSelected ? "bg-brand-500/10" : thread.unread ? "bg-surface" : "bg-canvas-warm/60"} ${
                  index === cursor ? "shadow-[inset_3px_0_0_0_theme(colors.brand.700)]" : ""
                } hover:z-10 hover:shadow-[inset_0_-1px_0_0_theme(colors.border),0_1px_3px_rgba(28,46,58,0.15)]`}
              >
                <label className="inline-flex h-10 w-8 shrink-0 cursor-pointer items-center justify-center">
                  <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={isSelected} onChange={() => toggle(thread.key)} aria-label={`Select ${thread.subject}`} />
                </label>
                <button
                  type="button"
                  onClick={() => void run(thread.starred ? "unstar" : "star", [thread.key])}
                  aria-label={thread.starred ? "Unstar" : "Star"}
                  className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-sand-400/30 sm:inline-flex"
                >
                  <Star aria-hidden className={`h-4 w-4 ${thread.starred ? "fill-warning text-warning" : "text-text-primary/40"}`} />
                </button>
                <Link href={thread.href} className="flex min-w-0 flex-1 flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:gap-4">
                  <span className={`flex min-w-0 items-center gap-1.5 text-sm sm:w-48 sm:shrink-0 ${thread.unread ? "font-semibold text-ink-900" : "text-text-primary/80"}`}>
                    <span className="truncate">{thread.participants}</span>
                    {thread.count > 1 && <span className="shrink-0 text-xs font-normal text-text-primary/55">{thread.count}</span>}
                    <span className="ml-auto shrink-0 text-xs font-normal text-text-primary/60 sm:hidden">{thread.date}</span>
                  </span>
                  <span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                    {thread.mailbox && <span className="hidden shrink-0 rounded bg-sand-400/40 px-1.5 py-0.5 text-[11px] text-ink-900 md:inline">{thread.mailbox}</span>}
                    <span className="min-w-0 truncate">
                      <span className={thread.unread ? "font-semibold text-ink-900" : "text-ink-900"}>{thread.subject}</span>
                      {thread.snippet && <span className="text-text-primary/55"> — {thread.snippet}</span>}
                    </span>
                  </span>
                </Link>
                {thread.attachment && <Paperclip aria-label="Has attachments" className="hidden h-4 w-4 shrink-0 text-text-primary/50 sm:block" />}
                <time title={thread.dateTitle} className={`hidden w-16 shrink-0 text-right text-xs sm:block sm:group-hover:invisible ${thread.unread ? "font-semibold text-ink-900" : "text-text-primary/60"}`}>
                  {thread.date}
                </time>
                {/* Hover actions (desktop), like Gmail. */}
                <span className="absolute right-2 top-1/2 hidden -translate-y-1/2 items-center gap-0.5 rounded-full bg-surface sm:group-hover:flex">
                  {moveOps.slice(0, 2).map(({ op, label, icon: Icon }) => (
                    <IconButton key={op} label={label} onClick={() => void run(op, [thread.key])}>
                      <Icon aria-hidden className="h-4 w-4" />
                    </IconButton>
                  ))}
                  {view !== "sent" && (
                    <IconButton label={thread.unread ? "Mark as read" : "Mark as unread"} onClick={() => void run(thread.unread ? "read" : "unread", [thread.key])}>
                      {thread.unread ? <MailOpen aria-hidden className="h-4 w-4" /> : <Mail aria-hidden className="h-4 w-4" />}
                    </IconButton>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
