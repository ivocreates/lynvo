import {
  applyPlaceholders,
  parseDocumentBody,
  partnerSignatures,
  resolveLayout,
  DOC_TYPE_HEADINGS,
  type Recipient,
  type StaffDocument,
} from "@/lib/documents";
import type { BillingSettings } from "@/lib/admin/billing";
import DocumentBody from "./document-body";
import PartnerSignatures from "./partner-signatures";

function formatDate(value: string | null) {
  if (!value) return "";
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** A4 letterhead shared by the printable view and the staff reader. */
export default function DocumentLetterhead({
  doc,
  recipient,
  settings,
}: {
  doc: StaffDocument;
  recipient: Recipient | null;
  settings: BillingSettings;
}) {
  const blocks = parseDocumentBody(applyPlaceholders(doc.body, doc, recipient));
  const identifiers = [
    settings.billing_llpin && `LLPIN: ${settings.billing_llpin}`,
    settings.billing_gstin && `GSTIN: ${settings.billing_gstin}`,
  ].filter(Boolean);
  const stampUrl = settings.doc_stamp_url || settings.billing_stamp_url || "";
  const layout = resolveLayout(doc.layout, settings);
  const show = (part: Parameters<typeof layout.hide.has>[0]) => !layout.hide.has(part);

  const legalName = settings.billing_legal_name || "LYNVO LLP";
  const contacts = [settings.billing_email, settings.billing_phone, settings.billing_website].filter(Boolean);
  const leftHeader = show("logo") || show("legal_name") || (show("address") && settings.billing_registered_address) || (show("contacts") && contacts.length) || (show("identifiers") && identifiers.length);
  const rightHeader = show("type_heading") || (show("header_note") && settings.doc_header_note) || show("dates");
  // The footer repeats the company name only when the header no longer shows it.
  const footerLine = !show("legal_name") || !show("contacts") ? [legalName, settings.billing_website].filter(Boolean).join("  ·  ") : "";
  const showFooter = show("footer") && Boolean(settings.doc_footer_note?.trim() || footerLine);

  return (
    <article className="mx-auto max-w-[210mm] bg-white p-10 text-[13px] leading-relaxed text-ink-900 shadow-sm print:max-w-none print:p-0 print:shadow-none">
      {(leftHeader || rightHeader) && (
      <header className="flex flex-wrap items-start justify-between gap-6 break-inside-avoid border-b-2 border-ink-900 pb-5">
        <div>
          {show("logo") &&
            (settings.billing_logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={settings.billing_logo_url}
                alt={settings.billing_legal_name || "Logo"}
                className="mb-2 h-12 w-auto object-contain"
              />
            ) : (
              <p className="font-display text-2xl font-semibold tracking-tight">
                {settings.billing_brand_name || "LYNVO"}
              </p>
            ))}
          {show("legal_name") && <p className="font-display text-base font-semibold">{legalName}</p>}
          {show("address") && settings.billing_registered_address && (
            <p className="mt-1 whitespace-pre-line text-[12px] text-ink-900/70">
              {settings.billing_registered_address}
            </p>
          )}
          {show("contacts") && contacts.length > 0 && (
            <p className="mt-1 text-[12px] text-ink-900/70">{contacts.join("  ·  ")}</p>
          )}
          {show("identifiers") && identifiers.length > 0 && (
            <p className="mt-1 text-[12px] text-ink-900/70">{identifiers.join("  ·  ")}</p>
          )}
        </div>

        <div className="text-right">
          {show("type_heading") && (
            <p className="font-display text-xl font-semibold tracking-wide">
              {DOC_TYPE_HEADINGS[doc.doc_type]}
            </p>
          )}
          {show("header_note") && settings.doc_header_note && (
            <p className="mt-1 text-[12px] text-ink-900/70">{settings.doc_header_note}</p>
          )}
          {show("dates") && (
            <>
              {doc.reference && (
                <p className="mt-2 text-[12px]">
                  <span className="text-ink-900/60">Ref:</span> {doc.reference}
                </p>
              )}
              <p className="text-[12px]">
                <span className="text-ink-900/60">Date:</span> {formatDate(doc.issue_date)}
              </p>
              {doc.effective_from && (
                <p className="text-[12px]">
                  <span className="text-ink-900/60">Effective:</span> {formatDate(doc.effective_from)}
                  {doc.effective_to ? ` – ${formatDate(doc.effective_to)}` : ""}
                </p>
              )}
            </>
          )}
        </div>
      </header>
      )}

      {show("recipient") && (recipient || doc.recipient_id) && (
        <section className="mt-6">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-ink-900/60">To</p>
          <p className="mt-1 font-semibold">{recipient?.display_name ?? recipient?.email ?? "Recipient"}</p>
          {recipient?.title && <p className="text-[12px] text-ink-900/75">{recipient.title}</p>}
          {recipient?.email && <p className="text-[12px] text-ink-900/75">{recipient.email}</p>}
        </section>
      )}

      {show("title") && <h1 className="mt-6 font-display text-lg font-semibold">{doc.title}</h1>}

      <DocumentBody blocks={blocks} />

      <section className="mt-12 flex flex-wrap justify-between gap-10 break-inside-avoid text-[12px]">
        <PartnerSignatures
          partners={partnerSignatures(settings)}
          signatories={layout.signatories}
          marks={layout.marks}
          stampUrl={stampUrl}
          companyName={show("signer_company") ? legalName : null}
        />
        {(recipient || doc.recipient_id || doc.recipient_signature_url) && (
          <div>
            {doc.recipient_signature_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={doc.recipient_signature_url}
                alt="Recipient signature"
                className="mb-1 h-14 w-auto max-w-[220px] object-contain"
              />
            ) : (
              <div className="h-14" />
            )}
            <p className="w-56 border-t border-ink-900/40 pt-1 font-semibold">
              {recipient?.display_name ?? recipient?.email ?? "Recipient"}
            </p>
            <p className="text-ink-900/70">
              {doc.recipient_signed_at
                ? `${doc.recipient_signature_method && doc.recipient_signature_method !== "upload" ? "E-signed" : "Signed"} ${new Date(doc.recipient_signed_at).toLocaleDateString("en-IN")}`
                : doc.acknowledged_at
                  ? `Acknowledged ${new Date(doc.acknowledged_at).toLocaleDateString("en-IN")}`
                : "Recipient signature"}
            </p>
            {doc.recipient_signed_at && doc.recipient_signature_method && doc.recipient_signature_method !== "upload" && (
              <p className="mt-0.5 max-w-[16rem] text-[9px] leading-tight text-ink-900/55">
                Electronically signed by {doc.recipient_signature_name || "the recipient"} on{" "}
                {new Date(doc.recipient_signed_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                {doc.recipient_signature_ip ? ` · IP ${doc.recipient_signature_ip}` : ""}
              </p>
            )}
          </div>
        )}
      </section>

      {showFooter && (
        <footer className="mt-10 break-inside-avoid border-t-2 border-ink-900 pt-3 text-center text-[11px] text-ink-900/70">
          {settings.doc_footer_note?.trim() && <p className="whitespace-pre-line">{settings.doc_footer_note}</p>}
          {footerLine && <p className="mt-1">{footerLine}</p>}
        </footer>
      )}
    </article>
  );
}
