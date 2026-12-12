"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { SEARCH_HELP } from "@/lib/mail-search";
import { isTyping } from "./events";

const SHORTCUTS: [string, string][] = [
  ["c", "Compose"],
  ["/", "Search mail"],
  ["j / k", "Next / previous conversation"],
  ["o or Enter", "Open"],
  ["u", "Back to the list"],
  ["x", "Select"],
  ["e", "Archive (or move to inbox)"],
  ["#", "Delete"],
  ["!", "Report spam"],
  ["s", "Star / unstar"],
  ["Shift + I", "Mark as read"],
  ["Shift + U", "Mark as unread"],
  ["r", "Reply"],
  ["a", "Reply all"],
  ["f", "Forward"],
  ["Ctrl + Enter", "Send"],
  ["Ctrl + K", "Search the whole OS"],
];

/** "?" opens the keyboard shortcut list. */
export default function ShortcutHelp() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      if (event.key === "?" && !isTyping(event)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink-900/50 p-4" onClick={() => setOpen(false)}>
      <section role="dialog" aria-label="Keyboard shortcuts" className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-card bg-surface p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-ink-900">Keyboard shortcuts</h2>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-full p-1.5 hover:bg-canvas-warm">
            <X aria-hidden className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-4 grid gap-6 sm:grid-cols-2">
          <dl className="space-y-1.5 text-sm">
            {SHORTCUTS.map(([key, label]) => (
              <div key={key} className="flex items-center justify-between gap-4">
                <dt className="text-text-primary/80">{label}</dt>
                <dd>
                  <kbd className="rounded border border-border bg-canvas-warm px-1.5 py-0.5 font-mono text-xs">{key}</kbd>
                </dd>
              </div>
            ))}
          </dl>
          <div>
            <h3 className="text-sm font-semibold text-ink-900">Search operators</h3>
            <dl className="mt-2 space-y-1.5 text-sm">
              {SEARCH_HELP.map(([example, label]) => (
                <div key={example}>
                  <dt>
                    <code className="rounded bg-canvas-warm px-1.5 py-0.5 text-xs">{example}</code>
                  </dt>
                  <dd className="mt-0.5 text-xs text-text-primary/60">{label}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>
    </div>
  );
}
