"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { deleteQuickReply, saveQuickReply } from "@/app/admin/(dashboard)/growth/whatsapp/actions";

type Reply = { id: string; shortcut: string; title: string; body: string };
const FIELD = "w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm focus:border-brand-700 focus:outline-none";
const EMPTY = { id: undefined as string | undefined, shortcut: "", title: "", body: "" };

const STARTERS = [
  { shortcut: "hello", title: "Greeting", body: "Hi {{first_name}}! Thanks for reaching out to LYNVO. How can we help you today?" },
  { shortcut: "pricing", title: "Pricing", body: "Our pricing depends on what you need. Could you share a few details (pages, features, timeline)? We'll send a clear quote within a day." },
  { shortcut: "meeting", title: "Book a call", body: "Happy to discuss this on a quick call. What day and time suit you this week?" },
  { shortcut: "thanks", title: "Thank you", body: "Thank you, {{first_name}}! We'll get back to you shortly." },
];

export default function QuickReplies({ replies }: { replies: Reply[] }) {
  const router = useRouter();
  const [form, setForm] = useState(EMPTY);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (task: () => Promise<{ ok: boolean; message: string }>, after?: () => void) =>
    start(async () => {
      const result = await task();
      setStatus(result);
      if (result.ok) after?.();
      router.refresh();
    });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div>
        {replies.length === 0 ? (
          <div className="rounded-card border border-dashed border-border p-6 text-sm text-text-primary/70">
            <p>No quick replies yet. Start with these:</p>
            <ul className="mt-3 space-y-2">
              {STARTERS.map((starter) => (
                <li key={starter.shortcut}>
                  <button type="button" onClick={() => run(() => saveQuickReply(starter))} className="text-left text-brand-700 hover:underline">
                    + /{starter.shortcut} · {starter.title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
            {replies.map((reply) => (
              <li key={reply.id} className="flex items-start gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className="font-mono text-xs text-brand-700">/{reply.shortcut}</span> <span className="font-medium text-ink-900">{reply.title}</span>
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-text-primary/70">{reply.body}</p>
                </div>
                <button type="button" aria-label={`Edit ${reply.title}`} onClick={() => setForm(reply)} className="rounded p-1.5 hover:bg-canvas-warm">
                  <Pencil aria-hidden className="h-4 w-4" />
                </button>
                <button type="button" aria-label={`Delete ${reply.title}`} onClick={() => confirm(`Delete /${reply.shortcut}?`) && run(() => deleteQuickReply(reply.id))} className="rounded p-1.5 hover:bg-canvas-warm hover:text-error">
                  <Trash2 aria-hidden className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          run(() => saveQuickReply(form), () => setForm(EMPTY));
        }}
        className="space-y-3 self-start rounded-card border border-border bg-surface p-4"
      >
        <h2 className="font-display text-base font-semibold text-ink-900">{form.id ? "Edit quick reply" : "New quick reply"}</h2>
        <input value={form.shortcut} onChange={(event) => setForm({ ...form, shortcut: event.target.value })} placeholder="shortcut, e.g. pricing" required className={FIELD} />
        <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Title" required className={FIELD} />
        <textarea value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} rows={5} placeholder="Message… {{first_name}} is replaced with their name" required className={FIELD} />
        <div className="flex gap-2">
          <button type="submit" disabled={pending} className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900 disabled:opacity-60">
            Save
          </button>
          {form.id && (
            <button type="button" onClick={() => setForm(EMPTY)} className="rounded-card border border-border px-4 py-2 text-sm">
              Cancel
            </button>
          )}
        </div>
        {status && <p className={`text-sm ${status.ok ? "text-success" : "text-error"}`}>{status.message}</p>}
      </form>
    </div>
  );
}
