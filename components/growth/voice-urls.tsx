"use client";

import { useState, useTransition } from "react";
import { Eye, Loader2 } from "lucide-react";
import { revealVoiceKey } from "@/app/admin/(dashboard)/growth/connections/actions";
import { CopyField } from "./connection-kit";

export default function VoiceUrls({ app }: { app: string }) {
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  if (!key) {
    return (
      <div>
        <button
          type="button"
          onClick={() =>
            start(async () => {
              const result = await revealVoiceKey();
              if (result.ok) setKey(result.data);
              else setError(result.error);
            })
          }
          className="inline-flex items-center gap-2 rounded-card border border-border px-3 py-2 text-sm hover:bg-canvas-warm"
        >
          {pending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Eye aria-hidden className="h-4 w-4" />} Show the webhook URLs
        </button>
        {error && <p className="mt-1 text-xs text-error">{error}</p>}
      </div>
    );
  }
  return (
    <>
      <CopyField label="A call comes in (POST)" value={`${app}/api/voice/incoming?key=${key}`} />
      <CopyField label="Call status changes (POST)" value={`${app}/api/voice/status?key=${key}`} />
    </>
  );
}
