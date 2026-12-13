"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { saveSequence, setSequenceActive, stopEnrollment, writeSequence } from "@/app/admin/(dashboard)/growth/prospects/actions";

type Step = { delayDays: number; subject: string; body: string };
export type SequenceData = {
  id?: string;
  name: string;
  mailbox_id: string;
  steps: Step[];
  daily_limit: number;
  window_start: number;
  window_end: number;
  weekdays_only: boolean;
};

const FIELD = "w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm focus:border-brand-700 focus:outline-none";
const STARTER: Step[] = [
  {
    delayDays: 0,
    subject: "Quick idea for {{company}}",
    body: "Hi {{first_name}},\n\nI was looking at {{company}} online and noticed: {{signal}}. {{pitch}}\n\nWould a short call this week be useful? Happy to share a couple of ideas either way.\n\n{{my_name}}\nLYNVO",
  },
  { delayDays: 3, subject: "", body: "Hi {{first_name}}, just bringing this to the top of your inbox in case it got buried. Worth a 10-minute chat?\n\n{{my_name}}" },
  { delayDays: 5, subject: "", body: "Hi {{first_name}}, I won't keep following up. If improving {{website}} becomes a priority later, just reply to this email.\n\n{{my_name}}" },
];

export function SequenceEditor({ initial, mailboxes, onDone }: { initial?: SequenceData; mailboxes: { id: string; address: string }[]; onDone?: () => void }) {
  const router = useRouter();
  const blank = (): SequenceData => ({ name: "", mailbox_id: mailboxes[0]?.id ?? "", steps: STARTER, daily_limit: 30, window_start: 10, window_end: 18, weekdays_only: true });
  const [data, setData] = useState<SequenceData>(initial ?? blank());
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [ai, setAi] = useState({ open: false, offer: "", audience: "", busy: false });

  const setStep = (index: number, patch: Partial<Step>) => setData((current) => ({ ...current, steps: current.steps.map((step, i) => (i === index ? { ...step, ...patch } : step)) }));

  async function save() {
    setSaving(true);
    const result = await saveSequence(data);
    setSaving(false);
    setMessage(result.message);
    if (result.ok) {
      if (!initial) setData(blank());
      router.refresh();
      onDone?.();
    }
  }

  async function draft() {
    setAi((current) => ({ ...current, busy: true }));
    const result = await writeSequence({ offer: ai.offer, audience: ai.audience, steps: data.steps.length || 3 });
    setAi((current) => ({ ...current, busy: false, open: !result.ok }));
    if (result.ok) setData((current) => ({ ...current, steps: result.steps }));
    else setMessage(result.message);
  }

  if (!mailboxes.length) {
    return (
      <p className="rounded-card bg-warning/10 p-3 text-sm text-warning">
        No outreach mailbox yet. Open LYNVO OS → Mailboxes, pick (or create) a mailbox such as hello@ and turn on <strong>Outreach</strong>. It adds the postal address and
        one-click opt-out that cold email needs.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-text-primary/70">Name<input value={data.name} onChange={(event) => setData({ ...data, name: event.target.value })} placeholder="e.g. Restaurants without a website" className={`${FIELD} mt-1`} /></label>
        <label className="text-xs text-text-primary/70">
          Send from
          <select value={data.mailbox_id} onChange={(event) => setData({ ...data, mailbox_id: event.target.value })} className={`${FIELD} mt-1`}>
            {mailboxes.map((box) => <option key={box.id} value={box.id}>{box.address}</option>)}
          </select>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="text-xs text-text-primary/70">Max per day<input type="number" min={1} max={200} value={data.daily_limit} onChange={(event) => setData({ ...data, daily_limit: Number(event.target.value) })} className={`${FIELD} mt-1`} /></label>
        <label className="text-xs text-text-primary/70">From (IST hour)<input type="number" min={0} max={23} value={data.window_start} onChange={(event) => setData({ ...data, window_start: Number(event.target.value) })} className={`${FIELD} mt-1`} /></label>
        <label className="text-xs text-text-primary/70">Until (IST hour)<input type="number" min={1} max={24} value={data.window_end} onChange={(event) => setData({ ...data, window_end: Number(event.target.value) })} className={`${FIELD} mt-1`} /></label>
        <label className="flex items-end gap-2 pb-2 text-xs text-text-primary/70"><input type="checkbox" checked={data.weekdays_only} onChange={(event) => setData({ ...data, weekdays_only: event.target.checked })} /> Mon–Fri only</label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setAi({ ...ai, open: !ai.open })} className="inline-flex items-center gap-1.5 rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
          <Sparkles aria-hidden className="h-4 w-4 text-brand-700" /> Write with AI
        </button>
        <p className="text-xs text-text-primary/60">
          Placeholders: {"{{first_name}} {{company}} {{city}} {{website}} {{signal}} {{pitch}} {{my_name}}"}. {"{{signal}}"} is the first problem Research found on their site.
        </p>
      </div>
      {ai.open && (
        <div className="grid gap-2 rounded-card bg-canvas-warm p-3 sm:grid-cols-[1fr_1fr_auto]">
          <input value={ai.offer} onChange={(event) => setAi({ ...ai, offer: event.target.value })} placeholder="What you offer, e.g. a fast new website in 2 weeks" className={FIELD} />
          <input value={ai.audience} onChange={(event) => setAi({ ...ai, audience: event.target.value })} placeholder="Who, e.g. cafés in Goa" className={FIELD} />
          <button type="button" disabled={ai.busy || !ai.offer} onClick={draft} className="inline-flex items-center justify-center gap-1.5 rounded-card bg-ink-900 px-3 py-2 text-sm text-white disabled:opacity-50">
            {ai.busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Draft
          </button>
        </div>
      )}

      <ol className="space-y-3">
        {data.steps.map((step, index) => (
          <li key={index} className="rounded-card border border-border p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium text-ink-900">Email {index + 1}</span>
              {index === 0 ? (
                <span className="text-xs text-text-primary/60">sent first</span>
              ) : (
                <label className="flex items-center gap-1 text-xs text-text-primary/70">
                  <input type="number" min={1} max={60} value={step.delayDays} onChange={(event) => setStep(index, { delayDays: Number(event.target.value) })} className="w-14 rounded-card border border-border bg-canvas-warm px-2 py-1" />
                  days later, as a reply in the same thread, if they haven&apos;t answered
                </label>
              )}
              {data.steps.length > 1 && (
                <button type="button" onClick={() => setData({ ...data, steps: data.steps.filter((_, i) => i !== index) })} className="ml-auto text-text-primary/50 hover:text-error" aria-label={`Remove email ${index + 1}`}>
                  <Trash2 aria-hidden className="h-4 w-4" />
                </button>
              )}
            </div>
            {index === 0 && <input value={step.subject} onChange={(event) => setStep(index, { subject: event.target.value })} placeholder="Subject" className={`${FIELD} mt-2`} />}
            <textarea value={step.body} onChange={(event) => setStep(index, { body: event.target.value })} rows={index === 0 ? 7 : 4} className={`${FIELD} mt-2 font-mono text-xs`} />
          </li>
        ))}
      </ol>
      {data.steps.length < 6 && (
        <button type="button" onClick={() => setData({ ...data, steps: [...data.steps, { delayDays: 4, subject: "", body: "" }] })} className="inline-flex items-center gap-1 text-sm text-brand-700 hover:underline">
          <Plus aria-hidden className="h-4 w-4" /> Add a follow-up
        </button>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={saving} className="inline-flex items-center gap-1.5 rounded-card bg-ink-900 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50">
          {saving && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Save sequence
        </button>
        {message && <p role="status" className="text-sm text-text-primary/80">{message}</p>}
      </div>
    </div>
  );
}

export function SequenceCard({ sequence, mailboxes, stats, active }: { sequence: SequenceData & { id: string }; mailboxes: { id: string; address: string }[]; stats: Record<string, number>; active: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const total = Object.values(stats).reduce((sum, value) => sum + value, 0);
  async function toggle() {
    setBusy(true);
    await setSequenceActive(sequence.id, !active);
    setBusy(false);
    router.refresh();
  }
  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium text-ink-900">{sequence.name}</h3>
        <span className={`rounded-full px-2 py-0.5 text-[11px] ${active ? "bg-success/10 text-success" : "bg-canvas-warm text-text-primary/60"}`}>{active ? "Running" : "Paused"}</span>
        <span className="text-xs text-text-primary/60">{sequence.steps.length} emails · {mailboxes.find((box) => box.id === sequence.mailbox_id)?.address ?? "no mailbox"}</span>
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={toggle} disabled={busy} className="rounded-card border border-border px-2.5 py-1 text-xs hover:bg-canvas-warm">{active ? "Pause" : "Resume"}</button>
          <button type="button" onClick={() => setOpen(!open)} className="rounded-card border border-border px-2.5 py-1 text-xs hover:bg-canvas-warm">{open ? "Close" : "Edit"}</button>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-6">
        {[["Enrolled", total], ["Sending", stats.active ?? 0], ["Replied", stats.replied ?? 0], ["Finished", stats.finished ?? 0], ["Opted out", stats.opted_out ?? 0], ["Failed", (stats.failed ?? 0) + (stats.stopped ?? 0)]].map(([label, value]) => (
          <div key={label as string} className="rounded-card bg-canvas-warm p-2">
            <dt className="text-text-primary/60">{label}</dt>
            <dd className="font-display text-lg font-semibold text-ink-900">{value}</dd>
          </div>
        ))}
      </dl>
      {open && (
        <div className="mt-4 border-t border-border pt-4">
          <SequenceEditor initial={sequence} mailboxes={mailboxes} onDone={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

export function StopButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await stopEnrollment(id);
        setBusy(false);
        router.refresh();
      }}
      className="text-xs text-error hover:underline disabled:opacity-50"
    >
      Stop
    </button>
  );
}
