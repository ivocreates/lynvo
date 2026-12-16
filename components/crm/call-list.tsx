"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { CalendarClock, Loader2, Mail, MessageCircle, Phone, Search, StickyNote, Undo2, X } from "lucide-react";
import { markLead, restoreLead } from "@/app/admin/(dashboard)/crm/list/actions";
import { CLOSED_STAGES, LIST_MARKERS, STAGE_AS_MARKER, type ListMarker } from "@/lib/call-list-markers";
import { phoneDigits, whatsappLink } from "@/lib/crm";

export type ListLead = {
  id: string;
  company: string;
  contact_name: string | null;
  designation: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  industry: string | null;
  status: string;
  priority: string | null;
  next_follow_up: string | null;
  last_contacted_at: string | null;
  notes: string | null;
  owner_id: string | null;
  updated_at: string;
};

type Tab = "all" | "due" | "new" | "follow_up" | "called" | "interested" | "on_hold" | "closed";

const isClosed = (lead: ListLead) => CLOSED_STAGES.includes(lead.status);
const isDue = (lead: ListLead, today: string) => !isClosed(lead) && Boolean(lead.next_follow_up && lead.next_follow_up <= today);

const TABS: { key: Tab; label: string; match: (lead: ListLead, today: string) => boolean }[] = [
  { key: "all", label: "All open", match: (lead, today) => !isClosed(lead) && (lead.status !== "on_hold" || isDue(lead, today)) },
  { key: "due", label: "Due today", match: isDue },
  { key: "new", label: "Not called", match: (lead) => lead.status === "new" || lead.status === "researching" },
  { key: "follow_up", label: "Follow up", match: (lead) => lead.status === "follow_up" },
  { key: "called", label: "Called", match: (lead) => lead.status === "contacted" },
  { key: "interested", label: "Interested", match: (lead) => lead.status === "meeting" || lead.status === "proposal" },
  { key: "on_hold", label: "On hold", match: (lead) => lead.status === "on_hold" },
  { key: "closed", label: "Closed", match: isClosed },
];

const PRIORITY: Record<string, number> = { high: 0, medium: 1, low: 2 };

/** Due first (oldest first), then never-called (high priority first), then later follow-ups, then the rest. */
function rank(lead: ListLead, today: string) {
  if (isDue(lead, today)) return 0;
  if (!lead.last_contacted_at && !lead.next_follow_up) return 1;
  if (lead.next_follow_up) return 2;
  return 3;
}

function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function dueLabel(date: string, today: string) {
  const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days < 0) return { text: `Overdue ${-days}d`, tone: "text-error font-semibold" };
  if (days === 0) return { text: "Today", tone: "text-warning font-semibold" };
  if (days === 1) return { text: "Tomorrow", tone: "text-text-primary/70" };
  return { text: new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }), tone: "text-text-primary/70" };
}

type Toast = { text: string; error?: boolean; undo?: { id: string; status: string; next_follow_up: string | null } };

