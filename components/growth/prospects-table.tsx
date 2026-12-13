"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Search, ShieldCheck } from "lucide-react";
import { enrollLeads, researchLead, setLeadEmail, type ResearchResult } from "@/app/admin/(dashboard)/growth/prospects/actions";

export type ProspectRow = {
  id: string;
  company: string;
  contact_name: string | null;
  website: string | null;
  city: string | null;
  email: string | null;
  email_status: string | null;
  status: string;
  signals: { key: string; label: string; pitch: string }[];
  researched_at: string | null;
  enrolled: string | null;
};

const FIELD = "w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm focus:border-brand-700 focus:outline-none";

const EMAIL_TONE: Record<string, [string, string]> = {
  valid: ["Verified", "bg-success/10 text-success"],
  manual: ["Confirmed", "bg-success/10 text-success"],
  risky: ["Unverified", "bg-warning/10 text-warning"],
  guess: ["Guessed", "bg-warning/10 text-warning"],
  invalid: ["Bounces", "bg-error/10 text-error"],
};

export default function ProspectsTable({ rows, sequences }: { rows: ProspectRow[]; sequences: { id: string; name: string }[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, ResearchResult>>({});
  const [picked, setSequence] = useState(sequences[0]?.id ?? "");
  // A sequence created after the page loaded (or one paused meanwhile) still resolves to a valid choice.
  const sequence = sequences.some((entry) => entry.id === picked) ? picked : (sequences[0]?.id ?? "");
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<{ id: string; email: string } | null>(null);

  const toggle = (id: string) => setSelected((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));

  async function research(id: string) {
    setBusy(id);
    try {
      const result = await researchLead(id);
      setResults((current) => ({ ...current, [id]: result }));
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function researchSelected() {
    for (const id of selected) await research(id);
  }

  async function confirm(id: string, email: string) {
    setBusy(id);
    const result = await setLeadEmail(id, email, "manual");
    setBusy(null);
    setEditing(null);
    setMessage(result.message);
    router.refresh();
  }

  async function enroll() {
    if (!sequence || !selected.length) return;
    setBusy("enroll");
    const result = await enrollLeads(sequence, selected);
    setBusy(null);
    setMessage(result.message);
    if (result.ok) setSelected([]);
    router.refresh();
  }

  if (!rows.length) {
    return (
      <p className="rounded-card border border-dashed border-border bg-surface p-6 text-sm text-text-primary/70">
        No open leads with a website or email yet. Add some from the <Link href="/admin/growth/finder" className="text-brand-700 underline">Lead finder</Link>, a{" "}
        <Link href="/admin/growth/lists" className="text-brand-700 underline">call list</Link> or the <Link href="/admin/crm/leads" className="text-brand-700 underline">CRM</Link>.
      </p>
    );
  }

  return (
    <div>
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-card border border-border bg-surface p-3">
        <span className="text-sm text-text-primary/70">{selected.length} selected</span>
        <button
          type="button"
          disabled={!selected.length || Boolean(busy)}
          onClick={researchSelected}
          className="inline-flex items-center gap-1.5 rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm disabled:opacity-50"
        >
          <Search aria-hidden className="h-4 w-4" /> Research
        </button>
        <span className="mx-1 h-5 w-px bg-border" />
        <select value={sequence} onChange={(event) => setSequence(event.target.value)} className="rounded-card border border-border bg-canvas-warm px-2 py-1.5 text-sm" aria-label="Sequence">
          {sequences.length ? sequences.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>) : <option value="">Create a sequence first</option>}
        </select>
        <button
          type="button"
          disabled={!selected.length || !sequence || Boolean(busy)}
          onClick={enroll}
          className="inline-flex items-center gap-1.5 rounded-card bg-ink-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
        >
          {busy === "enroll" && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Add to sequence
        </button>
        {message && <p role="status" className="w-full text-sm text-text-primary/80">{message}</p>}
      </div>

      <ul className="mt-3 divide-y divide-border rounded-card border border-border bg-surface">
        {rows.map((row) => {
          const result = results[row.id];
          const tone = row.email_status ? EMAIL_TONE[row.email_status] : undefined;
          return (
            <li key={row.id} className="p-3 sm:p-4">
              <div className="flex items-start gap-3">
                <input type="checkbox" checked={selected.includes(row.id)} onChange={() => toggle(row.id)} className="mt-1 h-4 w-4" aria-label={`Select ${row.company}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Link href={`/admin/crm/leads/${row.id}`} className="font-medium text-ink-900 hover:underline">{row.company}</Link>
                    {row.contact_name && <span className="text-sm text-text-primary/70">{row.contact_name}</span>}
                    {row.city && <span className="text-xs text-text-primary/50">{row.city}</span>}
                    {row.enrolled && <span className="rounded-full bg-brand-700/10 px-2 py-0.5 text-xs text-brand-700">In “{row.enrolled}”</span>}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                    {row.website && (
                      <a href={row.website} target="_blank" rel="noreferrer" className="truncate text-xs text-brand-700 hover:underline">
                        {row.website.replace(/^https?:\/\//, "")}
                      </a>
                    )}
                    {editing?.id === row.id ? (
                      <span className="flex items-center gap-1">
                        <input value={editing.email} onChange={(event) => setEditing({ id: row.id, email: event.target.value })} className={`${FIELD} w-60 py-1`} type="email" />
                        <button type="button" onClick={() => confirm(row.id, editing.email)} className="rounded-card bg-ink-900 px-2 py-1 text-xs text-white">Save</button>
                        <button type="button" onClick={() => setEditing(null)} className="px-1 text-xs text-text-primary/60">Cancel</button>
                      </span>
                    ) : row.email ? (
                      <span className="flex items-center gap-1.5">
                        <span className="text-xs">{row.email}</span>
                        {tone && <span className={`rounded-full px-2 py-0.5 text-[11px] ${tone[1]}`}>{tone[0]}</span>}
                        {row.email_status !== "valid" && row.email_status !== "manual" && (
                          <button type="button" onClick={() => confirm(row.id, row.email!)} title="I know this address is right" className="inline-flex items-center gap-0.5 text-[11px] text-brand-700 hover:underline">
                            <ShieldCheck aria-hidden className="h-3 w-3" /> Confirm
                          </button>
                        )}
                        <button type="button" onClick={() => setEditing({ id: row.id, email: row.email! })} className="text-[11px] text-text-primary/60 hover:underline">Change</button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => setEditing({ id: row.id, email: "" })} className="text-xs text-text-primary/60 hover:underline">+ Add email</button>
                    )}
                  </div>
                  {row.signals.length > 0 && (
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {row.signals.map((signal) => (
                        <li key={signal.key} title={signal.pitch} className="rounded-full border border-sand-400/60 bg-sand-400/15 px-2 py-0.5 text-[11px] text-ink-900">{signal.label}</li>
                      ))}
                    </ul>
                  )}
                  {result && !result.ok && <p className="mt-2 text-xs text-error">{result.message}</p>}
                  {result?.ok && (
                    <div className="mt-2 rounded-card bg-canvas-warm p-3 text-xs">
                      {result.people.length > 0 && <p><strong>People found:</strong> {result.people.map((person) => `${person.name} (${person.role})`).join(", ")}</p>}
                      {result.emails.length > 0 ? (
                        <ul className="mt-1 space-y-1">
                          {result.emails.slice(0, 6).map((candidate) => (
                            <li key={candidate.email} className="flex flex-wrap items-center gap-2">
                              <span>{candidate.email}</span>
                              <span className={`rounded-full px-2 py-0.5 ${EMAIL_TONE[candidate.status]?.[1] ?? ""}`}>{EMAIL_TONE[candidate.status]?.[0] ?? candidate.status}</span>
                              <span className="text-text-primary/50">{candidate.source}{candidate.note ? ` · ${candidate.note}` : ""}</span>
                              {candidate.status !== "invalid" && candidate.email !== row.email && (
                                <button type="button" onClick={() => confirm(row.id, candidate.email)} className="text-brand-700 hover:underline">Use this</button>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p>No email found. Add one by hand if you know it.</p>
                      )}
                      {result.signals.length === 0 && <p className="mt-1 text-text-primary/60">No obvious problems with their website.</p>}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => research(row.id)}
                  disabled={Boolean(busy) || !row.website}
                  title={row.website ? "Look at their website for problems we can fix, people and emails" : "No website on this lead"}
                  className="inline-flex shrink-0 items-center gap-1 rounded-card border border-border px-2.5 py-1.5 text-xs hover:bg-canvas-warm disabled:opacity-40"
                >
                  {busy === row.id ? <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" /> : <Search aria-hidden className="h-3.5 w-3.5" />}
                  {row.researched_at ? "Again" : "Research"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
