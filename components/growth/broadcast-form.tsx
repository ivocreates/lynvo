"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";
import { cancelBroadcast, countAudience, startBroadcast } from "@/app/admin/(dashboard)/growth/whatsapp/actions";
import type { Audience } from "@/lib/growth/broadcasts";

type Template = { name: string; language: string; body: string; variables: number };
const FIELD = "w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm focus:border-brand-700 focus:outline-none";

export function CancelBroadcast({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => confirm("Stop sending this broadcast?") && start(async () => (await cancelBroadcast(id), router.refresh()))}
      className="mt-2 text-xs text-error hover:underline"
    >
      Cancel the rest
    </button>
  );
}

export default function BroadcastForm({
  templates,
  templatesError,
  tags,
  lists,
  statuses,
  initialList,
}: {
  templates: Template[];
  templatesError: string | null;
  tags: string[];
  lists: { id: string; name: string }[];
  statuses: { value: string; label: string }[];
  initialList?: string | null;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [choice, setChoice] = useState("");
  const [params, setParams] = useState<string[]>([]);
  const preset = initialList && lists.some((list) => list.id === initialList) ? initialList : null;
  const [kind, setKind] = useState<Audience["kind"]>(preset ? "call_list" : "tag");
  const [value, setValue] = useState(preset ?? "");
  const [count, setCount] = useState<number | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  const template = templates.find((entry) => `${entry.name}|${entry.language}` === choice) ?? null;
  const audience: Audience | null = kind === "all" ? { kind } : value ? ({ kind, value } as Audience) : null;

  useEffect(() => {
    setCount(null);
    if (!audience) return;
    const timer = setTimeout(async () => setCount((await countAudience(audience)).count), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, value]);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!template || !audience) return;
        if (!confirm(`Send "${template.name}" to ${count ?? "these"} people? Meta charges per message.`)) return;
        start(async () => {
          const result = await startBroadcast({ name, template: template.name, language: template.language, params, audience });
          setStatus(result);
          if (result.ok) {
            setName("");
            setChoice("");
            setParams([]);
          }
          router.refresh();
        });
      }}
      className="space-y-3 self-start rounded-card border border-border bg-surface p-4"
    >
      <h2 className="font-display text-lg font-semibold text-ink-900">New broadcast</h2>
      {templatesError && <p className="rounded-card bg-warning/10 px-3 py-2 text-xs text-warning">{templatesError}</p>}
      <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Name, e.g. Diwali offer" className={FIELD} />
      <select value={choice} onChange={(event) => (setChoice(event.target.value), setParams([]))} required className={FIELD}>
        <option value="">Approved template…</option>
        {templates.map((entry) => (
          <option key={`${entry.name}|${entry.language}`} value={`${entry.name}|${entry.language}`}>
            {entry.name} ({entry.language})
          </option>
        ))}
      </select>
      {template && (
        <>
          <p className="whitespace-pre-wrap rounded-card bg-canvas-warm px-3 py-2 text-xs text-text-primary/80">{template.body}</p>
          {Array.from({ length: template.variables }, (_, index) => (
            <label key={index} className="block text-xs text-text-primary/70">
              Value for {`{{${index + 1}}}`}
              <input
                value={params[index] ?? ""}
                onChange={(event) => setParams(Object.assign([...params], { [index]: event.target.value }))}
                placeholder="e.g. {{first_name}} or fixed text"
                required
                className={`${FIELD} mt-1`}
              />
            </label>
          ))}
          {template.variables > 0 && <p className="text-[11px] text-text-primary/60">Use {"{{first_name}}"}, {"{{name}}"} or {"{{company}}"} to personalise each message.</p>}
        </>
      )}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-ink-900">Send to</legend>
        <select value={kind} onChange={(event) => (setKind(event.target.value as Audience["kind"]), setValue(""))} className={FIELD}>
          <option value="tag">Chats with a tag</option>
          <option value="call_list">A call list</option>
          <option value="lead_status">Leads at a stage</option>
          <option value="all">Everyone who has chatted with us</option>
        </select>
        {kind === "tag" && (
          <select value={value} onChange={(event) => setValue(event.target.value)} required className={FIELD}>
            <option value="">Tag…</option>
            {tags.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
        )}
        {kind === "call_list" && (
          <select value={value} onChange={(event) => setValue(event.target.value)} required className={FIELD}>
            <option value="">Call list…</option>
            {lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.name}
              </option>
            ))}
          </select>
        )}
        {kind === "lead_status" && (
          <select value={value} onChange={(event) => setValue(event.target.value)} required className={FIELD}>
            <option value="">Stage…</option>
            {statuses.map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </select>
        )}
        {audience && <p className="text-xs text-text-primary/70">{count === null ? "Counting…" : `${count} people with a WhatsApp number (opted-out skipped).`}</p>}
      </fieldset>
      <button type="submit" disabled={pending || !template || !audience || !count} className="inline-flex items-center gap-2 rounded-card bg-success px-4 py-2 text-sm font-semibold text-text-inverse disabled:opacity-50">
        {pending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Send aria-hidden className="h-4 w-4" />} Queue broadcast
      </button>
      {status && <p className={`text-sm ${status.ok ? "text-success" : "text-error"}`}>{status.message}</p>}
    </form>
  );
}
