import Link from "next/link";
import { notFound } from "next/navigation";
import { requireManager } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import PageHeader from "@/components/admin/page-header";
import ConfirmSubmit from "@/components/admin/confirm-submit";
import DocumentForm from "@/components/admin/document-form";
import { getBillingSettings } from "@/lib/admin/billing-settings";
import { applyPlaceholders, layoutContext, SIGNATURE_METHOD_LABELS, SIGNATURE_OPTIONS, type Recipient, type StaffDocument } from "@/lib/documents";
import { updateDocument, setDocumentStatus, deleteDocument, requestNewSignature } from "../actions";

export default async function EditDocumentPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { saved?: string; error?: string; resign?: string };
}) {
  await requireManager();

  const db = createClient();
  const { data } = await db.from("staff_documents").select("*").eq("id", params.id).maybeSingle();

  if (!data) notFound();
  const doc = data as unknown as StaffDocument;

  const [{ data: peopleRows }, { data: recipientRow }, settings] = await Promise.all([
    db.from("profiles").select("id, display_name, email").eq("is_active", true),
    doc.recipient_id
      ? db
          .from("profiles")
          .select("display_name, email, title, department, employment_type, joined_on, ends_on")
          .eq("id", doc.recipient_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    getBillingSettings(),
  ]);

  const people = ((peopleRows ?? []) as Record<string, any>[]).map((person) => ({
    id: person.id as string,
    label: (person.display_name ?? person.email) as string,
  }));
  const recipient = recipientRow as Recipient | null;

  // No email provider is configured, so hand the rendered text to the OS mail client.
  const mailBody = applyPlaceholders(doc.body, doc, recipient);
  const mailto = `mailto:${recipient?.email ?? ""}?subject=${encodeURIComponent(
    `${doc.title}${doc.reference ? ` (${doc.reference})` : ""}`
  )}&body=${encodeURIComponent(mailBody.slice(0, 1800))}`;

  return (
    <div>
      <PageHeader stamp="HR" title={doc.title} description={`Status: ${doc.status}`} />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Link
          href={`/admin/print/document/${doc.id}`}
          className="rounded-card border border-border px-4 py-2 text-sm hover:bg-surface"
        >
          Preview &amp; print
        </Link>

        {doc.status !== "issued" && (
          <form action={setDocumentStatus}>
            <input type="hidden" name="id" value={doc.id} />
            <input type="hidden" name="status" value="issued" />
            <input type="hidden" name="redirect_to" value={`/admin/documents/${doc.id}`} />
            <button
              type="submit"
              className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900"
            >
              Issue to recipient
            </button>
          </form>
        )}
        {doc.status === "issued" && (
          <form action={setDocumentStatus}>
            <input type="hidden" name="id" value={doc.id} />
            <input type="hidden" name="status" value="archived" />
            <input type="hidden" name="redirect_to" value={`/admin/documents/${doc.id}`} />
            <button type="submit" className="rounded-card border border-border px-4 py-2 text-sm hover:bg-surface">
              Archive
            </button>
          </form>
        )}

        {recipient?.email && (
          <a href={mailto} className="rounded-card border border-border px-4 py-2 text-sm hover:bg-surface">
            Send by email
          </a>
        )}

        <form action={deleteDocument} className="ml-auto">
          <input type="hidden" name="id" value={doc.id} />
          <ConfirmSubmit message="Delete this document permanently?" />
        </form>
      </div>

      {searchParams.resign && (
        <p className="mb-6 rounded-card border border-success/30 bg-success/5 px-4 py-3 text-sm text-success">
          Signature removed. The recipient has been emailed to sign again; the document stays issued.
        </p>
      )}
      {searchParams.saved && (
        <p className="mb-6 rounded-card border border-success/30 bg-success/5 px-4 py-3 text-sm text-success">
          Saved.
        </p>
      )}
      {searchParams.error && (
        <p className="mb-6 rounded-card border border-error/40 bg-error/10 px-4 py-3 text-sm text-error">
          {searchParams.error === "status"
            ? "Could not update this document. Please try again."
            : searchParams.error}
        </p>
      )}

      {doc.acknowledged_at && (
        <p className="mb-6 rounded-card border border-success/30 bg-success/5 px-4 py-3 text-sm text-success">
          Acknowledged by the recipient on {new Date(doc.acknowledged_at).toLocaleString()}.
        </p>
      )}

      {doc.signature_required &&
        (doc.recipient_signed_at ? (
          <div className="mb-6 flex flex-wrap items-center gap-4 rounded-card border border-success/30 bg-success/5 px-4 py-3 text-sm">
            {doc.recipient_signature_url && (
              <a href={doc.recipient_signature_url} target="_blank" rel="noreferrer" title="Open the signature full size">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={doc.recipient_signature_url} alt="Recipient signature" className="h-14 w-auto max-w-[220px] rounded border border-border bg-white object-contain p-1" />
              </a>
            )}
            <div className="min-w-0 text-success">
              <p className="font-medium">
                Signed on {new Date(doc.recipient_signed_at).toLocaleString()}
                {doc.recipient_signature_method ? ` · ${SIGNATURE_METHOD_LABELS[doc.recipient_signature_method]}` : ""}
              </p>
              <p className="text-xs text-text-primary/65">
                {[doc.recipient_signature_name && `Confirmed name: ${doc.recipient_signature_name}`, doc.recipient_signature_ip && `IP ${doc.recipient_signature_ip}`]
                  .filter(Boolean)
                  .join(" · ") || "No audit details recorded (signed before e-sign was added)."}
              </p>
            </div>
            <details className="ml-auto w-full sm:w-auto">
              <summary className="cursor-pointer rounded-card border border-border bg-surface px-3 py-1.5 text-sm text-ink-900 hover:border-ink-900/40">
                Signature not usable? Ask to sign again
              </summary>
              <form action={requestNewSignature} className="mt-2 flex flex-col gap-2 sm:w-80">
                <input type="hidden" name="id" value={doc.id} />
                <label htmlFor="resign-reason" className="text-xs text-text-primary/70">
                  Reason (sent to {recipient?.display_name ?? "the recipient"})
                </label>
                <input
                  id="resign-reason"
                  name="reason"
                  defaultValue="The signature image is unclear or not a handwritten signature."
                  className="rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm focus:border-brand-700 focus:outline-none"
                />
                <ConfirmSubmit
                  label="Remove signature and re-issue"
                  className="rounded-card bg-brand-700 px-3 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900"
                  message="Remove the current signature and ask the recipient to sign again?"
                />
              </form>
            </details>
          </div>
        ) : (
          <p className="mb-6 rounded-card border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
            Awaiting the recipient&apos;s signature ({SIGNATURE_OPTIONS.find((option) => option.value === (doc.signature_mode ?? "any"))?.label.toLowerCase()}).
            Download stays locked until they sign.
          </p>
        ))}

      <DocumentForm doc={doc} people={people} action={updateDocument} submitLabel="Save changes" layout={layoutContext(settings)} />
    </div>
  );
}
