"use client";

import { useState, useTransition } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { saveGrowthSettings } from "@/app/admin/(dashboard)/growth/actions";
import type { GrowthConfig, IvrOption } from "@/lib/growth/config";

const FIELD = "w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none disabled:opacity-70 sm:text-sm";

export default function GrowthSettingsForm({ initial, canEdit }: { initial: GrowthConfig; canEdit: boolean }) {
  const [config, setConfig] = useState<GrowthConfig>(initial);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();

  const wa = (patch: Partial<GrowthConfig["whatsapp"]>) => setConfig({ ...config, whatsapp: { ...config.whatsapp, ...patch } });
  const ivr = (patch: Partial<GrowthConfig["ivr"]>) => setConfig({ ...config, ivr: { ...config.ivr, ...patch } });
  const social = (patch: Partial<GrowthConfig["social"]>) => setConfig({ ...config, social: { ...config.social, ...patch } });
  const option = (index: number, patch: Partial<IvrOption>) => ivr({ options: config.ivr.options.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)) });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => setResult(await saveGrowthSettings(config)));
      }}
      className="space-y-6"
    >
      <fieldset disabled={!canEdit} className="space-y-6">
        <section className="rounded-card border border-border bg-surface p-4">
          <h2 className="font-medium text-ink-900">WhatsApp assistant</h2>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={config.whatsapp.autoReply} onChange={(event) => wa({ autoReply: event.target.checked })} /> Let the AI answer new messages until a person replies
          </label>
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={config.whatsapp.createLeads} onChange={(event) => wa({ createLeads: event.target.checked })} /> Add every new number that writes in to the CRM as a lead
          </label>
          <label className="mt-3 block text-xs text-text-primary/70">
            Welcome message (first message to a new number)
            <textarea value={config.whatsapp.welcome} onChange={(event) => wa({ welcome: event.target.value })} rows={3} maxLength={1000} className={`${FIELD} mt-1`} />
          </label>
          <label className="mt-3 block text-xs text-text-primary/70">
            Hand-over message (when they ask for a person, a price, or the AI isn&apos;t sure)
            <textarea value={config.whatsapp.handoff} onChange={(event) => wa({ handoff: event.target.value })} rows={2} maxLength={1000} className={`${FIELD} mt-1`} />
          </label>
          <p className="mt-2 text-xs text-text-primary/60">The AI only uses the services and FAQs published on the website (Websites → Services, FAQs). Keep those up to date and it answers better. It never quotes prices.</p>
        </section>

        <section id="phone" className="rounded-card border border-border bg-surface p-4">
          <h2 className="font-medium text-ink-900">Phone menu (IVR)</h2>
          <label className="mt-3 block text-xs text-text-primary/70">
            Greeting
            <textarea value={config.ivr.greeting} onChange={(event) => ivr({ greeting: event.target.value })} rows={2} maxLength={500} className={`${FIELD} mt-1`} />
          </label>
          <div className="mt-3 space-y-2">
            {config.ivr.options.map((entry, index) => (
              <div key={index} className="grid gap-2 rounded-card border border-border p-2 sm:grid-cols-[60px_1fr_160px_1fr_auto]">
                <input value={entry.digit} onChange={(event) => option(index, { digit: event.target.value.replace(/\D/g, "").slice(0, 1) })} aria-label="Key" className={FIELD} />
                <input value={entry.label} onChange={(event) => option(index, { label: event.target.value })} placeholder="talk about a new website" aria-label="To… (callers hear: To …, press 1)" className={FIELD} />
                <select value={entry.action} onChange={(event) => option(index, { action: event.target.value as IvrOption["action"] })} aria-label="Then" className={FIELD}>
                  <option value="ai">AI receptionist</option>
                  <option value="forward">Ring a phone</option>
                  <option value="voicemail">Voicemail</option>
                  <option value="message">Play a message</option>
                </select>
                <input
                  value={entry.target}
                  onChange={(event) => option(index, { target: event.target.value })}
                  disabled={entry.action === "ai" || entry.action === "voicemail"}
                  placeholder={entry.action === "forward" ? "+91… (blank = default)" : entry.action === "message" ? "What to say" : ""}
                  aria-label="Number or message"
                  className={FIELD}
                />
                <button type="button" onClick={() => ivr({ options: config.ivr.options.filter((_, i) => i !== index) })} aria-label="Remove option" className="px-2 text-error">
                  <Trash2 aria-hidden className="h-4 w-4" />
                </button>
              </div>
            ))}
            {config.ivr.options.length < 9 && (
              <button type="button" onClick={() => ivr({ options: [...config.ivr.options, { digit: String(config.ivr.options.length + 1), label: "", action: "ai", target: "" }] })} className="inline-flex items-center gap-1 text-sm text-brand-700">
                <Plus aria-hidden className="h-4 w-4" /> Add option
              </button>
            )}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-text-primary/70">
              If nobody presses a key
              <select value={config.ivr.fallback} onChange={(event) => ivr({ fallback: event.target.value as GrowthConfig["ivr"]["fallback"] })} className={`${FIELD} mt-1`}>
                <option value="ai">AI receptionist</option>
                <option value="forward">Ring the default phone</option>
                <option value="voicemail">Voicemail</option>
              </select>
            </label>
            <label className="text-xs text-text-primary/70">
              Default phone to ring (team mobile)
              <input value={config.ivr.forwardTo} onChange={(event) => ivr({ forwardTo: event.target.value })} placeholder="+9198…" className={`${FIELD} mt-1`} />
            </label>
            <label className="text-xs text-text-primary/70">
              Voice
              <select value={config.ivr.voice} onChange={(event) => ivr({ voice: event.target.value })} className={`${FIELD} mt-1`}>
                <option value="Polly.Aditi">Aditi (Indian English, female)</option>
                <option value="Polly.Raveena">Raveena (Indian English, female)</option>
                <option value="Polly.Kajal-Neural">Kajal (Indian English, neural)</option>
                <option value="Polly.Joanna">Joanna (US English)</option>
                <option value="Polly.Amy">Amy (UK English)</option>
                <option value="alice">Alice (basic)</option>
              </select>
            </label>
            <label className="text-xs text-text-primary/70">
              Speech recognition language
              <select value={config.ivr.language} onChange={(event) => ivr({ language: event.target.value })} className={`${FIELD} mt-1`}>
                <option value="en-IN">English (India)</option>
                <option value="hi-IN">Hindi</option>
                <option value="en-US">English (US)</option>
                <option value="en-GB">English (UK)</option>
              </select>
            </label>
          </div>
        </section>

        <section className="rounded-card border border-border bg-surface p-4">
          <h2 className="font-medium text-ink-900">Social media writing</h2>
          <label className="mt-3 block text-xs text-text-primary/70">
            Brand voice
            <textarea value={config.social.brandVoice} onChange={(event) => social({ brandVoice: event.target.value })} rows={3} maxLength={1000} className={`${FIELD} mt-1`} />
          </label>
          <label className="mt-3 block text-xs text-text-primary/70">
            Hashtags to consider on every post
            <input value={config.social.hashtags} onChange={(event) => social({ hashtags: event.target.value })} maxLength={500} className={`${FIELD} mt-1`} />
          </label>
        </section>
      </fieldset>

      {canEdit ? (
        <div className="flex items-center gap-3">
          <button type="submit" disabled={pending} className="inline-flex items-center gap-2 rounded-card bg-brand-700 px-4 py-2 text-sm font-semibold text-text-inverse disabled:opacity-60">
            {pending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Save settings
          </button>
          {result && <span role="status" className={`text-sm ${result.ok ? "text-success" : "text-error"}`}>{result.message}</span>}
        </div>
      ) : (
        <p className="text-sm text-text-primary/60">Only admins can change these settings.</p>
      )}
    </form>
  );
}
