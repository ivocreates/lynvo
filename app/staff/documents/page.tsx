import Link from "next/link";
import { requireTeamMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { DOC_TYPE_LABELS, SIGNATURE_METHOD_LABELS, type StaffDocument } from "@/lib/documents";
import { CERTIFICATE_TYPE_LABELS, formatPeriod, type Certificate } from "@/lib/certificates";
import { acknowledgeDocument } from "./actions";
import DocumentSigner from "@/components/staff/document-signer";

export const metadata = { title: "My documents" };

export default async function StaffDocumentsPage() {
  const profile = await requireTeamMember();

  const db = createClient();
  const [{ data: docRows }, { data: certRows }] = await Promise.all([
    db
      .from("staff_documents")
      .select("*")
      .eq("status", "issued")
      .order("issue_date", { ascending: false }),
    db
      .from("certificates")
      .select("*")
      .eq("recipient_id", profile.id)
      .eq("status", "issued")
      .order("issued_on", { ascending: false }),
  ]);

  const docs = (docRows ?? []) as StaffDocument[];
  const certificates = (certRows ?? []) as Certificate[];
  const mine = docs.filter((doc) => doc.recipient_id === profile.id);
  const shared = docs.filter((doc) => doc.recipient_id !== profile.id);

  const renderDoc = (doc: StaffDocument, personal: boolean) => {
    const needsSignature = personal && doc.signature_required;
    const signaturePending = doc.signature_required && !doc.recipient_signed_at;
    const ackPending = personal && !doc.acknowledged_at;
    const downloadLocked = signaturePending || ackPending;
    const steps = personal
      ? [
          { label: "Read", done: true },
          ...(needsSignature ? [{ label: "Sign", done: !signaturePending }] : []),
          { label: "Accept", done: Boolean(doc.acknowledged_at) },
          { label: "Download", done: !downloadLocked },
        ]
      : [];
    const current = steps.findIndex((step) => !step.done);

    return (
      <li key={doc.id} className="overflow-hidden rounded-card border border-border bg-surface">
        <div className="flex flex-wrap items-start justify-between gap-3 p-5">
          <div className="min-w-0">
            <p className="font-display text-lg font-semibold text-ink-900">{doc.title}</p>
            <p className="mt-1 text-xs text-text-primary/60">
              {DOC_TYPE_LABELS[doc.doc_type]}
              {doc.reference ? ` · ${doc.reference}` : ""} · {new Date(`${doc.issue_date}T00:00:00`).toLocaleDateString()}
            </p>
          </div>
          <Link
            href={`/admin/print/document/${doc.id}`}
            className={`rounded-card px-4 py-2 text-sm font-medium ${
              downloadLocked ? "border border-border hover:bg-canvas-warm" : "bg-brand-700 text-text-inverse hover:bg-ink-900"
            }`}
          >
            {downloadLocked ? "Read document" : "Read & download"}
          </Link>
        </div>

        {personal && (
          <div className="border-t border-border bg-canvas-warm/40 p-5">
            <ol className="flex flex-wrap items-center gap-x-2 gap-y-2 text-xs" aria-label="Progress">
              {steps.map((step, index) => (
                <li key={step.label} className="flex items-center gap-2">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold ${
                      step.done
                        ? "bg-success text-white"
                        : index === current
                          ? "bg-brand-700 text-text-inverse"
                          : "border border-border bg-white text-text-primary/50"
                    }`}
                    aria-hidden
                  >
                    {step.done ? "✓" : index + 1}
                  </span>
                  <span className={index === current ? "font-semibold text-ink-900" : "text-text-primary/65"}>{step.label}</span>
                  {index < steps.length - 1 && <span className="mx-1 h-px w-6 bg-border" aria-hidden />}
                </li>
              ))}
            </ol>

            {doc.recipient_signature_url && (
              <div className="mt-4 flex flex-wrap items-center gap-4 rounded-card border border-success/30 bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={doc.recipient_signature_url} alt="Your signature" className="h-12 w-auto max-w-[180px] object-contain" />
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-medium text-success">
                    Signed{doc.recipient_signed_at ? ` on ${new Date(doc.recipient_signed_at).toLocaleString()}` : ""}
                    {doc.recipient_signature_method ? ` · ${SIGNATURE_METHOD_LABELS[doc.recipient_signature_method]}` : ""}
                  </p>
                  <p className="mt-0.5 text-text-primary/60">
                    {doc.acknowledged_at ? "Finalised. You can download the signed copy." : "Need to change it? Sign again below before you accept."}
                  </p>
                </div>
              </div>
            )}

            {needsSignature && !doc.acknowledged_at && (
              <div className="mt-4">
                <DocumentSigner documentId={doc.id} mode={doc.signature_mode ?? "any"} signerName={profile.display_name ?? ""} />
              </div>
            )}

            <div className="mt-4">
              {doc.acknowledged_at ? (
                <p className="text-xs text-success">Accepted on {new Date(doc.acknowledged_at).toLocaleDateString()}.</p>
              ) : (
                <form action={acknowledgeDocument} className="flex flex-wrap items-center gap-3">
                  <input type="hidden" name="id" value={doc.id} />
                  <button
                    type="submit"
                    disabled={signaturePending}
                    className="rounded-card border border-brand-700 px-4 py-2 text-sm font-medium text-brand-700 hover:bg-brand-700 hover:text-text-inverse disabled:cursor-not-allowed disabled:border-border disabled:text-text-primary/40 disabled:hover:bg-transparent"
                  >
                    I have read and accept this document
                  </button>
                  <span className={`text-xs ${signaturePending ? "text-warning" : "text-text-primary/60"}`}>
                    {signaturePending ? "Sign above first." : "Please read the full document before accepting."}
                  </span>
                </form>
              )}
            </div>
          </div>
        )}
      </li>
    );
  };

  return (
    <div>
      <p className="section-stamp">RECORDS</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-ink-900">My documents</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-text-primary/75">
        Your contract and any company documents shared with you. Use Read &amp; download to open the printable
        version, then save it as PDF.
      </p>

      <section className="mt-8">
        <p className="section-stamp">ADDRESSED TO ME</p>
        {mine.length === 0 ? (
          <p className="mt-4 text-sm text-text-primary/70">Nothing issued to you yet.</p>
        ) : (
          <ul className="mt-4 space-y-4">{mine.map((doc) => renderDoc(doc, true))}</ul>
        )}
      </section>

      {certificates.length > 0 && (
        <section className="mt-10">
          <p className="section-stamp">MY CERTIFICATES</p>
          <ul className="mt-4 space-y-4">
            {certificates.map((certificate) => (
              <li key={certificate.id} className="rounded-card border border-border bg-surface p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-display text-lg font-semibold text-ink-900">
                      {CERTIFICATE_TYPE_LABELS[certificate.cert_type]}
                    </p>
                    <p className="mt-1 text-xs text-text-primary/60">
                      {certificate.role_title ? `${certificate.role_title} · ` : ""}
                      {formatPeriod(certificate.start_date, certificate.end_date)}
                    </p>
                    <p className="mt-2 font-mono text-xs text-brand-700">{certificate.code}</p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <Link
                      href={`/admin/print/certificate/${certificate.id}`}
                      className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900"
                    >
                      Download certificate
                    </Link>
                    <Link
                      href={`/verify/${certificate.code}`}
                      className="rounded-card border border-border px-4 py-2 text-sm hover:bg-canvas-warm"
                    >
                      Public link
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {shared.length > 0 && (
        <section className="mt-10">
          <p className="section-stamp">COMPANY DOCUMENTS</p>
          <ul className="mt-4 space-y-4">{shared.map((doc) => renderDoc(doc, false))}</ul>
        </section>
      )}
    </div>
  );
}
