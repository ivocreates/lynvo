import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/db/server";
import { requirePermission } from "@/lib/auth";
import { getBillingSettings } from "@/lib/admin/billing-settings";
import { SIGNOFF_MARKER, letterAssets, sanitizePlacements, type Letter } from "@/lib/letters";
import { letterFingerprint, type SignatureRequest } from "@/lib/esign";
import EsignPanel from "@/components/letters/esign-panel";
import LetterEditor from "@/components/letters/letter-editor";
import Flash, { errorText } from "@/components/admin/flash";
import ConfirmSubmit from "@/components/admin/confirm-submit";
import { deleteLetter, duplicateLetter, emailLetterNow, saveLetter } from "../actions";
import SubmitButton from "@/components/admin/submit-button";

export default async function EditLetterPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { saved?: string; copied?: string; error?: string; esign?: string; emailed?: string };
}) {
  await requirePermission("letters");

  const db = createClient();
  const [{ data }, settings, { data: requestRows }] = await Promise.all([
    db.from("letters").select("*").eq("id", params.id).maybeSingle(),
    getBillingSettings(),
    db.from("signature_requests").select("*").eq("letter_id", params.id).order("created_at", { ascending: false }),
  ]);
  if (!data) notFound();

  const row = data as Record<string, unknown>;
  const letter: Letter = {
    id: String(row.id),
    title: String(row.title ?? ""),
    reference: (row.reference as string | null) ?? "",
    letter_date: String(row.letter_date ?? ""),
    recipient: (row.recipient as string | null) ?? "",
    subject: (row.subject as string | null) ?? "",
    body: String(row.body ?? ""),
    placements: sanitizePlacements(row.placements),
    show_letterhead: row.show_letterhead !== false && row.show_letterhead !== 0,
    status: row.status === "final" ? "final" : "draft",
  };

  const signatureAreas = letter.body.split(String.fromCharCode(10)).filter((line) => SIGNOFF_MARKER.test(line.trim())).length;
  const currentHash = await letterFingerprint(row);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Link href="/admin/letters" className="text-sm text-brand-700 underline">
            Letters
          </Link>
          <h1 className="mt-1 truncate font-display text-2xl font-semibold text-ink-900">{letter.title}</h1>
          <p className="text-xs text-text-primary/60">{letter.reference}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/print/letter/${letter.id}`}
            className="rounded-card border border-border px-3 py-2 text-sm font-medium text-ink-900 hover:bg-surface"
          >
            Open PDF view
          </Link>
          <form action={duplicateLetter}>
            <input type="hidden" name="id" value={letter.id} />
            <button type="submit" className="rounded-card border border-border px-3 py-2 text-sm font-medium text-ink-900 hover:bg-surface">
              Duplicate
            </button>
          </form>
          <form action={deleteLetter}>
            <input type="hidden" name="id" value={letter.id} />
            <ConfirmSubmit message="Delete this letter? This cannot be undone." label="Delete" />
          </form>
        </div>
      </div>

      <Flash
        success={
          searchParams.emailed
            ? "Letter emailed as a PDF."
            : searchParams.esign === "sent"
            ? "Signing link emailed."
            : searchParams.saved
              ? "Saved."
              : searchParams.copied
                ? "Copied. You're editing the new copy."
                : null
        }
        error={errorText(searchParams.error)}
      />

      <LetterEditor letter={letter} settings={settings} assets={letterAssets(settings)} action={saveLetter} />

      <section id="email" className="mt-8 scroll-mt-20 rounded-card border border-border bg-surface p-4 sm:p-5">
        <h2 className="font-display text-lg font-semibold text-ink-900">Email this letter</h2>
        <p className="mt-1 text-sm text-text-primary/70">Sends the letter as a PDF on the letterhead from contact@lynvo.tech. Replies come to you. Save first — the email uses the saved version.</p>
        <form action={emailLetterNow} className="mt-4 grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="id" value={letter.id} />
          <label className="text-xs text-text-primary/70">
            To
            <input name="to" required className="mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base sm:text-sm" placeholder="manager@bank.com, other@company.com" />
          </label>
          <label className="text-xs text-text-primary/70">
            Cc (optional)
            <input name="cc" className="mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base sm:text-sm" />
          </label>
          <label className="text-xs text-text-primary/70 sm:col-span-2">
            Message
            <textarea name="message" rows={3} maxLength={3000} className="mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base sm:text-sm" defaultValue={`Dear Sir/Madam,

Please find attached our letter${letter.subject ? ` regarding ${letter.subject}` : ""}.`} />
          </label>
          <div>
            <SubmitButton pendingLabel="Sending…">Email PDF</SubmitButton>
          </div>
        </form>
      </section>

      <EsignPanel letterId={letter.id} requests={(requestRows ?? []) as SignatureRequest[]} areas={signatureAreas} currentHash={currentHash} />
    </div>
  );
}

export const dynamic = "force-dynamic";
