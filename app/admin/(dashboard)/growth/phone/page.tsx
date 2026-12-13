import Link from "next/link";
import { requireAnyPermission } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { getAppUrl } from "@/lib/env";
import { getGrowthConfig, isConnected } from "@/lib/growth/config";
import { GrowthHeader } from "@/components/growth/growth-nav";
import CopyButton from "@/components/admin/copy-button";

export const metadata = { title: "Phone & IVR" };

type Session = { id: string; from_number: string | null; transcript: { role: string; text: string }[]; menu_choice: string | null; voicemail_url: string | null; summary: string | null; lead_id: string | null; created_at: string };

const ACTIONS: Record<string, string> = { ai: "AI receptionist", forward: "Ring the team", voicemail: "Voicemail", message: "Play a message" };

export default async function PhonePage() {
  await requireAnyPermission(["phone", "crm"]);
  const config = await getGrowthConfig();
  const ready = await isConnected("voice");
  const { data } = await createClient().from("voice_sessions").select("*").order("created_at", { ascending: false }).limit(40);
  const sessions = (data ?? []) as Session[];
  const base = `${getAppUrl()}/api/voice`;

  return (
    <div className="mx-auto max-w-5xl">
      <GrowthHeader
        active="phone"
        title="Phone menu & AI receptionist"
        description="Callers hear a menu (“press 1 for a new project…”). The AI receptionist answers questions from our services and FAQs and takes their details; voicemails are transcribed. Every call becomes a lead with a summary and a follow-up for today."
      />

      <section className="rounded-card border border-border bg-surface p-4 text-sm">
        <h2 className="font-medium text-ink-900">Your menu</h2>
        <p className="mt-1 text-text-primary/80">“{config.ivr.greeting}”</p>
        <ul className="mt-2 space-y-1">
          {config.ivr.options.map((option) => (
            <li key={option.digit} className="text-text-primary/80">
              <strong>Press {option.digit}</strong> to {option.label} → {ACTIONS[option.action]}
              {option.action === "forward" && ` (${option.target || config.ivr.forwardTo || "no number set"})`}
            </li>
          ))}
          <li className="text-text-primary/60">No key pressed → {ACTIONS[config.ivr.fallback]}</li>
        </ul>
        <Link href="/admin/growth/settings#phone" className="mt-3 inline-block text-brand-700 underline">
          Change the menu
        </Link>
      </section>

      <section className="mt-4 rounded-card border border-border bg-surface p-4 text-sm">
        <h2 className="font-medium text-ink-900">Connect a phone number</h2>
        {!ready && <p className="mt-1 text-warning">Set the TELEPHONY_WEBHOOK_SECRET secret first (any random text of 16+ characters).</p>}
        <ol className="mt-2 list-decimal space-y-2 pl-5 text-text-primary/80">
          <li>
            Get a number from a provider that supports TwiML webhooks: <strong>Twilio</strong> (trial credit to start), <strong>Telnyx</strong> (TeXML) or <strong>SignalWire</strong>. Indian numbers need KYC documents with the provider.
          </li>
          <li>
            On the number, set <em>A call comes in</em> → Webhook (HTTP POST):
            <span className="mt-1 flex flex-wrap items-center gap-2">
              <code className="break-all rounded bg-canvas-warm px-1 text-xs">{`${base}/incoming?key=YOUR_SECRET`}</code>
              <CopyButton value={`${base}/incoming?key=YOUR_SECRET`} label="Copy" />
            </span>
          </li>
          <li>
            Set <em>Call status changes</em> → (HTTP POST):
            <span className="mt-1 flex flex-wrap items-center gap-2">
              <code className="break-all rounded bg-canvas-warm px-1 text-xs">{`${base}/status?key=YOUR_SECRET`}</code>
              <CopyButton value={`${base}/status?key=YOUR_SECRET`} label="Copy" />
            </span>
          </li>
          <li>Replace YOUR_SECRET with the TELEPHONY_WEBHOOK_SECRET value. Call the number to test.</li>
        </ol>
        <p className="mt-3 text-xs text-text-primary/60">
          Using Exotel or MyOperator instead? Build the menu in their dashboard (their IVR builder is included) and keep sending call events to the{" "}
          <Link href="/admin/crm/calls" className="text-brand-700 underline">
            Phone log
          </Link>{" "}
          webhook. Click-to-call from a lead (rings you, then the customer) needs the Twilio secrets.
        </p>
        <p className="mt-2 text-xs text-text-primary/60">
          Not built on purpose: AI robocalls to cold leads. India&apos;s TRAI rules and the US TCPA restrict automated and AI-voice calls to people who haven&apos;t agreed to them. The AI only answers people who call us.
        </p>
      </section>

      <h2 className="mt-8 font-display text-lg font-semibold text-ink-900">Recent calls</h2>
      <ul className="mt-3 space-y-3">
        {sessions.length === 0 && <li className="text-sm text-text-primary/60">No calls through the menu yet.</li>}
        {sessions.map((session) => (
          <li key={session.id} className="rounded-card border border-border bg-surface p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-ink-900">{session.from_number ?? "Unknown number"}</span>
              <span className="text-xs text-text-primary/60">{new Date(session.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
              {session.menu_choice && <span className="rounded bg-canvas-warm px-1.5 text-xs">pressed {session.menu_choice}</span>}
              {session.lead_id && (
                <Link href={`/admin/crm/leads/${session.lead_id}`} className="ml-auto text-xs text-brand-700 underline">
                  Open lead
                </Link>
              )}
            </div>
            {session.summary && <p className="mt-1 text-text-primary/80">{session.summary}</p>}
            {session.voicemail_url && (
              <a href={session.voicemail_url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-xs text-brand-700 underline">
                Voicemail recording
              </a>
            )}
            {session.transcript.length > 0 && (
              <details className="mt-1">
                <summary className="cursor-pointer text-xs text-text-primary/60">Transcript ({session.transcript.length} turns)</summary>
                <ol className="mt-1 space-y-1 text-xs">
                  {session.transcript.map((turn, index) => (
                    <li key={index}>
                      <strong>{turn.role === "caller" ? "Caller" : "Assistant"}:</strong> {turn.text}
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
