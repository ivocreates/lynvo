import Link from "next/link";
import { createClient } from "@/lib/db/server";
import { requirePermission } from "@/lib/auth";
import { formatMoney } from "@/lib/admin/billing";
import { phoneDigits, whatsappLink } from "@/lib/crm";
import { REFERRAL_STATUSES, REFERRAL_STATUS_LABELS, REFERRER_TYPES, REFERRER_TYPE_LABELS } from "@/lib/company";
import CrmNav from "@/components/admin/crm-nav";
import Flash from "@/components/admin/flash";
import SubmitButton from "@/components/admin/submit-button";
import ConfirmSubmit from "@/components/admin/confirm-submit";
import { deleteReferral, referralToLead, saveReferral } from "../deal-actions";

export const metadata = { title: "Referrals" };

const FIELD = "mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";
const LABEL = "block text-[11px] uppercase tracking-[0.18em] text-text-primary/60";

type Referral = {
  id: string;
  referrer_name: string;
  referrer_contact: string | null;
  referrer_type: string;
  prospect_name: string;
  prospect_contact: string | null;
  job: string | null;
  notes: string | null;
  value: number | null;
  status: string;
  reward_note: string | null;
  lead_id: string | null;
  created_at: string;
};

function ReferralForm({ referral }: { referral?: Referral }) {
  const id = referral?.id ?? "new";
  return (
    <form action={saveReferral} className="grid gap-3 sm:grid-cols-2">
      {referral && <input type="hidden" name="id" value={referral.id} />}
      <div>
        <label htmlFor={`rn-${id}`} className={LABEL}>
          Referred by
        </label>
        <input id={`rn-${id}`} name="referrer_name" required minLength={2} defaultValue={referral?.referrer_name ?? ""} className={FIELD} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor={`rc-${id}`} className={LABEL}>
            Their contact
          </label>
          <input id={`rc-${id}`} name="referrer_contact" defaultValue={referral?.referrer_contact ?? ""} className={FIELD} />
        </div>
        <div>
          <label htmlFor={`rt-${id}`} className={LABEL}>
            Who they are
          </label>
          <select id={`rt-${id}`} name="referrer_type" defaultValue={referral?.referrer_type ?? "client"} className={FIELD}>
            {REFERRER_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor={`pn-${id}`} className={LABEL}>
          New client (name / business)
        </label>
        <input id={`pn-${id}`} name="prospect_name" required minLength={2} defaultValue={referral?.prospect_name ?? ""} className={FIELD} />
      </div>
      <div>
        <label htmlFor={`pc-${id}`} className={LABEL}>
          Their phone / email
        </label>
        <input id={`pc-${id}`} name="prospect_contact" defaultValue={referral?.prospect_contact ?? ""} className={FIELD} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`job-${id}`} className={LABEL}>
          Job
        </label>
        <input id={`job-${id}`} name="job" defaultValue={referral?.job ?? ""} className={FIELD} placeholder="e.g. Logo + visiting cards + landing page" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor={`val-${id}`} className={LABEL}>
            Value (₹)
          </label>
          <input id={`val-${id}`} name="value" inputMode="decimal" defaultValue={referral?.value ?? ""} className={FIELD} />
        </div>
        <div>
          <label htmlFor={`st-${id}`} className={LABEL}>
            Status
          </label>
          <select id={`st-${id}`} name="status" defaultValue={referral?.status ?? "new"} className={FIELD}>
            {REFERRAL_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor={`rw-${id}`} className={LABEL}>
          Thank-you / reward
        </label>
        <input id={`rw-${id}`} name="reward_note" defaultValue={referral?.reward_note ?? ""} className={FIELD} placeholder="e.g. 10% off their next renewal" />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`no-${id}`} className={LABEL}>
          Notes
        </label>
        <textarea id={`no-${id}`} name="notes" rows={2} defaultValue={referral?.notes ?? ""} className={FIELD} />
      </div>
      <div>
        <SubmitButton>{referral ? "Save" : "Add referral"}</SubmitButton>
      </div>
    </form>
  );
}

