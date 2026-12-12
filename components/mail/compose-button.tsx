"use client";

import { PenSquare } from "lucide-react";
import { openCompose } from "./events";

export default function ComposeButton({ mailboxId, floating = false }: { mailboxId?: string; floating?: boolean }) {
  if (floating) {
    return (
      <button
        type="button"
        onClick={() => openCompose({ mailboxId })}
        aria-label="Compose"
        className="fixed bottom-20 right-4 z-30 inline-flex items-center gap-2 rounded-2xl bg-brand-700 px-4 py-3.5 text-sm font-medium text-text-inverse shadow-lg hover:bg-ink-900 lg:hidden"
      >
        <PenSquare aria-hidden className="h-5 w-5" /> Compose
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => openCompose({ mailboxId })}
      className="inline-flex items-center gap-3 rounded-2xl bg-brand-700 px-5 py-3.5 text-sm font-medium text-text-inverse shadow-sm hover:bg-ink-900"
      title="Compose (c)"
    >
      <PenSquare aria-hidden className="h-5 w-5" /> Compose
    </button>
  );
}
