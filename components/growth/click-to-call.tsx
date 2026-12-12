"use client";

import { useState, useTransition } from "react";
import { Loader2, PhoneOutgoing } from "lucide-react";
import { callLead } from "@/app/admin/(dashboard)/growth/actions";

/** Rings the team member's phone, then connects the lead from the business number (Twilio). */
export default function ClickToCall({ leadId }: { leadId: string }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        disabled={pending}
        onClick={() => start(async () => {
          const result = await callLead(leadId);
          setMessage({ ok: result.ok, text: result.message });
        })}
        className="inline-flex items-center gap-2 rounded-card border border-brand-700 px-4 py-2 text-sm font-medium text-brand-700 hover:bg-brand-700/10 disabled:opacity-60"
      >
        {pending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <PhoneOutgoing aria-hidden className="h-4 w-4" />} Call from business number
      </button>
      {message && <span role="status" className={`mt-1 max-w-xs text-xs ${message.ok ? "text-success" : "text-error"}`}>{message.text}</span>}
    </span>
  );
}
