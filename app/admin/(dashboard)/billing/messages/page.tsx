import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { CLIENT_MESSAGES_KEY, MESSAGE_KINDS, PLACEHOLDERS, readMessages } from "@/lib/client-messages";
import PageHeader from "@/components/admin/page-header";
import Flash from "@/components/admin/flash";
import SubmitButton from "@/components/admin/submit-button";
import { saveClientMessages } from "../../clients/billing-actions";

export const metadata = { title: "Payment reminder messages" };

const FIELD = "mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm focus:border-brand-700 focus:outline-none";
const LABEL = "block text-xs text-text-primary/70";

export default async function ClientMessagesPage({ searchParams }: { searchParams: { saved?: string } }) {
  await requirePermission("billing.manage");
  const { data } = await createClient().from("site_settings").select("value").eq("key", CLIENT_MESSAGES_KEY).maybeSingle();
  const messages = readMessages((data as { value?: unknown } | null)?.value);

  return (
    <div>
      <PageHeader
        stamp="BILLING"
        title="Payment reminder messages"
        description="What clients receive about bills and maintenance, by email, WhatsApp and SMS. Reminders go out by themselves every morning at 9:00."
      />
      <Flash success={searchParams.saved ? "Messages saved." : null} />

      <section className="mb-6 grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="rounded-card border border-border bg-surface p-4 text-sm text-text-primary/80">
          <h2 className="mb-2 font-display text-base font-semibold text-ink-900">When each message goes</h2>
          <ul className="space-y-1">
            {MESSAGE_KINDS.map((kind) => (
              <li key={kind.value}>
                <span className="font-medium text-ink-900">{kind.label}:</span> {kind.when}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-text-primary/60">
            Each client chooses their channels and allowed payment methods on their <Link href="/admin/clients" className="underline">billing account</Link>. Clients with reminders paused get nothing automatic.
          </p>
        </div>
        <div className="rounded-card border border-border bg-surface p-4 text-sm">
          <h2 className="mb-2 font-display text-base font-semibold text-ink-900">Placeholders</h2>
          <ul className="space-y-1 text-xs">
            {PLACEHOLDERS.map(([key, label]) => (
              <li key={key}>
                <code className="rounded bg-canvas-warm px-1">{`{{${key}}}`}</code> {label}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <form action={saveClientMessages} className="space-y-4">
        <div className="rounded-card border border-border bg-surface p-4 text-sm">
          <h2 className="font-display text-base font-semibold text-ink-900">WhatsApp templates</h2>
          <p className="mt-1 text-text-primary/70">
            WhatsApp only lets a business start a conversation with a template Meta has approved. Create one in WhatsApp Manager (category Utility) with four body variables in this order: client name, amount, invoice number, due date. For example: &ldquo;Hi {"{{1}}"}, a reminder that {"{{2}}"} is due for invoice {"{{3}}"} on {"{{4}}"}. Reply here if you have any questions.&rdquo; Put its name in the Template boxes below. If the client has messaged you in the last 24 hours, the free-form WhatsApp text is sent instead.
          </p>
          <label className={`${LABEL} mt-3 max-w-xs`}>
            Template language code
            <input name="templateLanguage" defaultValue={messages.templateLanguage} className={FIELD} placeholder="en" />
          </label>
        </div>

        {MESSAGE_KINDS.map((kind) => {
          const preset = messages.presets[kind.value];
          const pdfEmail = kind.value === "invoice_issued";
          return (
            <details key={kind.value} className="rounded-card border border-border bg-surface" open={kind.value === "due_soon"}>
              <summary className="cursor-pointer px-4 py-3">
                <span className="font-display font-semibold text-ink-900">{kind.label}</span>
                <span className="ml-2 text-xs text-text-primary/60">{kind.when}</span>
              </summary>
              <div className="grid gap-3 border-t border-border p-4 lg:grid-cols-2">
                {pdfEmail ? (
                  <p className="text-sm text-text-primary/70 lg:col-span-2">
                    The email for a new invoice is the standard invoice email with the PDF attached.
                    <input type="hidden" name={`${kind.value}.subject`} value={preset.subject} />
                    <input type="hidden" name={`${kind.value}.email`} value={preset.email} />
                  </p>
                ) : (
                  <>
                    <label className={`${LABEL} lg:col-span-2`}>
                      Email subject
                      <input name={`${kind.value}.subject`} defaultValue={preset.subject} className={FIELD} />
                    </label>
                    <label className={`${LABEL} lg:col-span-2`}>
                      Email text
                      <textarea name={`${kind.value}.email`} defaultValue={preset.email} rows={8} className={`${FIELD} font-mono text-[13px]`} />
                    </label>
                  </>
                )}
                <label className={LABEL}>
                  WhatsApp text (open chat)
                  <textarea name={`${kind.value}.whatsapp`} defaultValue={preset.whatsapp} rows={3} className={FIELD} />
                </label>
                <label className={LABEL}>
                  SMS text
                  <textarea name={`${kind.value}.sms`} defaultValue={preset.sms} rows={3} className={FIELD} />
                  <span className="mt-1 block text-[11px] text-text-primary/50">Keep it under 160 characters for a single SMS. Indian numbers need a DLT-registered template.</span>
                </label>
                <label className={LABEL}>
                  WhatsApp template name (approved by Meta)
                  <input name={`${kind.value}.template`} defaultValue={preset.template} placeholder="payment_reminder" className={FIELD} />
                  <span className="mt-1 block text-[11px] text-text-primary/50">Blank: WhatsApp is only sent while a chat is open.</span>
                </label>
              </div>
            </details>
          );
        })}
        <SubmitButton>Save messages</SubmitButton>
      </form>
    </div>
  );
}
