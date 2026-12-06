"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { MAX_EXTRA_LINKS } from "@/lib/team-profile";

const FIELD =
  "w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";

/** "Other links" rows (label + https link) for a profile form; submitted as extra_label_N / extra_url_N. */
export default function ExtraLinksFields({ initial, idPrefix = "extra" }: { initial: { label: string; url: string }[]; idPrefix?: string }) {
  const [rows, setRows] = useState(initial.length ? initial : [{ label: "", url: "" }]);

  return (
    <fieldset className="sm:col-span-2">
      <legend className="block text-xs uppercase tracking-[0.18em] text-text-primary/60">Other links</legend>
      <p className="mt-1 text-xs text-text-primary/60">Anything else: blog, Medium, TryHackMe, Upwork, a case study… Give each a short name.</p>
      <div className="mt-2 space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
            <input
              aria-label={`Link ${index + 1} name`}
              id={`${idPrefix}-label-${index}`}
              name={`extra_label_${index}`}
              defaultValue={row.label}
              maxLength={40}
              placeholder="e.g. Blog"
              className={FIELD}
            />
            <input
              aria-label={`Link ${index + 1} address`}
              name={`extra_url_${index}`}
              type="url"
              defaultValue={row.url}
              placeholder="https://…"
              className={FIELD}
            />
            <button
              type="button"
              onClick={() => setRows((current) => current.filter((_, position) => position !== index))}
              aria-label={`Remove link ${index + 1}`}
              className="inline-flex h-10 w-10 items-center justify-center rounded-card border border-border text-text-primary/70 hover:bg-canvas-warm"
            >
              <X aria-hidden className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      {rows.length < MAX_EXTRA_LINKS && (
        <button
          type="button"
          onClick={() => setRows((current) => [...current, { label: "", url: "" }])}
          className="mt-2 inline-flex items-center gap-1 text-sm text-brand-700 underline underline-offset-4"
        >
          <Plus aria-hidden className="h-4 w-4" /> Add a link
        </button>
      )}
    </fieldset>
  );
}