export default async function ReferralsPage({ searchParams }: { searchParams: { saved?: string; error?: string; status?: string } }) {
  await requirePermission("crm");
  const db = createClient();
  let query = db.from("crm_referrals").select("*").order("created_at", { ascending: false }).limit(300);
  if (searchParams.status && REFERRAL_STATUSES.some((status) => status.value === searchParams.status)) query = query.eq("status", searchParams.status);
  const { data } = await query;
  const referrals = (data ?? []) as Referral[];
  const won = referrals.filter((referral) => ["won", "completed"].includes(referral.status));
  const value = won.reduce((sum, referral) => sum + Number(referral.value ?? 0), 0);

  return (
    <div>
      <p className="section-stamp">SALES</p>
      <h1 className="mt-1 font-display text-2xl font-semibold text-ink-900">Referral jobs</h1>
      <p className="mt-1 max-w-2xl text-sm text-text-primary/70">Work that came through previous clients or people outside, kept apart from cold outreach so you can thank the right people.</p>
      <div className="mt-4">
        <CrmNav active="referrals" fab={false} />
      </div>
      <Flash success={searchParams.saved ? "Saved." : null} error={searchParams.error ? "Add who referred them and the new client's name." : null} />

      <div className="mb-6 grid grid-cols-3 gap-3">
        {[
          ["Referrals", String(referrals.length)],
          ["Landed", String(won.length)],
          ["Value landed", formatMoney(value, "INR")],
        ].map(([label, figure]) => (
          <div key={label} className="rounded-card border border-border bg-surface p-3 sm:p-4">
            <p className="text-[11px] uppercase tracking-[0.16em] text-text-primary/60">{label}</p>
            <p className="mt-1 font-display text-lg font-semibold text-ink-900 sm:text-2xl">{figure}</p>
          </div>
        ))}
      </div>

      <details className="mb-6 rounded-card border border-border bg-surface p-4 sm:p-5" open={referrals.length === 0}>
        <summary className="cursor-pointer font-display text-lg font-semibold text-ink-900">Add a referral</summary>
        <div className="mt-4">
          <ReferralForm />
        </div>
      </details>

      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link href="/admin/crm/referrals" className={`rounded-full border px-3 py-1 ${!searchParams.status ? "border-brand-700 bg-brand-700 text-text-inverse" : "border-border"}`}>
          All
        </Link>
        {REFERRAL_STATUSES.map((status) => (
          <Link
            key={status.value}
            href={`?status=${status.value}`}
            className={`rounded-full border px-3 py-1 ${searchParams.status === status.value ? "border-brand-700 bg-brand-700 text-text-inverse" : "border-border"}`}
          >
            {status.label}
          </Link>
        ))}
      </nav>

      <ul className="space-y-3">
        {referrals.map((referral) => {
          const phone = referral.prospect_contact && !referral.prospect_contact.includes("@") ? referral.prospect_contact : null;
          return (
            <li key={referral.id} className="rounded-card border border-border bg-surface">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-start justify-between gap-2 p-4">
                  <div className="min-w-0">
                    <p className="font-medium text-ink-900">
                      {referral.prospect_name}
                      {referral.job ? <span className="font-normal text-text-primary/70"> — {referral.job}</span> : null}
                    </p>
                    <p className="text-xs text-text-primary/60">
                      Referred by {referral.referrer_name} ({REFERRER_TYPE_LABELS[referral.referrer_type] ?? referral.referrer_type})
                      {referral.value ? ` · ${formatMoney(Number(referral.value), "INR")}` : ""} · {new Date(referral.created_at).toLocaleDateString("en-IN")}
                    </p>
                  </div>
                  <span className="rounded-card bg-canvas-warm px-2 py-0.5 text-xs">{REFERRAL_STATUS_LABELS[referral.status]}</span>
                </summary>
                <div className="space-y-4 border-t border-border p-4">
                  <div className="flex flex-wrap gap-2 text-sm">
                    {phone && (
                      <a href={`tel:+${phoneDigits(phone)}`} className="rounded-card bg-brand-700 px-3 py-2 font-medium text-text-inverse">
                        Call
                      </a>
                    )}
                    {phone && whatsappLink(phone) && (
                      <a href={whatsappLink(phone) ?? "#"} target="_blank" rel="noreferrer" className="rounded-card border border-border px-3 py-2">
                        WhatsApp
                      </a>
                    )}
                    {referral.lead_id ? (
                      <Link href={`/admin/crm/leads/${referral.lead_id}`} className="rounded-card border border-border px-3 py-2">
                        Open lead
                      </Link>
                    ) : (
                      <form action={referralToLead}>
                        <input type="hidden" name="id" value={referral.id} />
                        <button type="submit" className="rounded-card border border-border px-3 py-2 hover:bg-canvas-warm">
                          Add to pipeline
                        </button>
                      </form>
                    )}
                  </div>
                  {referral.notes && <p className="whitespace-pre-line text-sm text-text-primary/80">{referral.notes}</p>}
                  {referral.reward_note && <p className="text-sm text-success">Thank-you: {referral.reward_note}</p>}
                  <ReferralForm referral={referral} />
                  <form action={deleteReferral}>
                    <input type="hidden" name="id" value={referral.id} />
                    <ConfirmSubmit message="Delete this referral?" label="Delete referral" />
                  </form>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
