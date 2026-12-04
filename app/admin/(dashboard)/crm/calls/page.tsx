import Link from "next/link";
import { createClient } from "@/lib/db/server";
import { requirePermission } from "@/lib/auth";
import { getAppUrl } from "@/lib/env";
import CrmNav from "@/components/admin/crm-nav";
import CopyButton from "@/components/admin/copy-button";

export const metadata = { title: "Phone log" };

type Call = {
  id: string;
  provider: string;
  direction: string;
  from_number: string | null;
  to_number: string | null;
  status: string | null;
  started_at: string | null;
  duration_seconds: number | null;
  recording_url: string | null;
  agent_id: string | null;
  lead_id: string | null;
};

const PROVIDERS = [
  {
    name: "Keep using your SIM (free)",
    detail:
      "Tap Call on a lead in Call mode; your phone dials from the SIM. Come back and tap the outcome — follow-ups are set automatically. Fastest to start; no recordings or automatic duration.",
  },
  {
    name: "Exotel (recommended upgrade)",
    detail:
      "Pay-as-you-go Indian cloud telephony with click-to-call that rings your phone first, call recording and a 'call completed' webhook. Use provider name “exotel” in the webhook URL.",
  },
  {
    name: "MyOperator / Knowlarity",
    detail: "Packaged plans with an app for agents, IVR and call reports; both can send call webhooks. Use “myoperator” or “knowlarity”.",
  },
  {
    name: "Superfone",
    detail:
      "Works as a business number + app. Ask Superfone support whether your plan can post call events to a webhook; if yes, use “superfone”. If not, keep logging outcomes in Call mode.",
  },
];

export default async function PhoneLogPage() {
  await requirePermission("crm");
  const db = createClient();
  const [{ data }, { data: people }] = await Promise.all([
    db.from("telephony_calls").select("*").order("started_at", { ascending: false }).limit(200),
    db.from("profiles").select("id, display_name, email").neq("role", "client"),
  ]);
  const calls = (data ?? []) as Call[];
  const nameOf = new Map(((people ?? []) as { id: string; display_name: string | null; email: string }[]).map((person) => [person.id, person.display_name ?? person.email]));
  const configured = Boolean(process.env.TELEPHONY_WEBHOOK_SECRET && process.env.TELEPHONY_WEBHOOK_SECRET.length >= 16);
  const webhook = `${getAppUrl()}/api/telephony/exotel?key=YOUR_SECRET`;
  const today = new Date().toISOString().slice(0, 10);
  const todays = calls.filter((call) => (call.started_at ?? "").startsWith(today));
  const talk = todays.reduce((sum, call) => sum + Number(call.duration_seconds ?? 0), 0);

  return (
    <div>
      <p className="section-stamp">SALES</p>
      <h1 className="mt-1 font-display text-2xl font-semibold text-ink-900">Phone log</h1>
      <p className="mt-1 max-w-2xl text-sm text-text-primary/70">Calls reported by your phone system, matched to leads by number. Matched calls also appear on the lead&apos;s timeline.</p>
      <div className="mt-4">
        <CrmNav active="calls" fab={false} />
      </div>

      <div className="mb-6 grid grid-cols-3 gap-3">
        {[
          ["Calls today", String(todays.length)],
          ["Talk time today", `${Math.floor(talk / 60)}m`],
          ["Unmatched (last 200)", String(calls.filter((call) => !call.lead_id).length)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-card border border-border bg-surface p-3 sm:p-4">
            <p className="text-[11px] uppercase tracking-[0.16em] text-text-primary/60">{label}</p>
            <p className="mt-1 font-display text-lg font-semibold text-ink-900 sm:text-2xl">{value}</p>
          </div>
        ))}
      </div>

      {calls.length === 0 ? (
        <p className="rounded-card border border-dashed border-border p-8 text-center text-sm text-text-primary/70">No calls reported yet. Connect a phone system below.</p>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-surface">
          {calls.map((call) => {
            const customer = call.direction === "inbound" ? call.from_number : call.to_number;
            const minutes = Math.floor(Number(call.duration_seconds ?? 0) / 60);
            return (
              <li key={call.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <span className={`w-6 text-center ${call.direction === "inbound" ? "text-brand-700" : "text-success"}`} aria-label={call.direction}>
                  {call.direction === "inbound" ? "↙" : "↗"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-ink-900">
                    {call.lead_id ? (
                      <Link href={`/admin/crm/leads/${call.lead_id}`} className="underline-offset-4 hover:underline">
                        {customer ?? "Unknown"} · open lead
                      </Link>
                    ) : (
                      <>
                        {customer ?? "Unknown"}{" "}
                        <Link href={`/admin/crm/leads?q=${encodeURIComponent(customer ?? "")}#add`} className="text-xs text-brand-700 underline">
                          add as lead
                        </Link>
                      </>
                    )}
                  </p>
                  <p className="text-xs text-text-primary/60">
                    {call.started_at ? new Date(call.started_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : ""} · {call.provider}
                    {call.agent_id ? ` · ${nameOf.get(call.agent_id) ?? ""}` : ""} · {call.status ?? "—"}
                  </p>
                </div>
                <span className="font-mono text-xs text-text-primary/70">{call.duration_seconds ? `${minutes}m ${Number(call.duration_seconds) % 60}s` : "—"}</span>
                {call.recording_url && (
                  <a href={call.recording_url} target="_blank" rel="noreferrer" className="text-xs text-brand-700 underline">
                    Recording
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <section className="mt-8 rounded-card border border-border bg-surface p-4 text-sm sm:p-5">
        <h2 className="font-display text-lg font-semibold text-ink-900">Connect a phone system</h2>
        <ul className="mt-3 space-y-3">
          {PROVIDERS.map((provider) => (
            <li key={provider.name}>
              <p className="font-medium text-ink-900">{provider.name}</p>
              <p className="text-text-primary/75">{provider.detail}</p>
            </li>
          ))}
        </ul>
        <div className="mt-5 rounded-card bg-canvas-warm p-3">
          <p className="text-xs font-medium text-ink-900">Webhook URL for the provider&apos;s &ldquo;call completed&rdquo; event</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate text-xs">{webhook}</code>
            <CopyButton value={webhook} label="Copy" />
          </div>
          <p className="mt-2 text-xs text-text-primary/60">
            {configured
              ? "Secret is set. Replace YOUR_SECRET with the TELEPHONY_WEBHOOK_SECRET value, and the provider name with yours."
              : "Not connected yet: an admin needs to set the TELEPHONY_WEBHOOK_SECRET secret in Cloudflare (at least 16 random characters), then paste this URL into the provider with that secret."}{" "}
            Put each team member&apos;s calling number on their profile so calls are credited to them.
          </p>
        </div>
      </section>
    </div>
  );
}