export default function CallList({
  leads,
  today,
  me,
  owners,
  initialTab,
}: {
  leads: ListLead[];
  today: string;
  me: string;
  owners: Record<string, string>;
  initialTab?: string;
}) {
  const [items, setItems] = useState(leads);
  const [tab, setTab] = useState<Tab>(TABS.some((entry) => entry.key === initialTab) ? (initialTab as Tab) : "all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(50);
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => setItems(leads), [leads]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undo ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => setShown(50), [tab, query]);

  const counts = useMemo(() => Object.fromEntries(TABS.map((entry) => [entry.key, items.filter((lead) => entry.match(lead, today)).length])) as Record<Tab, number>, [items, today]);

  const visible = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matcher = TABS.find((entry) => entry.key === tab)!.match;
    const list = items.filter((lead) => {
      if (!matcher(lead, today)) return false;
      if (!words.length) return true;
      const haystack = [lead.company, lead.contact_name, lead.phone, lead.email, lead.city, lead.industry].filter(Boolean).join(" ").toLowerCase();
      return words.every((word) => haystack.includes(word));
    });
    if (tab === "closed") return list.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return list.sort(
      (a, b) =>
        rank(a, today) - rank(b, today) ||
        (a.next_follow_up ?? "9999").localeCompare(b.next_follow_up ?? "9999") ||
        (PRIORITY[a.priority ?? "medium"] ?? 1) - (PRIORITY[b.priority ?? "medium"] ?? 1) ||
        a.company.localeCompare(b.company),
    );
  }, [items, tab, query, today]);

  function apply(id: string, patch: Partial<ListLead>) {
    setItems((current) => current.map((lead) => (lead.id === id ? { ...lead, ...patch, updated_at: new Date().toISOString() } : lead)));
  }

  async function mark(lead: ListLead, marker: ListMarker, date: string | null, note: string | null) {
    const definition = LIST_MARKERS.find((entry) => entry.value === marker)!;
    const before = { status: lead.status, next_follow_up: lead.next_follow_up };
    const result = await markLead({ id: lead.id, marker, date, note });
    if (!result.ok) {
      setToast({ text: result.message, error: true });
      return false;
    }
    apply(lead.id, {
      status: result.status,
      next_follow_up: result.next_follow_up,
      owner_id: result.owner_id,
      ...(result.last_contacted_at ? { last_contacted_at: result.last_contacted_at } : {}),
      ...(result.note ? { notes: result.note } : {}),
    });
    const where = CLOSED_STAGES.includes(result.status) ? " and moved to Closed" : result.next_follow_up ? `, follow up ${dueLabel(result.next_follow_up, today).text.toLowerCase()}` : "";
    setToast({ text: `${lead.company}: ${definition.label}${where}.`, undo: { id: lead.id, ...before } });
    return true;
  }

  async function undo() {
    const target = toast?.undo;
    if (!target) return;
    setToast(null);
    const result = await restoreLead(target);
    if (result.ok) apply(target.id, { status: target.status, next_follow_up: target.next_follow_up });
    else setToast({ text: "Couldn't undo that. Open the lead to change it.", error: true });
  }

  return (
    <div className="pb-24">
      <div className="sticky top-0 z-20 -mx-4 mb-3 border-b border-border bg-canvas/95 px-4 pb-3 pt-1 backdrop-blur sm:mx-0 sm:rounded-card sm:border sm:px-3 sm:pt-3">
        <label className="relative block">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-primary/50" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search business, person, phone, city…"
            aria-label="Search the list"
            className="w-full rounded-card border border-border bg-surface py-2.5 pl-9 pr-3 text-base focus:border-brand-700 focus:outline-none sm:text-sm"
          />
        </label>
        <div role="tablist" aria-label="Which leads" className="mt-2 flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
          {TABS.map((entry) => {
            const on = entry.key === tab;
            const closed = entry.key === "closed";
            return (
              <button
                key={entry.key}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setTab(entry.key)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  on ? "border-ink-900 bg-ink-900 text-white" : closed ? "border-transparent text-text-primary/50 hover:text-ink-900" : "border-border bg-surface text-text-primary/80 hover:border-ink-900"
                } ${closed ? "ml-auto" : ""}`}
              >
                {entry.label}
                <span className={`ml-1.5 ${on ? "text-white/70" : entry.key === "due" && counts.due > 0 ? "font-semibold text-warning" : "text-text-primary/50"}`}>{counts[entry.key]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-card border border-dashed border-border p-10 text-center text-sm text-text-primary/70">
          {query
            ? "Nobody matches that search."
            : tab === "due"
              ? "Nothing due today. Nice work."
              : tab === "closed"
                ? "No closed leads yet."
                : "Nothing here. Import or add leads on the Leads page."}
          {tab !== "closed" && !query && (
            <div className="mt-4">
              <Link href="/admin/crm/leads#add" className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-white">
                Add a lead
              </Link>
            </div>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
          {visible.slice(0, shown).map((lead) => (
            <Row key={lead.id} lead={lead} today={today} owner={lead.owner_id && lead.owner_id !== me ? owners[lead.owner_id] : undefined} onMark={mark} />
          ))}
        </ul>
      )}
      {visible.length > shown && (
        <div className="mt-4 text-center">
          <button type="button" onClick={() => setShown((count) => count + 50)} className="rounded-card border border-border bg-surface px-4 py-2 text-sm hover:bg-canvas-warm">
            Show more ({visible.length - shown} left)
          </button>
        </div>
      )}

      {toast && (
        <div role="status" className="fixed inset-x-3 bottom-20 z-50 mx-auto flex max-w-md items-center gap-3 rounded-card bg-ink-900 px-4 py-3 text-sm text-white shadow-lg md:bottom-6">
          <span className={`flex-1 ${toast.error ? "text-red-200" : ""}`}>{toast.text}</span>
          {toast.undo && (
            <button type="button" onClick={undo} className="inline-flex items-center gap-1 font-semibold text-sand-400 hover:underline">
              <Undo2 aria-hidden className="h-4 w-4" /> Undo
            </button>
          )}
          <button type="button" onClick={() => setToast(null)} aria-label="Close" className="text-white/60 hover:text-white">
            <X aria-hidden className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

const QUICK_DATES: Record<string, { label: string; days: number | null }[]> = {
  follow_up: [
    { label: "Tomorrow", days: 1 },
    { label: "In 3 days", days: 3 },
    { label: "Next week", days: 7 },
    { label: "In 2 weeks", days: 14 },
  ],
  on_hold: [
    { label: "No date", days: null },
    { label: "In 2 weeks", days: 14 },
    { label: "In 1 month", days: 30 },
    { label: "In 3 months", days: 90 },
  ],
};

function Row({
  lead,
  today,
  owner,
  onMark,
}: {
  lead: ListLead;
  today: string;
  owner?: string;
  onMark: (lead: ListLead, marker: ListMarker, date: string | null, note: string | null) => Promise<boolean>;
}) {
  const [panel, setPanel] = useState<null | "note" | "follow_up" | "on_hold">(null);
  const [note, setNote] = useState("");
  const [date, setDate] = useState("");
  const [pending, startTransition] = useTransition();
  const [busyMarker, setBusyMarker] = useState<string | null>(null);

  const closed = isClosed(lead);
  const stage = STAGE_AS_MARKER[lead.status] ?? { label: lead.status, tone: "border-border" };
  const due = lead.next_follow_up && !closed ? dueLabel(lead.next_follow_up, today) : null;
  const wa = whatsappLink(lead.phone);
  const markers = LIST_MARKERS.filter((marker) => (closed ? marker.value === "reopen" : marker.value !== "reopen"));

  function send(marker: ListMarker, pickedDate: string | null) {
    setBusyMarker(marker);
    startTransition(async () => {
      const ok = await onMark(lead, marker, pickedDate, note.trim() || null);
      setBusyMarker(null);
      if (ok) {
        setNote("");
        setDate("");
        setPanel(null);
      }
    });
  }

  function tap(marker: (typeof LIST_MARKERS)[number]) {
    if (marker.asksDate) {
      setPanel(panel === marker.value ? null : (marker.value as "follow_up" | "on_hold"));
      setDate(marker.value === "follow_up" ? addDays(today, 1) : "");
      return;
    }
    send(marker.value, null);
  }

  return (
    <li className={`px-4 py-3.5 sm:px-5 ${due && due.text.startsWith("Overdue") ? "bg-error/[0.03]" : ""}`}>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {lead.priority === "high" && <span title="High priority" className="h-2 w-2 shrink-0 rounded-full bg-error" />}
            <Link href={`/admin/crm/leads/${lead.id}`} className="truncate font-display text-base font-semibold text-ink-900 hover:underline">
              {lead.company}
            </Link>
            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${stage.tone}`}>{stage.label}</span>
            {due && (
              <span className={`inline-flex items-center gap-1 text-xs ${due.tone}`}>
                <CalendarClock aria-hidden className="h-3.5 w-3.5" /> {due.text}
              </span>
            )}
            {owner && <span className="text-xs text-text-primary/50">· {owner}</span>}
          </div>
          <p className="mt-0.5 truncate text-sm text-text-primary/70">
            {[lead.contact_name && `${lead.contact_name}${lead.designation ? ` (${lead.designation})` : ""}`, lead.industry, lead.city].filter(Boolean).join(" · ") || "No contact details yet"}
          </p>
          {lead.notes && <p className="mt-1 line-clamp-2 whitespace-pre-line text-xs text-text-primary/60">{lead.notes}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {lead.phone ? (
            <a href={`tel:+${phoneDigits(lead.phone)}`} className="inline-flex items-center gap-1.5 rounded-card bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-ink-900">
              <Phone aria-hidden className="h-4 w-4" />
              <span className="font-mono text-xs">{lead.phone}</span>
            </a>
          ) : (
            <span className="text-xs text-text-primary/50">No phone</span>
          )}
          {wa && (
            <a href={wa} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${lead.company}`} className="rounded-card border border-border p-2 text-ink-900 hover:bg-canvas-warm">
              <MessageCircle aria-hidden className="h-4 w-4" />
            </a>
          )}
          {lead.email && (
            <Link href={`/admin/crm/leads/${lead.id}#outreach`} aria-label={`Email ${lead.company}`} title={lead.email} className="rounded-card border border-border p-2 text-ink-900 hover:bg-canvas-warm">
              <Mail aria-hidden className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5" aria-label={`Mark ${lead.company}`}>
        {markers.map((marker) => {
          const current =
            (marker.value === "called" && lead.status === "contacted") ||
            (marker.value === "follow_up" && lead.status === "follow_up") ||
            (marker.value === "interested" && (lead.status === "meeting" || lead.status === "proposal")) ||
            (marker.value === "on_hold" && lead.status === "on_hold");
          return (
            <button
              key={marker.value}
              type="button"
              disabled={pending}
              onClick={() => tap(marker)}
              aria-pressed={current || panel === marker.value}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-full border px-3 text-xs font-medium transition active:scale-95 disabled:opacity-60 ${
                current || panel === marker.value ? `${marker.tone} ring-1 ring-current` : "border-border bg-surface text-text-primary/80 hover:border-ink-900"
              }`}
            >
              {busyMarker === marker.value && <Loader2 aria-hidden className="h-3 w-3 animate-spin" />}
              {marker.label}
              {marker.asksDate && " ▾"}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setPanel(panel === "note" ? null : "note")}
          aria-pressed={panel === "note" || Boolean(note)}
          className={`ml-auto inline-flex min-h-[34px] items-center gap-1 rounded-full px-2.5 text-xs ${note ? "text-brand-700" : "text-text-primary/60 hover:text-ink-900"}`}
        >
          <StickyNote aria-hidden className="h-3.5 w-3.5" /> {note ? "Note added" : "Note"}
        </button>
      </div>

      {panel && (
        <div className="mt-2.5 rounded-card border border-border bg-canvas-warm/60 p-3">
          {(panel === "follow_up" || panel === "on_hold") && (
            <>
              <p className="text-xs font-medium text-ink-900">{panel === "follow_up" ? "When should we follow up?" : "Check back on (optional)"}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {QUICK_DATES[panel].map((option) => {
                  const value = option.days === null ? "" : addDays(today, option.days);
                  return (
                    <button
                      key={option.label}
                      type="button"
                      onClick={() => setDate(value)}
                      className={`rounded-full border px-3 py-1 text-xs ${date === value ? "border-ink-900 bg-ink-900 text-white" : "border-border bg-surface"}`}
                    >
                      {option.label}
                    </button>
                  );
                })}
                <input
                  type="date"
                  value={date}
                  min={today}
                  onChange={(event) => setDate(event.target.value)}
                  aria-label="Pick a date"
                  className="rounded-card border border-border bg-surface px-2 py-1 text-base sm:text-xs"
                />
              </div>
            </>
          )}
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={2}
            placeholder="Note (optional): who you spoke to, what they need, budget…"
            className={`${panel === "note" ? "" : "mt-2"} w-full rounded-card border border-border bg-surface px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm`}
          />
          <div className="mt-2 flex items-center gap-2">
            {panel !== "note" ? (
              <button
                type="button"
                disabled={pending || (panel === "follow_up" && !date)}
                onClick={() => send(panel, date || null)}
                className="rounded-card bg-ink-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-60"
              >
                {pending ? "Saving…" : `Save as ${panel === "follow_up" ? "Follow up" : "On hold"}`}
              </button>
            ) : (
              <p className="text-xs text-text-primary/60">The note is saved with the next marker you tap.</p>
            )}
            <button type="button" onClick={() => setPanel(null)} className="text-xs text-text-primary/60 hover:text-ink-900">
              Close
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
