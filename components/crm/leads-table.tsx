"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Globe, Loader2, Mail, MessageCircle, Phone, Trash2 } from "lucide-react";
import { archiveAllLost, archiveLeads, bulkDeleteLeads, bulkUpdateLeads, restoreLeads } from "@/app/admin/(dashboard)/crm/leads/bulk-actions";
import { ARCHIVE_REASONS, ARCHIVE_REASON_LABELS } from "@/lib/lead-filters";

export type LeadRow = {
  id: string;
  company: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  city: string | null;
  country: string | null;
  industry: string | null;
  status: string;
  priority: string | null;
  source: string;
  site: string;
  next_follow_up: string | null;
  last_contacted_at: string | null;
  owner_id: string | null;
  archive_reason?: string | null;
};

type Option = { value: string; label: string };

const PRIORITY_DOT: Record<string, string> = { high: "bg-error", medium: "bg-warning", low: "bg-border" };

function digits(phone: string | null) {
  const only = String(phone ?? "").split(/[\/,;]/)[0].replace(/\D/g, "").replace(/^0+/, "");
  return only.length === 10 ? `91${only}` : only;
}

export default function LeadsTable({
  rows,
  today,
  statuses,
  statusTones,
  sourceLabels,
  owners,
  isAdmin,
  archivedView = false,
}: {
  rows: LeadRow[];
  today: string;
  statuses: Option[];
  statusTones: Record<string, string>;
  sourceLabels: Record<string, string>;
  owners: { id: string; label: string }[];
  isAdmin: boolean;
  archivedView?: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const ownerName = new Map(owners.map((owner) => [owner.id, owner.label]));
  const statusLabel = new Map(statuses.map((status) => [status.value, status.label]));
  const all = rows.length > 0 && selected.length === rows.length;

  const toggle = (id: string) => setSelected((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));

  async function run(task: () => Promise<{ ok: boolean; message: string }>) {
    setBusy(true);
    const result = await task();
    setBusy(false);
    setMessage(result.message);
    if (result.ok) {
      setSelected([]);
      router.refresh();
    }
  }

  return (
    <div>
      {selected.length > 0 && (
        <div className="sticky top-0 z-20 mb-2 flex flex-wrap items-center gap-2 rounded-card border border-ink-900 bg-ink-900 px-3 py-2 text-sm text-white shadow-lg">
          <span className="font-medium">{selected.length} selected</span>
          <select
            aria-label="Set stage"
            disabled={busy}
            value=""
            onChange={(event) => event.target.value && run(() => bulkUpdateLeads(selected, { status: event.target.value }))}
            className="rounded-card bg-white/10 px-2 py-1 text-sm text-white [&>option]:text-ink-900"
          >
            <option value="">Set stage…</option>
            {statuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
          </select>
          <select
            aria-label="Set owner"
            disabled={busy}
            value=""
            onChange={(event) => event.target.value && run(() => bulkUpdateLeads(selected, { owner_id: event.target.value === "none" ? null : event.target.value }))}
            className="rounded-card bg-white/10 px-2 py-1 text-sm text-white [&>option]:text-ink-900"
          >
            <option value="">Give to…</option>
            <option value="none">Nobody</option>
            {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.label}</option>)}
          </select>
          <select
            aria-label="Set priority"
            disabled={busy}
            value=""
            onChange={(event) => event.target.value && run(() => bulkUpdateLeads(selected, { priority: event.target.value as "high" | "medium" | "low" }))}
            className="rounded-card bg-white/10 px-2 py-1 text-sm text-white [&>option]:text-ink-900"
          >
            <option value="">Priority…</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          {archivedView ? (
            <button type="button" disabled={busy} onClick={() => run(() => restoreLeads(selected))} className="rounded-card bg-white/10 px-2 py-1 hover:bg-white/20">
              Restore
            </button>
          ) : (
            <select
              aria-label="Archive"
              disabled={busy}
              value=""
              onChange={(event) => event.target.value && run(() => archiveLeads(selected, event.target.value))}
              className="rounded-card bg-white/10 px-2 py-1 text-sm text-white [&>option]:text-ink-900"
            >
              <option value="">Archive as…</option>
              {ARCHIVE_REASONS.map((reason) => <option key={reason.value} value={reason.value}>{reason.label}</option>)}
            </select>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => bulkUpdateLeads(selected, { next_follow_up: today }))}
            className="rounded-card bg-white/10 px-2 py-1 hover:bg-white/20"
          >
            Call today
          </button>
          {isAdmin && (
            <button
              type="button"
              disabled={busy}
              onClick={() => window.confirm(`Delete ${selected.length} lead${selected.length === 1 ? "" : "s"} for good? Their calls and notes go too.`) && run(() => bulkDeleteLeads(selected))}
              className="inline-flex items-center gap-1 rounded-card bg-error/80 px-2 py-1 hover:bg-error"
            >
              <Trash2 aria-hidden className="h-3.5 w-3.5" /> Delete
            </button>
          )}
          {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}
          <button type="button" onClick={() => setSelected([])} className="ml-auto text-xs text-white/70 hover:text-white">
            Clear
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="mb-2 rounded-card bg-canvas-warm px-3 py-2 text-sm text-ink-900">
          {message}
        </p>
      )}

      <div className="overflow-hidden rounded-card border border-border bg-surface">
        <div className="hidden grid-cols-[2rem_minmax(0,2.2fr)_minmax(0,1.6fr)_8rem_7rem_8rem] items-center gap-3 border-b border-border bg-canvas-warm px-3 py-2 text-xs font-medium uppercase tracking-[0.08em] text-text-primary/60 lg:grid">
          <input type="checkbox" aria-label="Select all" checked={all} onChange={() => setSelected(all ? [] : rows.map((row) => row.id))} className="h-4 w-4 accent-brand-700" />
          <span>Business</span>
          <span>Contact</span>
          <span>Stage</span>
          <span>Follow-up</span>
          <span>Owner</span>
        </div>
        <ul className="divide-y divide-border">
          {rows.map((lead) => {
            const wa = digits(lead.phone);
            const overdue = lead.next_follow_up && lead.next_follow_up < today;
            const international = lead.country && lead.country !== "India";
            return (
              <li
                key={lead.id}
                className={`grid grid-cols-[2rem_minmax(0,1fr)] items-start gap-x-3 gap-y-1 px-3 py-3 lg:grid-cols-[2rem_minmax(0,2.2fr)_minmax(0,1.6fr)_8rem_7rem_8rem] lg:items-center ${selected.includes(lead.id) ? "bg-brand-700/5" : "hover:bg-canvas-warm/50"}`}
              >
                <input type="checkbox" aria-label={`Select ${lead.company}`} checked={selected.includes(lead.id)} onChange={() => toggle(lead.id)} className="mt-1 h-4 w-4 accent-brand-700 lg:mt-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {lead.priority && <span title={`${lead.priority} priority`} className={`h-2 w-2 shrink-0 rounded-full ${PRIORITY_DOT[lead.priority] ?? "bg-border"}`} />}
                    <Link href={`/admin/crm/leads/${lead.id}`} className="truncate font-medium text-ink-900 hover:underline">
                      {lead.company}
                    </Link>
                    {lead.archive_reason && <span className="shrink-0 rounded-full bg-border/60 px-1.5 text-[10px] text-text-primary/70">{ARCHIVE_REASON_LABELS[lead.archive_reason] ?? "Archived"}</span>}
                    {international && <span className="shrink-0 rounded-full border border-brand-700/30 px-1.5 text-[10px] text-brand-700">{lead.country}</span>}
                  </div>
                  <p className="truncate text-xs text-text-primary/60">
                    {[lead.industry, lead.city, sourceLabels[lead.source] ?? lead.source, lead.site === "tech" ? "tech" : null].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="col-start-2 min-w-0 lg:col-start-auto">
                  {lead.contact_name && <p className="truncate text-sm text-ink-900">{lead.contact_name}</p>}
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    {lead.phone && (
                      <a href={`tel:+${digits(lead.phone)}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline" title={lead.phone}>
                        <Phone aria-hidden className="h-3 w-3" /> Call
                      </a>
                    )}
                    {wa.length >= 11 && (
                      <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-success hover:underline">
                        <MessageCircle aria-hidden className="h-3 w-3" /> WhatsApp
                      </a>
                    )}
                    {lead.email && (
                      <a href={`/staff/mail?compose=1&to=${encodeURIComponent(lead.email)}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline" title={lead.email}>
                        <Mail aria-hidden className="h-3 w-3" /> Email
                      </a>
                    )}
                    {lead.website && (
                      <a href={/^https?:/.test(lead.website) ? lead.website : `https://${lead.website}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-text-primary/60 hover:underline">
                        <Globe aria-hidden className="h-3 w-3" /> Site
                      </a>
                    )}
                    {!lead.phone && !lead.email && <span className="text-text-primary/40">No contact details</span>}
                  </div>
                </div>
                <div className="col-start-2 flex flex-wrap items-center gap-2 lg:col-start-auto lg:block">
                  <span className={`inline-block rounded-card border px-2 py-0.5 text-xs ${statusTones[lead.status] ?? ""}`}>{statusLabel.get(lead.status) ?? lead.status}</span>
                  <span className={`text-xs lg:hidden ${overdue ? "text-error" : "text-text-primary/60"}`}>{lead.next_follow_up ? `↻ ${lead.next_follow_up}` : ""}</span>
                </div>
                <span className={`hidden text-sm lg:block ${overdue ? "font-medium text-error" : "text-text-primary/70"}`}>{lead.next_follow_up ?? "—"}</span>
                <span className="hidden truncate text-sm text-text-primary/70 lg:block">{lead.owner_id ? ownerName.get(lead.owner_id) ?? "—" : "—"}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** "Hide N lost leads": archives every lead marked Lost in one go. */
export function HideLostButton({ count }: { count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        if (!window.confirm(`Archive all ${count} lost lead${count === 1 ? "" : "s"}? They're hidden from lists and can be restored from Archived.`)) return;
        setBusy(true);
        await archiveAllLost();
        setBusy(false);
        router.refresh();
      }}
      className="inline-flex items-center gap-1.5 rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm"
    >
      {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Hide {count} lost
    </button>
  );
}
