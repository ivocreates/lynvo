"use client";

import { useEffect, useState, useTransition } from "react";
import { useFormState, useFormStatus } from "react-dom";
import Link from "next/link";
import { Sparkles, Loader2, ListPlus, PhoneCall, CheckCircle2, XCircle } from "lucide-react";
import {
  previewCallLog,
  previewLeadImport,
  saveCallLog,
  saveImportedLeads,
  type CallPreview,
  type ImportPreview,
} from "@/app/admin/(dashboard)/crm/ai-actions";
import { ACTIVITY_OUTCOMES } from "@/lib/crm";

const FIELD = "w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";
const SUCCESS = ["interested", "meeting_booked", "proposal_requested", "replied"];
const FAIL = ["not_interested", "wrong_number"];

function Generate({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex w-full items-center justify-center gap-2 rounded-card bg-brand-700 px-4 py-3 text-sm font-semibold text-text-inverse hover:bg-ink-900 disabled:opacity-60 sm:w-auto"
    >
      {pending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Sparkles aria-hidden className="h-4 w-4" />}
      {pending ? "Reading…" : label}
    </button>
  );
}

function ImportTab({ configured }: { configured: boolean }) {
  const [state, action] = useFormState<ImportPreview, FormData>(previewLeadImport, { ok: false, message: "", leads: [], skipped: [] });
  const [selected, setSelected] = useState<boolean[]>([]);
  const [site, setSite] = useState<"studio" | "tech">("studio");
  const [source, setSource] = useState("ai_import");
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, startSave] = useTransition();

  useEffect(() => {
    setSelected(state.leads.map((lead) => !lead.duplicate));
    setResult(null);
  }, [state]);

  const chosen = state.leads.filter((_, index) => selected[index]);

  return (
    <div>
      <form action={action} className="space-y-3">
        <label htmlFor="import-text" className="block text-sm text-text-primary/80">
          Paste anything: rows from Google Sheets / Excel, a copied Google Maps list, JustDial results, or just type what you found. The assistant
          pulls out names, numbers, what they need and your research notes.
        </label>
        <textarea
          id="import-text"
          name="text"
          rows={8}
          maxLength={30000}
          required
          className={FIELD}
          placeholder={"Sharma Sweets, Andheri – 98200 12345 – no website, only Instagram, owner Rakesh\nGlow Salon Bandra 022 2640 0000, has old website, wants bookings online\n…"}
        />
        <Generate label="Find leads" />
        {!configured && <p className="text-xs text-warning">The AI key isn&apos;t set up yet, so this will show an error until it is.</p>}
      </form>

      {state.message && (
        <p role="status" className={`mt-4 rounded-card px-3 py-2 text-sm ${state.ok ? "bg-success/10 text-success" : "bg-error/10 text-error"}`}>
          {state.message}
        </p>
      )}

      {state.leads.length > 0 && (
        <div className="mt-4">
          <div className="mb-3 grid gap-2 sm:grid-cols-2">
            <label className="text-xs text-text-primary/70">
              Where you found them
              <select value={source} onChange={(event) => setSource(event.target.value)} className={`${FIELD} mt-1`}>
                <option value="ai_import">Research (AI import)</option>
                <option value="google_maps">Google Maps</option>
                <option value="instagram">Instagram</option>
                <option value="justdial">JustDial / IndiaMART</option>
                <option value="linkedin">LinkedIn</option>
                <option value="facebook">Facebook</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="text-xs text-text-primary/70">
              For
              <select value={site} onChange={(event) => setSite(event.target.value as "studio" | "tech")} className={`${FIELD} mt-1`}>
                <option value="studio">LYNVO Studio (web, design, branding)</option>
                <option value="tech">LYNVO Tech (software, security)</option>
              </select>
            </label>
          </div>
          <ul className="space-y-2">
            {state.leads.map((lead, index) => (
              <li key={`${lead.company}-${index}`} className={`rounded-card border p-3 ${selected[index] ? "border-brand-700/40 bg-surface" : "border-border bg-canvas-warm opacity-70"}`}>
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={Boolean(selected[index])}
                    onChange={(event) => setSelected((current) => current.map((value, i) => (i === index ? event.target.checked : value)))}
                    className="mt-1 h-5 w-5 shrink-0"
                  />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink-900">{lead.company}</span>
                      {lead.priority === "high" && <span className="rounded-card bg-success/10 px-1.5 text-[11px] text-success">high potential</span>}
                      {lead.duplicate && <span className="rounded-card bg-warning/10 px-1.5 text-[11px] text-warning">{lead.duplicate}</span>}
                    </span>
                    <span className="block text-xs text-text-primary/70">
                      {[lead.contact_name, lead.phone, lead.email, lead.city, lead.industry].filter(Boolean).join(" · ") || "No contact details"}
                    </span>
                    {lead.interests.length > 0 && <span className="mt-1 block text-xs text-brand-700">{lead.interests.join(", ")}</span>}
                    {lead.notes && <span className="mt-1 block text-xs text-text-primary/70">{lead.notes}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {state.skipped.length > 0 && <p className="mt-3 text-xs text-text-primary/60">Skipped: {state.skipped.join("; ")}</p>}
          <div className="sticky bottom-0 mt-4 flex flex-wrap items-center gap-3 border-t border-border bg-canvas-warm/95 py-3 backdrop-blur">
            <button
              type="button"
              disabled={saving || chosen.length === 0}
              onClick={() =>
                startSave(async () => {
                  const response = await saveImportedLeads(
                    JSON.stringify(chosen.map(({ duplicate: _duplicate, ...lead }) => lead)),
                    { site, source }
                  );
                  setResult(response);
                })
              }
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-card bg-success px-4 py-3 text-sm font-semibold text-text-inverse disabled:opacity-60 sm:flex-none"
            >
              {saving && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}
              Save {chosen.length} to call list
            </button>
            {result && (
              <p role="status" className={`text-sm ${result.ok ? "text-success" : "text-error"}`}>
                {result.message}{" "}
                {result.ok && (
                  <Link href="/admin/crm/today" className="underline">
                    Start calling →
                  </Link>
                )}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function CallsTab({ configured }: { configured: boolean }) {
  const [state, action] = useFormState<CallPreview, FormData>(previewCallLog, { ok: false, message: "", entries: [] });
  const [rows, setRows] = useState<(CallPreview["entries"][number] & { keep: boolean; create: boolean })[]>([]);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, startSave] = useTransition();

  useEffect(() => {
    setRows(state.entries.map((entry) => ({ ...entry, keep: true, create: !entry.lead_id })));
    setResult(null);
  }, [state]);

  const update = (index: number, changes: Partial<(typeof rows)[number]>) => setRows((current) => current.map((row, i) => (i === index ? { ...row, ...changes } : row)));
  const kept = rows.filter((row) => row.keep);
  const wins = kept.filter((row) => SUCCESS.includes(row.outcome)).length;

  return (
    <div>
      <form action={action} className="space-y-3">
        <label htmlFor="calls-text" className="block text-sm text-text-primary/80">
          After a calling session, type or paste what happened (even in short notes). The assistant matches each business to your leads, marks it
          successful or not, and sets follow-ups and meetings.
        </label>
        <textarea
          id="calls-text"
          name="text"
          rows={7}
          maxLength={30000}
          required
          className={FIELD}
          placeholder={"Sharma Sweets – owner interested in website + menu, call back Fri 4pm\nGlow Salon – no answer\nPatel Hardware – not interested, already has a designer\nCafe Mocha – meeting booked Tue 11am with Ivo"}
        />
        <Generate label="Read my notes" />
        {!configured && <p className="text-xs text-warning">The AI key isn&apos;t set up yet, so this will show an error until it is.</p>}
      </form>

      {state.message && (
        <p role="status" className={`mt-4 rounded-card px-3 py-2 text-sm ${state.ok ? "bg-success/10 text-success" : "bg-error/10 text-error"}`}>
          {state.message}
        </p>
      )}

      {rows.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-sm text-text-primary/80">
            <span className="font-semibold text-success">{wins} successful</span> · {kept.length - wins} unsuccessful / pending
          </p>
          <ul className="space-y-2">
            {rows.map((row, index) => (
              <li key={`${row.company}-${index}`} className={`rounded-card border p-3 text-sm ${row.keep ? "border-border bg-surface" : "border-border bg-canvas-warm opacity-60"}`}>
                <div className="flex items-start gap-3">
                  <input type="checkbox" checked={row.keep} onChange={(event) => update(index, { keep: event.target.checked })} className="mt-1 h-5 w-5 shrink-0" aria-label={`Keep ${row.company}`} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      {SUCCESS.includes(row.outcome) ? (
                        <CheckCircle2 aria-hidden className="h-4 w-4 text-success" />
                      ) : FAIL.includes(row.outcome) ? (
                        <XCircle aria-hidden className="h-4 w-4 text-error" />
                      ) : null}
                      <span className="font-medium text-ink-900">{row.matched ?? row.company}</span>
                      {!row.lead_id && <span className="rounded-card bg-warning/10 px-1.5 text-[11px] text-warning">not in CRM</span>}
                    </p>
                    <p className="mt-1 text-xs text-text-primary/70">{row.summary}</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <select value={row.outcome} onChange={(event) => update(index, { outcome: event.target.value })} className={FIELD} aria-label="Outcome">
                        {ACTIVITY_OUTCOMES.map((outcome) => (
                          <option key={outcome.value} value={outcome.value}>
                            {outcome.label}
                          </option>
                        ))}
                      </select>
                      <input type="date" value={row.follow_up_on} onChange={(event) => update(index, { follow_up_on: event.target.value })} className={FIELD} aria-label="Follow up on" />
                    </div>
                    {row.meeting_at && <p className="mt-1 text-xs text-success">Meeting: {row.meeting_at.replace("T", " at ")}</p>}
                    {!row.lead_id && (
                      <label className="mt-2 flex items-center gap-2 text-xs">
                        <input type="checkbox" checked={row.create} onChange={(event) => update(index, { create: event.target.checked })} /> Add as a new lead
                      </label>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="sticky bottom-0 mt-4 flex flex-wrap items-center gap-3 border-t border-border bg-canvas-warm/95 py-3 backdrop-blur">
            <button
              type="button"
              disabled={saving || kept.length === 0}
              onClick={() =>
                startSave(async () => {
                  const response = await saveCallLog(JSON.stringify(kept.map(({ keep: _keep, matched: _matched, ...row }) => row)));
                  setResult(response);
                })
              }
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-card bg-success px-4 py-3 text-sm font-semibold text-text-inverse disabled:opacity-60 sm:flex-none"
            >
              {saving && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}
              Save {kept.length} to the log
            </button>
            {result && (
              <p role="status" className={`text-sm ${result.ok ? "text-success" : "text-error"}`}>
                {result.message}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AiAssistant({ configured }: { configured: boolean }) {
  const [tab, setTab] = useState<"import" | "calls">("import");
  return (
    <div>
      <div role="tablist" aria-label="Assistant" className="mb-4 grid grid-cols-2 gap-1 rounded-card border border-border bg-surface p-1">
        {(
          [
            ["import", "Add leads", ListPlus],
            ["calls", "Log calls", PhoneCall],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`inline-flex items-center justify-center gap-2 rounded-card py-2.5 text-sm font-medium ${tab === key ? "bg-brand-700 text-text-inverse" : "text-text-primary/70 hover:bg-canvas-warm"}`}
          >
            <Icon aria-hidden className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>
      <div hidden={tab !== "import"}>
        <ImportTab configured={configured} />
      </div>
      <div hidden={tab !== "calls"}>
        <CallsTab configured={configured} />
      </div>
    </div>
  );
}
