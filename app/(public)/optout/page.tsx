import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/db/server";
import { suppress, verifyOptOut } from "@/lib/compliance";

export const metadata: Metadata = { title: "Stop emails from LYNVO", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

async function optOut(formData: FormData) {
  "use server";
  const email = String(formData.get("e") ?? "");
  const token = String(formData.get("t") ?? "");
  if (await verifyOptOut(email, token)) {
    await suppress(email, "opt_out", { source: "opt-out page", note: String(formData.get("why") ?? "").slice(0, 300) || undefined });
  }
  redirect(`/optout?e=${encodeURIComponent(email)}&t=${token}&done=1`);
}

export default async function OptOutPage({ searchParams }: { searchParams: { e?: string; t?: string; done?: string } }) {
  const email = (searchParams.e ?? "").trim().toLowerCase();
  const valid = await verifyOptOut(email, searchParams.t ?? "");
  const { data } = valid ? await createAdminClient().from("email_suppressions").select("id").eq("email", email).maybeSingle() : { data: null };

  return (
    <section className="container-page max-w-xl py-24">
      <p className="section-stamp">EMAIL PREFERENCES</p>
      {!valid ? (
        <>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink-900">Link not recognised</h1>
          <p className="mt-4 text-text-primary/75">
            This link was copied incompletely. Reply &ldquo;unsubscribe&rdquo; to the email you got from us, or write to contact@lynvo.tech, and we&apos;ll stop at once.
          </p>
        </>
      ) : data || searchParams.done ? (
        <>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink-900">Done. We won&apos;t email you again.</h1>
          <p className="mt-4 text-text-primary/75">
            {email} is on our do-not-contact list for sales and marketing email. If you&apos;re a client, you&apos;ll still get messages about your own projects and invoices.
          </p>
        </>
      ) : (
        <>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink-900">Stop emails from LYNVO?</h1>
          <p className="mt-4 text-text-primary/75">We&apos;ll stop all sales and marketing email to {email}. Sorry for the bother.</p>
          <form action={optOut} className="mt-6 space-y-3">
            <input type="hidden" name="e" value={email} />
            <input type="hidden" name="t" value={searchParams.t} />
            <label htmlFor="why" className="block text-sm text-text-primary/70">
              Anything we should know? (optional)
            </label>
            <input id="why" name="why" className="w-full rounded-card border border-border bg-surface px-3 py-2 text-sm" />
            <button type="submit" className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900">
              Yes, stop emailing me
            </button>
          </form>
        </>
      )}
    </section>
  );
}
