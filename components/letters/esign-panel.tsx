import { cancelSignature, requestSignature, resendSignature } from "@/app/admin/(dashboard)/letters/esign-actions";
import type { SignatureRequest } from "@/lib/esign";
import SubmitButton from "@/components/admin/submit-button";

const FIELD = "mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";
const LABEL = "block text-[11px] uppercase tracking-[0.18em] text-text-primary/60";

const STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "Sent", tone: "bg-border/50 text-text-primary/70" },
  viewed: { label: "Opened", tone: "bg-brand-700/10 text-brand-700" },
  signed: { label: "Signed", tone: "bg-success/10 text-success" },
  declined: { label: "Declined", tone: "bg-error/10 text-error" },
  cancelled: { label: "Cancelled", tone: "bg-border/50 text-text-primary/50" },
};

const when = (value: string | null) => (value ? new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) + " IST" : "—");

export function SignatureRecord({ request, currentHash }: { request: SignatureRequest; currentHash: string | null }) {
  const rows: [string, React.ReactNode][] = [
    ["Signer", `${request.signed_name ?? request.signer_name}${request.signer_title ? `, ${request.signer_title}` : ""}`],
    ["Email (verified by code)", request.signer_email],
    ["Phone (confirmed by signer)", request.signer_phone],
    ["Signed at", when(request.signed_at)],
    ["Method", request.signature_method === "draw" ? "Drawn on screen" : request.signature_method === "type" ? "Typed name" : "Uploaded image"],
    ["IP address", request.signed_ip ?? "—"],
    ["Network location", [request.ip_city, request.ip_country].filter(Boolean).join(", ") || "—"],
    [
      "Device location",
      request.geo_lat !== null && request.geo_lng !== null ? (
        <a href={`https://www.google.com/maps?q=${request.geo_lat},${request.geo_lng}`} target="_blank" rel="noreferrer" className="underline">
          {request.geo_lat}, {request.geo_lng} (±{request.geo_accuracy ?? "?"} m)
        </a>
      ) : (
        `Not shared (${request.geo_status ?? "unavailable"})`
      ),
    ],
    ["Device", request.signed_user_agent ?? "—"],
    [
      "Letter text",
      currentHash && request.document_hash ? (
        currentHash === request.document_hash ? (
          <span className="text-success">Unchanged since signing</span>
        ) : (
          <span className="text-error">Edited after signing — ask for a new signature</span>
        )
      ) : (
        "—"
      ),
    ],
  ];
  return (
    <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[11rem_1fr]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-text-primary/60">{label}</dt>
          <dd className="break-all text-ink-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function EsignPanel({ letterId, requests, areas, currentHash }: { letterId: string; requests: SignatureRequest[]; areas: number; currentHash: string }) {
  return (
    <section id="esign" className="mt-8 scroll-mt-20 rounded-card border border-border bg-surface p-4 sm:p-5">
      <h2 className="font-display text-lg font-semibold text-ink-900">Send for e-signature</h2>
      <p className="mt-1 max-w-2xl text-sm text-text-primary/70">
        The signer gets a private link by email, confirms their email with a one-time code and their phone number, then signs on their phone or
        computer. Their signature lands in the chosen signature area; the time, IP address, network location and (if they allow it) device
        location are recorded and printed on a signature certificate.
      </p>

      <form action={requestSignature} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <input type="hidden" name="letter_id" value={letterId} />
        <div>
          <label htmlFor="es-name" className={LABEL}>
            Signer&apos;s full name
          </label>
          <input id="es-name" name="signer_name" required minLength={2} className={FIELD} />
        </div>
        <div>
          <label htmlFor="es-email" className={LABEL}>
            Email
          </label>
          <input id="es-email" name="signer_email" type="email" required className={FIELD} />
        </div>
        <div>
          <label htmlFor="es-phone" className={LABEL}>
            Mobile number
          </label>
          <input id="es-phone" name="signer_phone" type="tel" required className={FIELD} />
        </div>
        <div>
          <label htmlFor="es-title" className={LABEL}>
            Designation (optional)
          </label>
          <input id="es-title" name="signer_title" className={FIELD} />
        </div>
        <div>
          <label htmlFor="es-anchor" className={LABEL}>
            Signature area
          </label>
          <select id="es-anchor" name="anchor" className={FIELD} defaultValue={String(Math.max(0, areas - 1))}>
            {Array.from({ length: Math.max(1, Math.min(areas, 10)) }, (_, index) => (
              <option key={index} value={index}>
                {areas === 0 ? "After the letter" : `[[signature]] #${index + 1}`}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end">
          <SubmitButton pendingLabel="Sending…">Email signing link</SubmitButton>
        </div>
      </form>
      <p className="mt-2 text-xs text-text-primary/60">Save the letter first — the signer sees the letter as it is when they open the link.</p>

      {requests.length > 0 && (
        <ul className="mt-5 space-y-3">
          {requests.map((request) => (
            <li key={request.id} className="rounded-card border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <p className="font-medium text-ink-900">
                  {request.signer_name} <span className="font-normal text-text-primary/60">· {request.signer_email}</span>
                </p>
                <span className={`rounded-card px-2 py-0.5 font-mono text-[11px] uppercase ${STATUS[request.status]?.tone}`}>{STATUS[request.status]?.label}</span>
              </div>
              <p className="mt-0.5 text-xs text-text-primary/60">
                Sent {when(request.created_at)}
                {request.viewed_at ? ` · opened ${when(request.viewed_at)}` : ""}
                {request.status !== "signed" ? ` · link valid until ${new Date(request.expires_at).toLocaleDateString("en-IN")}` : ""}
                {request.decline_reason ? ` · reason: ${request.decline_reason}` : ""}
              </p>
              {request.status === "signed" ? (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs font-medium text-brand-700">Signature record</summary>
                  <div className="mt-2">
                    <SignatureRecord request={request} currentHash={currentHash} />
                  </div>
                </details>
              ) : request.status !== "cancelled" ? (
                <div className="mt-2 flex gap-3 text-xs">
                  <form action={resendSignature}>
                    <input type="hidden" name="id" value={request.id} />
                    <button type="submit" className="text-brand-700 underline">
                      Resend (new link)
                    </button>
                  </form>
                  <form action={cancelSignature}>
                    <input type="hidden" name="id" value={request.id} />
                    <button type="submit" className="text-error underline">
                      Cancel
                    </button>
                  </form>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
