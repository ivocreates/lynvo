"use client";

import { useRef, useState, useTransition } from "react";
import LedgerForm from "./ledger-form";
import { discardBill, scanBill, type BillPrefill } from "@/app/admin/(dashboard)/accounts/bill-actions";

type Scanned = { key: string; name: string; fields: BillPrefill | null; warning: string | null };

/**
 * "Add from a bill": upload a PDF or photo, the AI fills the form, the person
 * checks it and saves. The bill is kept with the entry for the CA.
 */
export default function BillScanner({ redirectTo }: { redirectTo: string }) {
  const [scanned, setScanned] = useState<Scanned | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  function upload(file: File | undefined) {
    if (!file) return;
    setError(null);
    const data = new FormData();
    data.set("bill", file);
    start(async () => {
      const result = await scanBill(data).catch(() => ({ ok: false as const, error: "Upload failed. Check your connection and try again." }));
      if (!result.ok) {
        setError(result.error);
        if (input.current) input.current.value = "";
        return;
      }
      setScanned({ key: result.attachmentKey, name: result.attachmentName, fields: result.fields, warning: result.warning });
    });
  }

  function reset() {
    if (scanned) void discardBill(scanned.key);
    setScanned(null);
    setError(null);
    if (input.current) input.current.value = "";
  }

  if (scanned) {
    return (
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-canvas-warm/60 px-4 py-3 text-sm">
          <p>
            <span className="font-medium text-ink-900">{scanned.name}</span>
            <span className="ml-2 text-text-primary/70">
              {scanned.fields ? "Read by AI — check every field against the bill, then add it." : "Saved with the entry."}
            </span>
          </p>
          <button type="button" onClick={reset} className="text-sm text-text-primary/70 underline hover:text-ink-900">
            Use a different file
          </button>
        </div>
        {scanned.warning && <p className="mb-4 rounded-card border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-ink-900">{scanned.warning}</p>}
        <LedgerForm key={scanned.key} prefill={scanned.fields} attachment={{ key: scanned.key, name: scanned.name }} redirectTo={redirectTo} />
      </div>
    );
  }

  return (
    <div>
      <label
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed px-6 py-8 text-center text-sm transition-colors ${
          pending ? "border-brand-700 bg-brand-700/5" : "border-border hover:border-brand-700 hover:bg-canvas-warm/60"
        }`}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (!pending) upload(event.dataTransfer.files?.[0]);
        }}
      >
        <span className="font-medium text-ink-900">{pending ? "Reading the bill…" : "Drop a bill here, or click to choose"}</span>
        <span className="text-text-primary/60">
          {pending ? "This takes a few seconds." : "PDF invoice or receipt (best), or a clear photo · up to 5 MB"}
        </span>
        <input
          ref={input}
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={pending}
          onChange={(event) => upload(event.target.files?.[0])}
        />
      </label>
      {error && <p className="mt-3 text-sm text-error">{error}</p>}
    </div>
  );
}
