"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CircleAlert, Loader2, XCircle } from "lucide-react";
import { findPages, sendTestTemplate, subscribeWhatsAppApp, testWhatsApp, usePage, type Outcome, type WhatsAppReport } from "@/app/admin/(dashboard)/growth/connections/actions";
import { Result } from "./connection-kit";

function Row({ ok, warn, label, children }: { ok: boolean; warn?: boolean; label: string; children?: React.ReactNode }) {
  const Icon = ok ? CheckCircle2 : warn ? CircleAlert : XCircle;
  return (
    <li className="flex items-start gap-2 py-2">
      <Icon aria-hidden className={`mt-0.5 h-4 w-4 shrink-0 ${ok ? "text-success" : warn ? "text-warning" : "text-error"}`} />
      <div className="min-w-0 text-sm">
        <p className="font-medium text-ink-900">{label}</p>
        {children && <div className="text-text-primary/70">{children}</div>}
      </div>
    </li>
  );
}

/** "Check my setup": every WhatsApp check in one place, with the fix next to each problem. */
export function WhatsAppChecker({ webhookConfirmed }: { webhookConfirmed: boolean }) {
  const [report, setReport] = useState<WhatsAppReport | null>(null);
  const [subscribe, setSubscribe] = useState<Outcome | null>(null);
  const [testTo, setTestTo] = useState("");
  const [test, setTest] = useState<Outcome | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const run = () =>
    start(async () => {
      setReport(await testWhatsApp());
      router.refresh();
    });

  return (
    <div className="rounded-card border border-border bg-canvas-warm/60 p-4">
      <button type="button" onClick={run} disabled={pending} className="inline-flex items-center gap-2 rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900 disabled:opacity-60">
        {pending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Check my WhatsApp setup
      </button>

      {report && (
        <ul className="mt-3 divide-y divide-border">
          <Row ok={report.phone.ok} label={report.phone.ok ? `Number ${report.phone.data.displayPhone} · ${report.phone.data.verifiedName}` : "Token and phone number ID"}>
            {report.phone.ok ? (
              <>
                Quality {report.phone.data.quality.toLowerCase()} · display name {report.phone.data.nameStatus.toLowerCase().replace(/_/g, " ")} · {report.phone.data.platform === "CLOUD_API" ? "on the Cloud API" : report.phone.data.platform}
                {report.phone.data.nameStatus !== "APPROVED" && report.phone.data.nameStatus !== "AVAILABLE_WITHOUT_REVIEW" && (
                  <span className="block text-warning">Your display name isn&apos;t approved yet; messages show the number until Meta approves it (usually 1–2 days).</span>
                )}
              </>
            ) : (
              report.phone.error
            )}
          </Row>
          {report.subscribed === null ? (
            <Row ok={false} warn label="WhatsApp Business Account ID">Paste it in step 5 to check the subscription and templates.</Row>
          ) : (
            <Row ok={report.subscribed.ok && report.subscribed.data.length > 0} label="App subscribed to your WhatsApp account">
              {report.subscribed.ok ? (report.subscribed.data.length ? `Subscribed: ${report.subscribed.data.join(", ")}` : "Not subscribed: messages won't reach the webhook. Click the button below.") : report.subscribed.error}
            </Row>
          )}
          <Row ok={webhookConfirmed} warn label="Webhook verified by Meta">
            {webhookConfirmed ? "Meta has called the webhook successfully." : "Not seen yet. Finish step 6, then press Verify and save in Meta."}
          </Row>
          {report.templates && (
            <Row ok={report.templates.ok && report.templates.data.some((template) => template.status === "APPROVED")} warn label="Message templates">
              {report.templates.ok
                ? report.templates.data.length
                  ? report.templates.data.map((template) => `${template.name} (${template.language}, ${template.status.toLowerCase()})`).join(" · ")
                  : "None yet. Create one in WhatsApp Manager to message people outside the 24-hour window."
                : report.templates.error}
            </Row>
          )}
          {report.missing.length > 0 && (
            <Row ok={false} warn label="Still missing">
              {report.missing.join(", ")}
            </Row>
          )}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap items-start gap-3 border-t border-border pt-4">
        <div>
          <button
            type="button"
            onClick={() => start(async () => setSubscribe(await subscribeWhatsAppApp()))}
            className="rounded-card border border-border bg-surface px-4 py-2 text-sm font-medium hover:bg-canvas-warm"
          >
            Subscribe app to my WhatsApp account
          </button>
          <Result outcome={subscribe} />
        </div>
        <form
          className="flex flex-wrap items-start gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            start(async () => setTest(await sendTestTemplate(testTo)));
          }}
        >
          <input value={testTo} onChange={(event) => setTestTo(event.target.value)} placeholder="Your WhatsApp number, e.g. 9198…" className="w-56 rounded-card border border-border bg-surface px-3 py-2 text-sm" />
          <button type="submit" className="rounded-card border border-border bg-surface px-4 py-2 text-sm font-medium hover:bg-canvas-warm">
            Send test (hello_world)
          </button>
          <div className="w-full">
            <Result outcome={test} />
          </div>
        </form>
      </div>
    </div>
  );
}

/** Paste a token once; pick the Page; its Page token and Instagram account are saved automatically. */
export function PagePicker() {
  const [token, setToken] = useState("");
  const [pages, setPages] = useState<{ id: string; name: string; instagramId: string | null; instagramUsername: string | null }[]>([]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input
          type="password"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          placeholder="System User token (leave empty to use the WhatsApp token)"
          className="min-w-0 flex-1 rounded-card border border-border bg-canvas-warm px-3 py-2 font-mono text-sm"
        />
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError("");
              const result = await findPages(token);
              if (result.ok) setPages(result.data);
              else setError(result.error);
            })
          }
          className="inline-flex items-center gap-2 rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900 disabled:opacity-60"
        >
          {pending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Find my Pages
        </button>
      </div>
      {error && <p className="text-sm text-error">{error}</p>}
      {pages.length > 0 && (
        <ul className="divide-y divide-border rounded-card border border-border bg-surface">
          {pages.map((page) => (
            <li key={page.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm">
              <span>
                <span className="font-medium text-ink-900">{page.name}</span>
                <span className="block text-xs text-text-primary/60">{page.instagramId ? `Instagram @${page.instagramUsername ?? page.instagramId}` : "No Instagram linked"}</span>
              </span>
              <button
                type="button"
                onClick={() =>
                  start(async () => {
                    setOutcome(await usePage(token, page.id));
                    router.refresh();
                  })
                }
                className="rounded-card border border-border px-3 py-1.5 text-xs font-medium hover:bg-canvas-warm"
              >
                Use this Page
              </button>
            </li>
          ))}
        </ul>
      )}
      <Result outcome={outcome} />
    </div>
  );
}
