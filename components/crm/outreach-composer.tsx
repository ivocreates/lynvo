"use client";

import { useEffect, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { Loader2, Sparkles, Send } from "lucide-react";
import { draftLeadMessage, type DraftState } from "@/app/admin/(dashboard)/crm/ai-actions";
import { sendLeadEmail } from "@/app/admin/(dashboard)/crm/deal-actions";

const FIELD = "w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";

function DraftButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="inline-flex items-center gap-2 rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900 disabled:opacity-60">
      {pending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Sparkles aria-hidden className="h-4 w-4" />}
      {pending ? "Writing…" : "Write with AI"}
    </button>
  );
}

function SendButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="inline-flex items-center gap-2 rounded-card bg-success px-4 py-2 text-sm font-medium text-text-inverse disabled:opacity-60">
      {pending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Send aria-hidden className="h-4 w-4" />}
      Send email
    </button>
  );
}

export default function OutreachComposer({
  leadId,
  email,
  whatsappBase,
  mailboxes = [],
}: {
  leadId: string;
  email: string | null;
  whatsappBase: string | null;
  /** LYNVO mailboxes this person can send from; the first is the default. */
  mailboxes?: { id: string; address: string }[];
}) {
  const [state, action] = useFormState<DraftState, FormData>(draftLeadMessage, { ok: false, message: "", draft: null, channel: "email" });
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  useEffect(() => {
    if (state.draft) {
      setSubject(state.draft.subject);
      setBody(state.draft.body);
    }
  }, [state]);

  const whatsapp = whatsappBase && body ? `${whatsappBase}?text=${encodeURIComponent(body)}` : null;

  return (
    <div>
      <form action={action} className="grid gap-2 sm:grid-cols-[9rem_1fr_auto] sm:items-end">
        <input type="hidden" name="lead_id" value={leadId} />
        <label className="text-xs text-text-primary/70">
          Channel
          <select name="channel" defaultValue="email" className={`${FIELD} mt-1`}>
            <option value="email">Cold email</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="call_script">Call script</option>
          </select>
        </label>
        <label className="text-xs text-text-primary/70">
          Goal (optional)
          <input name="goal" maxLength={500} className={`${FIELD} mt-1`} placeholder="e.g. book a meeting with Ivo this week" />
        </label>
        <DraftButton />
      </form>
      {state.message && <p className={`mt-2 text-xs ${state.ok ? "text-success" : "text-error"}`}>{state.message}</p>}

      {state.draft && (
        <div className="mt-4 space-y-3">
          {state.draft.talking_points.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-5 text-xs text-text-primary/75">
              {state.draft.talking_points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          )}
          {state.channel === "email" ? (
            <form action={sendLeadEmail} className="space-y-2">
              <input type="hidden" name="lead_id" value={leadId} />
              <input name="subject" value={subject} onChange={(event) => setSubject(event.target.value)} className={FIELD} aria-label="Subject" maxLength={200} />
              <textarea name="body" value={body} onChange={(event) => setBody(event.target.value)} rows={9} className={FIELD} aria-label="Email" maxLength={8000} />
              {email ? (
                <div className="flex flex-wrap items-center gap-3">
                  {mailboxes.length > 0 && (
                    <select name="mailbox_id" defaultValue={mailboxes[0].id} aria-label="Send from" className={`${FIELD} w-auto`}>
                      {mailboxes.map((box) => (
                        <option key={box.id} value={box.id}>
                          From {box.address}
                        </option>
                      ))}
                    </select>
                  )}
                  <SendButton />
                  <span className="text-xs text-text-primary/60">
                    To {email} · {mailboxes.length > 0 ? "replies arrive in Mail" : "replies come to your email"} · logged on the timeline
                  </span>
                </div>
              ) : (
                <p className="text-xs text-warning">Add the lead&apos;s email (Edit lead details) to send from here.</p>
              )}
            </form>
          ) : (
            <div className="space-y-2">
              <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={state.channel === "call_script" ? 14 : 6} className={FIELD} aria-label="Message" />
              <div className="flex flex-wrap gap-2">
                {state.channel === "whatsapp" && whatsapp && (
                  <a href={whatsapp} target="_blank" rel="noreferrer" className="rounded-card bg-success px-4 py-2 text-sm font-medium text-text-inverse">
                    Open in WhatsApp
                  </a>
                )}
                <button type="button" onClick={() => navigator.clipboard?.writeText(body)} className="rounded-card border border-border px-4 py-2 text-sm hover:bg-canvas-warm">
                  Copy
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
