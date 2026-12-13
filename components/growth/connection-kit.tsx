"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, Circle, Copy, ExternalLink, Eye, Loader2, XCircle } from "lucide-react";
import { saveConnection, type Outcome } from "@/app/admin/(dashboard)/growth/connections/actions";

export type FieldStatus = { source: "app" | "worker" | "none"; hint: string | null };
export type FieldSpec = { name: string; label: string; placeholder?: string; help?: ReactNode; secret?: boolean };

export function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-700 underline underline-offset-2 hover:text-ink-900">
      {children}
      <ExternalLink aria-hidden className="h-3 w-3" />
    </a>
  );
}

export function CopyField({ label, value, reveal }: { label: string; value?: string; reveal?: () => Promise<Outcome> }) {
  const [shown, setShown] = useState(value ?? "");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="mt-2">
      <p className="text-xs font-medium uppercase tracking-[0.14em] text-text-primary/60">{label}</p>
      <div className="mt-1 flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-card border border-border bg-canvas-warm px-3 py-2 text-xs">{shown || "••••••••••••"}</code>
        {!shown && reveal ? (
          <button
            type="button"
            onClick={() =>
              start(async () => {
                const result = await reveal();
                if (result.ok) setShown(result.data);
                else setError(result.error);
              })
            }
            className="inline-flex items-center gap-1 rounded-card border border-border px-3 py-2 text-xs hover:bg-canvas-warm"
          >
            {pending ? <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" /> : <Eye aria-hidden className="h-3.5 w-3.5" />} Show
          </button>
        ) : (
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(shown);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="inline-flex items-center gap-1 rounded-card border border-border px-3 py-2 text-xs hover:bg-canvas-warm"
          >
            {copied ? <Check aria-hidden className="h-3.5 w-3.5 text-success" /> : <Copy aria-hidden className="h-3.5 w-3.5" />} {copied ? "Copied" : "Copy"}
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-error">{error}</p>}
    </div>
  );
}

export function Result({ outcome }: { outcome: Outcome<unknown> | null }) {
  if (!outcome) return null;
  return outcome.ok ? (
    <p className="mt-2 flex items-start gap-2 rounded-card bg-success/10 px-3 py-2 text-sm text-success">
      <CheckCircle2 aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /> {typeof outcome.data === "string" ? outcome.data : "Done."}
    </p>
  ) : (
    <p className="mt-2 flex items-start gap-2 rounded-card bg-error/10 px-3 py-2 text-sm text-error">
      <XCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /> {outcome.error}
    </p>
  );
}

/** A button that runs a server action and shows its outcome underneath. */
export function ActionButton({ label, run, variant = "ghost", onDone }: { label: string; run: () => Promise<Outcome<unknown>>; variant?: "primary" | "ghost"; onDone?: (outcome: Outcome<unknown>) => void }) {
  const [outcome, setOutcome] = useState<Outcome<unknown> | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await run();
            setOutcome(result);
            onDone?.(result);
            router.refresh();
          })
        }
        className={`inline-flex items-center gap-2 rounded-card px-4 py-2 text-sm font-medium disabled:opacity-60 ${
          variant === "primary" ? "bg-brand-700 text-text-inverse hover:bg-ink-900" : "border border-border bg-surface text-ink-900 hover:bg-canvas-warm"
        }`}
      >
        {pending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} {label}
      </button>
      <Result outcome={outcome} />
    </div>
  );
}

/** The form for a connection's keys. Saved secrets are never sent back to the browser; only a hint. */
export function SecretForm({ fields, status, submitLabel = "Save" }: { fields: FieldSpec[]; status: Record<string, FieldStatus>; submitLabel?: string }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const result = await saveConnection(values);
          setOutcome(result);
          if (result.ok) setValues({});
          router.refresh();
        });
      }}
      className="mt-3 space-y-3"
    >
      {fields.map((field) => {
        const current = status[field.name];
        return (
          <label key={field.name} className="block">
            <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink-900">
              {field.label}
              {current?.source === "app" && <span className="rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-normal text-success">saved · {current.hint}</span>}
              {current?.source === "worker" && <span className="rounded-full bg-brand-700/10 px-2 py-0.5 text-[11px] font-normal text-brand-700">Cloudflare secret · {current.hint}</span>}
              {current?.source === "none" && <span className="rounded-full bg-warning/10 px-2 py-0.5 text-[11px] font-normal text-warning">not set</span>}
            </span>
            <input
              type={field.secret ? "password" : "text"}
              autoComplete="off"
              spellCheck={false}
              value={values[field.name] ?? ""}
              onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}
              placeholder={current && current.source !== "none" ? "Leave empty to keep the saved value" : field.placeholder}
              className="mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 font-mono text-sm focus:border-brand-700 focus:outline-none"
            />
            {field.help && <span className="mt-1 block text-xs text-text-primary/60">{field.help}</span>}
          </label>
        );
      })}
      <button type="submit" disabled={pending} className="inline-flex items-center gap-2 rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900 disabled:opacity-60">
        {pending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} {submitLabel}
      </button>
      <Result outcome={outcome} />
    </form>
  );
}

/** A numbered step with a done marker. */
export function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children: ReactNode }) {
  return (
    <li className="relative border-l-2 border-border pb-6 pl-6 last:border-transparent last:pb-0">
      <span className={`absolute -left-[13px] top-0 flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${done ? "bg-success text-text-inverse" : "bg-ink-900 text-text-inverse"}`}>
        {done ? <Check aria-hidden className="h-3.5 w-3.5" /> : n}
      </span>
      <h3 className="font-medium text-ink-900">{title}</h3>
      <div className="mt-1 space-y-2 text-sm leading-6 text-text-primary/80">{children}</div>
    </li>
  );
}

export function StatusPill({ connected }: { connected: boolean }) {
  return connected ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2.5 py-1 text-xs font-medium text-success">
      <CheckCircle2 aria-hidden className="h-3.5 w-3.5" /> Connected
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-2.5 py-1 text-xs font-medium text-warning">
      <Circle aria-hidden className="h-3.5 w-3.5" /> Not connected
    </span>
  );
}
