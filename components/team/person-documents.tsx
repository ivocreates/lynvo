import Link from "next/link";
import { DOC_TYPE_LABELS, type DocType } from "@/lib/documents";

export type PersonDocs = {
  staff: { id: string; title: string; doc_type: DocType; status: string; audience: string; issue_date: string; signature_required: boolean; recipient_signed_at: string | null; acknowledged_at: string | null }[];
  certificates: { id: string; code: string; cert_type: string; status: string; issued_on: string | null }[];
  letters: { id: string; letter_id: string; title: string; status: string; created_at: string }[];
};

const AUDIENCE: Record<string, string> = { team: "Whole team", employees: "All employees", interns: "All interns" };

function badge(status: string) {
  const tone =
    status === "signed" || status === "issued" || status === "accepted"
      ? "bg-success/10 text-success"
      : status === "draft" || status === "pending" || status === "viewed"
        ? "bg-warning/10 text-warning"
        : "bg-border/50 text-text-primary/60";
  return <span className={`rounded-card px-2 py-0.5 font-mono text-[11px] uppercase ${tone}`}>{status}</span>;
}

/** Everything issued to one person: HR documents (theirs and team-wide), certificates, letters sent to them to sign. */
export default function PersonDocuments({ personId, name, docs }: { personId: string; name: string; docs: PersonDocs }) {
  const total = docs.staff.length + docs.certificates.length + docs.letters.length;
  return (
    <div className="border-t border-border p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="section-stamp">Documents · {total}</p>
        <Link href={`/admin/documents/new?recipient=${personId}`} className="text-sm text-brand-700 underline underline-offset-4">
          New document for {name.split(" ")[0]}
        </Link>
      </div>
      {total === 0 ? (
        <p className="mt-3 text-sm text-text-primary/60">Nothing has been issued to {name.split(" ")[0]} yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-card border border-border bg-canvas-warm text-sm">
          {docs.staff.map((doc) => {
            const state = doc.recipient_signed_at ? "signed" : doc.acknowledged_at ? "accepted" : doc.status;
            return (
              <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <Link href={`/admin/documents/${doc.id}`} className="min-w-0 font-medium text-ink-900 hover:text-brand-700">
                  {doc.title}
                </Link>
                <span className="flex flex-wrap items-center gap-2 text-xs text-text-primary/60">
                  {DOC_TYPE_LABELS[doc.doc_type] ?? doc.doc_type}
                  {AUDIENCE[doc.audience] && <span>· {AUDIENCE[doc.audience]}</span>}
                  <span>· {doc.issue_date}</span>
                  {doc.signature_required && !doc.recipient_signed_at && doc.status === "issued" ? badge("pending") : badge(state)}
                </span>
              </li>
            );
          })}
          {docs.certificates.map((cert) => (
            <li key={cert.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <Link href={`/admin/print/certificate/${cert.id}`} className="font-medium text-ink-900 hover:text-brand-700">
                {cert.cert_type.charAt(0).toUpperCase() + cert.cert_type.slice(1)} certificate · {cert.code}
              </Link>
              <span className="flex items-center gap-2 text-xs text-text-primary/60">
                Certificate{cert.issued_on && <span>· {cert.issued_on}</span>} {badge(cert.status)}
              </span>
            </li>
          ))}
          {docs.letters.map((letter) => (
            <li key={letter.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <Link href={`/admin/letters/${letter.letter_id}`} className="font-medium text-ink-900 hover:text-brand-700">
                {letter.title}
              </Link>
              <span className="flex items-center gap-2 text-xs text-text-primary/60">
                Letter to sign · {letter.created_at.slice(0, 10)} {badge(letter.status)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
