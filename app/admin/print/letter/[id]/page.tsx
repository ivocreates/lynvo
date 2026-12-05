import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { printAccess } from "@/lib/print-access";
import { requirePermission } from "@/lib/auth";
import { getBillingSettings } from "@/lib/admin/billing-settings";
import { sanitizePlacements, SHEET } from "@/lib/letters";
import PrintButton from "@/components/admin/print-button";
import LetterSheet from "@/components/letters/letter-sheet";
import { SignatureRecord } from "@/components/letters/esign-panel";
import { letterFingerprint, type SignatureRequest } from "@/lib/esign";

export const metadata: Metadata = { title: "Letter", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/*
 * Page 1 has no top margin: the sheet's own padding provides it, so images
 * dragged in the editor land on the same spot on paper. Later pages get a
 * normal top margin. Every page keeps the 16mm bottom margin.
 */
const PRINT_CSS = `
@page { size: A4; margin: 14mm 0 ${SHEET.padBottomMm}mm; }
@page :first { margin: 0 0 ${SHEET.padBottomMm}mm; }
@media print {
  html, body { background: #fff !important; }
  .letter-sheet { min-height: ${SHEET.heightMm - SHEET.padBottomMm}mm !important; padding-bottom: 0 !important; box-shadow: none !important; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

export default async function LetterPrintPage({ params, searchParams }: { params: { id: string }; searchParams: { rt?: string } }) {
  const access = await printAccess(`/admin/print/letter/${params.id}`, searchParams.rt, () => requirePermission("letters"));

  const db = access.db;
  const [{ data }, settings, { data: signedRows }] = await Promise.all([
    db.from("letters").select("*").eq("id", params.id).maybeSingle(),
    getBillingSettings(),
    db.from("signature_requests").select("*").eq("letter_id", params.id).eq("status", "signed").order("signed_at"),
  ]);
  if (!data) notFound();
  const row = data as Record<string, unknown>;
  const signed = (signedRows ?? []) as SignatureRequest[];
  const currentHash = signed.length ? await letterFingerprint(row) : null;

  const letter = {
    title: String(row.title ?? ""),
    reference: (row.reference as string | null) ?? null,
    letter_date: String(row.letter_date ?? ""),
    recipient: (row.recipient as string | null) ?? null,
    subject: (row.subject as string | null) ?? null,
    body: String(row.body ?? ""),
    show_letterhead: row.show_letterhead !== false && row.show_letterhead !== 0,
  };

  return (
    <div className="min-h-screen bg-canvas-warm py-6 print:bg-white print:py-0">
      <style>{PRINT_CSS}</style>
      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-4 print:hidden">
        <Link href={`/admin/letters/${params.id}`} className="text-sm text-brand-700 underline">
          Back to editing
        </Link>
        <div className="flex items-center gap-3">
          <span className="hidden text-xs text-text-primary/60 sm:inline">Choose “Save as PDF”, margins: Default, scale: 100%</span>
          <PrintButton />
        </div>
      </div>
      {/* On small screens the sheet scrolls sideways rather than reflowing, so it matches the paper. */}
      <div className="overflow-x-auto px-4 print:overflow-visible print:px-0">
        <div className="mx-auto w-fit shadow-md print:shadow-none">
          <LetterSheet letter={letter} settings={settings} placements={sanitizePlacements(row.placements)} />
        </div>
      </div>
      {signed.length > 0 && (
        <section className="mx-auto mt-6 max-w-[210mm] bg-white p-[18mm] shadow-md print:mt-0 print:break-before-page print:shadow-none">
          <p className="section-stamp">SIGNATURE CERTIFICATE</p>
          <h2 className="mt-2 font-display text-xl font-semibold text-ink-900">{letter.title}</h2>
          <p className="mt-1 text-xs text-text-primary/60">
            {letter.reference ? `${letter.reference} · ` : ""}Electronic signatures recorded through the LYNVO platform. Each signer confirmed their email
            address with a one-time code sent to it, confirmed their phone number, and agreed to sign electronically.
          </p>
          {signed.map((request) => (
            <div key={request.id} className="mt-6 grid gap-4 border-t border-border pt-4 sm:grid-cols-[1fr_12rem]">
              <SignatureRecord request={request} currentHash={currentHash} />
              {request.signature_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={request.signature_url} alt={`Signature of ${request.signed_name ?? request.signer_name}`} className="max-h-24 w-auto object-contain" />
              )}
            </div>
          ))}
          {currentHash && <p className="mt-6 break-all font-mono text-[10px] text-text-primary/50">Letter fingerprint (SHA-256): {currentHash}</p>}
        </section>
      )}
    </div>
  );
}
