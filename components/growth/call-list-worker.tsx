"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Loader2, MessageCircle, Phone, UserPlus } from "lucide-react";
import { archiveCallList, assignCallList, convertCallRow, deleteCallList, renameCallList, updateCallRow } from "@/app/admin/(dashboard)/growth/lists/actions";
import { MARKERS, MARKER_TONES, type Marker } from "@/lib/call-lists";

export type CallRow = {
  id: string;
  position: number;
  data: Record<string, string>;
  name: string | null;
  company: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  status: Marker;
  note: string | null;
  follow_up_on: string | null;
  lead_id: string | null;
};

const digits = (phone: string | null) => {
  const only = String(phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  return only.length === 10 ? `91${only}` : only;
};

function Row({ row, columns, today }: { row: CallRow; columns: string[]; today: string }) {
  const router = useRouter();
  const [state, setState] = useState(row);
  const [note, setNote] = useState(row.note ?? "");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function save(patch: Partial<Pick<CallRow, "status" | "note" | "follow_up_on">>) {
    // "Call back later" defaults to tomorrow (India time) unless a date is already set.
    if (patch.status === "follow_up" && patch.follow_up_on === undefined && !state.follow_up_on) {
      patch = { ...patch, follow_up_on: new Date(Date.now() + 86_400_000 + 330 * 60_000).toISOString().slice(0, 10) };
    }
    const before = state;
    setState({ ...state, ...patch });
    setBusy(patch.status ?? "save");
    const result = await updateCallRow(row.id, patch);
    setBusy(null);
    if (!result.ok) {
      setState(before);
      setError(result.message);
    } else setError("");
  }

  async function convert() {
    setBusy("convert");
    const result = await convertCallRow(row.id);
    setBusy(null);
    if (result.ok) {
      setState({ ...state, status: "converted", lead_id: result.id ?? null });
      router.refresh();
    } else setError(result.message);
  }

  const title = state.company || state.name || state.phone || `Row ${row.position + 1}`;
  const subtitle = state.company && state.name ? state.name : null;
  const extra = columns.filter((column) => row.data?.[column]).map((column) => [column, row.data[column]] as const);
  const wa = digits(state.phone);
  const overdue = state.status === "follow_up" && state.follow_up_on && state.follow_up_on <= today;

  return (
    <li className="p-3 sm:p-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="text-xs text-text-primary/40">{row.position + 1}</span>
            <span className="font-medium text-ink-900">{title}</span>
            {subtitle && <span className="text-sm text-text-primary/70">{subtitle}</span>}
            {state.city && <span className="text-xs text-text-primary/50">{state.city}</span>}
            <span className={`rounded-full border px-2 py-0.5 text-[11px] ${MARKER_TONES[state.status]}`}>{MARKERS.find((marker) => marker.value === state.status)?.label}</span>
            {overdue && <span className="text-[11px] font-medium text-warning">Call back today</span>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-sm">
            {state.phone && (
              <a href={`tel:${state.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
                <Phone aria-hidden className="h-3.5 w-3.5" /> {state.phone}
              </a>
            )}
            {wa.length >= 11 && (
              <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-success hover:underline">
                <MessageCircle aria-hidden className="h-3.5 w-3.5" /> WhatsApp
              </a>
            )}
            {state.email && <a href={`mailto:${state.email}`} className="text-xs text-text-primary/70 hover:underline">{state.email}</a>}
            {extra.length > 0 && (
              <button type="button" onClick={() => setOpen(!open)} className="inline-flex items-center gap-0.5 text-xs text-text-primary/60 hover:text-ink-900" aria-expanded={open}>
                All columns <ChevronDown aria-hidden className={`h-3 w-3 transition ${open ? "rotate-180" : ""}`} />
              </button>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {state.lead_id ? (
            <Link href={`/admin/crm/leads/${state.lead_id}`} className="rounded-card border border-brand-700/40 px-2.5 py-1 text-xs text-brand-700 hover:bg-brand-700/10">Open lead</Link>
          ) : (
            <button type="button" onClick={convert} disabled={Boolean(busy)} className="inline-flex items-center gap-1 rounded-card border border-border px-2.5 py-1 text-xs hover:bg-canvas-warm disabled:opacity-50">
              {busy === "convert" ? <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" /> : <UserPlus aria-hidden className="h-3.5 w-3.5" />} Add to CRM
            </button>
          )}
        </div>
      </div>

      {open && (
        <dl className="mt-2 grid gap-x-4 gap-y-1 rounded-card bg-canvas-warm p-3 text-xs sm:grid-cols-2">
          {extra.map(([key, value]) => (
            <div key={key} className="flex gap-2">
              <dt className="shrink-0 text-text-primary/60">{key}</dt>
              <dd className="min-w-0 break-words text-ink-900">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Mark this row">
        {MARKERS.filter((marker) => marker.value !== "new" && marker.value !== "converted").map((marker) => (
          <button
            key={marker.value}
            type="button"
            onClick={() => save({ status: state.status === marker.value ? "new" : marker.value })}
            disabled={state.status === "converted" || Boolean(busy)}
            aria-pressed={state.status === marker.value}
            className={`rounded-full border px-2.5 py-1 text-xs transition disabled:opacity-40 ${state.status === marker.value ? marker.tone + " font-medium" : "border-border bg-surface text-text-primary/70 hover:border-ink-900"}`}
          >
            {busy === marker.value ? "…" : marker.short}
          </button>
        ))}
      </div>

      <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          onBlur={() => note !== (state.note ?? "") && save({ note: note || null })}
          onKeyDown={(event) => event.key === "Enter" && (event.target as HTMLInputElement).blur()}
          placeholder="Note: what they said, best time to call…"
          className="w-full rounded-card border border-border bg-canvas-warm px-3 py-1.5 text-sm focus:border-brand-700 focus:outline-none"
        />
        {(state.status === "follow_up" || state.follow_up_on) && (
          <label className="flex items-center gap-2 text-xs text-text-primary/70">
            Call back on
            <input
              type="date"
              value={state.follow_up_on ?? ""}
              onChange={(event) => save({ follow_up_on: event.target.value || null })}
              className="rounded-card border border-border bg-canvas-warm px-2 py-1 text-sm"
            />
          </label>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-error">{error}</p>}
    </li>
  );
}

export default function CallListWorker({ rows, columns, today }: { rows: CallRow[]; columns: string[]; today: string }) {
  if (!rows.length) return <p className="mt-4 rounded-card border border-dashed border-border bg-surface p-6 text-sm text-text-primary/70">No rows here.</p>;
  return (
    <ul className="mt-4 divide-y divide-border rounded-card border border-border bg-surface">
      {rows.map((row) => (
        <Row key={row.id} row={{ ...row, data: row.data && typeof row.data === "object" ? row.data : {} }} columns={columns} today={today} />
      ))}
    </ul>
  );
}

export function ListSettings({
  list,
  team,
  canAssign,
  canDelete,
}: {
  list: { id: string; name: string; assigned_to: string | null; archived: boolean };
  team: { id: string; name: string }[];
  canAssign: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(list.name);
  const [message, setMessage] = useState("");

  async function run(task: () => Promise<{ ok: boolean; message: string }>, after?: () => void) {
    const result = await task();
    setMessage(result.message);
    if (result.ok) {
      after?.();
      router.refresh();
    }
  }

  return (
    <details className="mt-4 rounded-card border border-border bg-surface p-3 text-sm">
      <summary className="cursor-pointer text-text-primary/80">
        List settings · {list.assigned_to ? `with ${team.find((person) => person.id === list.assigned_to)?.name ?? "someone"}` : "not assigned"}
      </summary>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-xs text-text-primary/70">
          Name
          <span className="mt-1 flex gap-2">
            <input value={name} onChange={(event) => setName(event.target.value)} className="rounded-card border border-border bg-canvas-warm px-3 py-1.5 text-sm" />
            <button type="button" onClick={() => run(() => renameCallList(list.id, name))} className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">Save</button>
          </span>
        </label>
        {canAssign && (
          <label className="text-xs text-text-primary/70">
            Give it to
            <select defaultValue={list.assigned_to ?? ""} onChange={(event) => run(() => assignCallList(list.id, event.target.value || null))} className="mt-1 block rounded-card border border-border bg-canvas-warm px-3 py-1.5 text-sm">
              <option value="">Nobody</option>
              {team.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </label>
        )}
        <button type="button" onClick={() => run(() => archiveCallList(list.id, !list.archived))} className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
          {list.archived ? "Restore" : "Archive"}
        </button>
        {canDelete && (
          <button
            type="button"
            onClick={() => window.confirm("Delete this list and every row in it? Leads already added to the CRM stay.") && run(() => deleteCallList(list.id), () => router.push("/admin/growth/lists"))}
            className="rounded-card px-3 py-1.5 text-sm text-error hover:bg-error/5"
          >
            Delete list
          </button>
        )}
      </div>
      {message && <p role="status" className="mt-2 text-xs text-text-primary/70">{message}</p>}
    </details>
  );
}
