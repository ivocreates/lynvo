import Link from "next/link";
import { createAdminClient, createClient } from "@/lib/db/server";
import { requirePermission } from "@/lib/auth";
import { formatMoney } from "@/lib/admin/billing";
import {
  PAY_KINDS,
  PAY_KIND_LABELS,
  PAY_STATUSES,
  PAY_STATUS_LABELS,
  PAY_STATUS_TONES,
  PAY_TYPES,
  PAY_TYPE_LABELS,
  periodLabel,
  signedAmount,
  type PayrollEntry,
} from "@/lib/company";
import PageHeader from "@/components/admin/page-header";
import Flash from "@/components/admin/flash";
import SubmitButton from "@/components/admin/submit-button";
import ConfirmSubmit from "@/components/admin/confirm-submit";
import { deleteEntry, generateSalaries, saveEntry, savePaySetup, setEntryStatus } from "./actions";

export const metadata = { title: "Team pay" };

const FIELD = "mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";
const LABEL = "block text-[11px] uppercase tracking-[0.18em] text-text-primary/60";

type Person = {
  id: string;
  display_name: string | null;
  email: string;
  employment_type: string | null;
  pay_type: string;
  pay_amount: number | null;
  commission_rate: number | null;
  pay_day: number | null;
  pay_notes: string | null;
};

function shift(period: string, delta: number) {
  const [year, month] = period.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 7);
}

export default async function PayrollPage({ searchParams }: { searchParams: { period?: string; saved?: string; generated?: string; error?: string } }) {
  await requirePermission("accounts");
  const period = /^\d{4}-\d{2}$/.test(searchParams.period ?? "") ? (searchParams.period as string) : new Date().toISOString().slice(0, 7);

  const db = createClient();
  const [{ data: peopleRows }, { data: entryRows }, { data: openRows }] = await Promise.all([
    // Pay columns: read with the system client after the accounts check above.
    createAdminClient()
      .from("profiles")
      .select("id, display_name, email, employment_type, pay_type, pay_amount, commission_rate, pay_day, pay_notes")
      .eq("is_active", true)
      .neq("role", "client")
      .order("display_name"),
    db.from("payroll_entries").select("*").eq("period", period).order("created_at"),
    db.from("payroll_entries").select("*").in("status", ["pending", "scheduled", "on_hold"]).neq("period", period).order("period"),
  ]);
  const people = (peopleRows ?? []) as Person[];
  const entries = (entryRows ?? []) as PayrollEntry[];
  const olderOpen = (openRows ?? []) as PayrollEntry[];
  const nameOf = new Map(people.map((person) => [person.id, person.display_name ?? person.email]));

  const total = entries.filter((entry) => entry.status !== "cancelled").reduce((sum, entry) => sum + signedAmount(entry), 0);
  const paid = entries.filter((entry) => entry.status === "paid").reduce((sum, entry) => sum + signedAmount(entry), 0);

  const EntryRow = ({ entry }: { entry: PayrollEntry }) => (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink-900">
          {nameOf.get(entry.user_id) ?? "Former member"} · {entry.label ?? PAY_KIND_LABELS[entry.kind]}
        </p>
        <p className="text-xs text-text-primary/60">
          {PAY_KIND_LABELS[entry.kind]} · {periodLabel(entry.period)}
          {entry.pay_date ? ` · pay on ${entry.pay_date}` : ""}
          {entry.lead_id ? (
            <>
              {" · "}
              <Link href={`/admin/crm/leads/${entry.lead_id}`} className="underline">
                deal
              </Link>
            </>
          ) : null}
        </p>
        {entry.notes && <p className="mt-0.5 text-xs text-text-primary/60">{entry.notes}</p>}
      </div>
      <p className={`font-mono ${entry.kind === "deduction" ? "text-error" : "text-ink-900"}`}>
        {entry.kind === "deduction" ? "−" : ""}
        {formatMoney(Number(entry.amount), entry.currency)}
      </p>
      <span className={`rounded-card px-2 py-0.5 font-mono text-[11px] uppercase ${PAY_STATUS_TONES[entry.status]}`}>{PAY_STATUS_LABELS[entry.status]}</span>
      <div className="flex gap-1">
        {entry.status !== "paid" &&
          (["scheduled", "paid", "on_hold"] as const)
            .filter((status) => status !== entry.status)
            .map((status) => (
              <form key={status} action={setEntryStatus}>
                <input type="hidden" name="id" value={entry.id} />
                <input type="hidden" name="status" value={status} />
                <input type="hidden" name="period" value={period} />
                <button
                  type="submit"
                  className={`rounded-card border px-2 py-1 text-xs ${status === "paid" ? "border-success bg-success text-text-inverse" : "border-border hover:bg-canvas-warm"}`}
                >
                  {status === "paid" ? "Mark paid" : PAY_STATUS_LABELS[status]}
                </button>
              </form>
            ))}
        <form action={deleteEntry}>
          <input type="hidden" name="id" value={entry.id} />
          <input type="hidden" name="period" value={period} />
          <ConfirmSubmit message="Delete this pay entry?" label="✕" className="px-2 py-1 text-xs text-text-primary/50 hover:text-error" />
        </form>
      </div>
    </li>
  );

  return (
    <div>
      <PageHeader
        stamp="TEAM"
        title="Team pay"
        description="Salaries, stipends, commission, incentives and allowances. Everyone sees their own entries, status and expected date under Team workspace → My pay."
      />
      <Flash
        success={
          searchParams.generated
            ? `Added ${searchParams.generated} salary / stipend entr${searchParams.generated === "1" ? "y" : "ies"}.`
            : searchParams.saved
              ? "Saved."
              : null
        }
        error={searchParams.error ? "Check the person, month and amount." : null}
      />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link href={`?period=${shift(period, -1)}`} className="rounded-card border border-border bg-surface px-3 py-2 text-sm hover:bg-canvas-warm">
            ←
          </Link>
          <span className="min-w-[9rem] text-center font-display text-lg font-semibold text-ink-900">{periodLabel(period)}</span>
          <Link href={`?period=${shift(period, 1)}`} className="rounded-card border border-border bg-surface px-3 py-2 text-sm hover:bg-canvas-warm">
            →
          </Link>
        </div>
        <form action={generateSalaries}>
          <input type="hidden" name="period" value={period} />
          <SubmitButton pendingLabel="Adding…">Add {periodLabel(period)} salaries &amp; stipends</SubmitButton>
        </form>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-card border border-border bg-surface p-4">
          <p className="text-[11px] uppercase tracking-[0.16em] text-text-primary/60">Total this month</p>
          <p className="mt-1 font-display text-2xl font-semibold text-ink-900">{formatMoney(total, "INR")}</p>
        </div>
        <div className="rounded-card border border-border bg-surface p-4">
          <p className="text-[11px] uppercase tracking-[0.16em] text-text-primary/60">Paid</p>
          <p className="mt-1 font-display text-2xl font-semibold text-success">{formatMoney(paid, "INR")}</p>
        </div>
        <div className="rounded-card border border-border bg-surface p-4">
          <p className="text-[11px] uppercase tracking-[0.16em] text-text-primary/60">Still to pay</p>
          <p className="mt-1 font-display text-2xl font-semibold text-warning">{formatMoney(total - paid, "INR")}</p>
        </div>
      </div>

      <section className="rounded-card border border-border bg-surface">
        <h2 className="border-b border-border px-4 py-3 font-display text-lg font-semibold text-ink-900">{periodLabel(period)}</h2>
        {entries.length === 0 ? (
          <p className="px-4 py-6 text-sm text-text-primary/70">No entries yet. Add salaries with the button above, or add a payment below.</p>
        ) : (
          <ul className="divide-y divide-border">
            {entries.map((entry) => (
              <EntryRow key={entry.id} entry={entry} />
            ))}
          </ul>
        )}
      </section>

      {olderOpen.length > 0 && (
        <section className="mt-6 rounded-card border border-warning/40 bg-surface">
          <h2 className="border-b border-border px-4 py-3 font-display text-lg font-semibold text-ink-900">Still open from other months</h2>
          <ul className="divide-y divide-border">
            {olderOpen.map((entry) => (
              <EntryRow key={entry.id} entry={entry} />
            ))}
          </ul>
        </section>
      )}

      <section className="mt-6 rounded-card border border-border bg-surface p-4 sm:p-5">
        <h2 className="font-display text-lg font-semibold text-ink-900">Add a payment, incentive or allowance</h2>
        <form action={saveEntry} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input type="hidden" name="period" value={period} />
          <div>
            <label htmlFor="pe-user" className={LABEL}>
              Person
            </label>
            <select id="pe-user" name="user_id" required className={FIELD}>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.display_name ?? person.email}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="pe-kind" className={LABEL}>
              Type
            </label>
            <select id="pe-kind" name="kind" className={FIELD}>
              {PAY_KINDS.map((kind) => (
                <option key={kind.value} value={kind.value}>
                  {kind.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="pe-amount" className={LABEL}>
              Amount (₹)
            </label>
            <input id="pe-amount" name="amount" inputMode="decimal" required className={FIELD} />
          </div>
          <div>
            <label htmlFor="pe-status" className={LABEL}>
              Status
            </label>
            <select id="pe-status" name="status" defaultValue="scheduled" className={FIELD}>
              {PAY_STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="pe-label" className={LABEL}>
              Label
            </label>
            <input id="pe-label" name="label" className={FIELD} placeholder="e.g. Data allowance, Diwali bonus" />
          </div>
          <div>
            <label htmlFor="pe-date" className={LABEL}>
              Pay date
            </label>
            <input id="pe-date" name="pay_date" type="date" className={FIELD} />
          </div>
          <div>
            <label htmlFor="pe-ref" className={LABEL}>
              UPI / bank ref
            </label>
            <input id="pe-ref" name="reference" className={FIELD} />
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <label htmlFor="pe-notes" className={LABEL}>
              Note they will see
            </label>
            <textarea id="pe-notes" name="notes" rows={2} className={FIELD} placeholder="e.g. Includes ₹500 data allowance and incentive for 3 meetings booked." />
          </div>
          <div>
            <SubmitButton>Add entry</SubmitButton>
          </div>
        </form>
      </section>

      <section className="mt-6">
        <h2 className="font-display text-lg font-semibold text-ink-900">Pay setup</h2>
        <p className="mt-1 text-sm text-text-primary/70">
          Commission is added automatically as <strong>Pending</strong> when a deal owned by that person reaches &ldquo;Advance received&rdquo; (rate × deal
          value), and updates if the deal value changes.
        </p>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {people.map((person) => (
            <form key={person.id} action={savePaySetup} className="rounded-card border border-border bg-surface p-4">
              <input type="hidden" name="user_id" value={person.id} />
              <input type="hidden" name="period" value={period} />
              <p className="font-medium text-ink-900">
                {person.display_name ?? person.email}
                <span className="ml-2 text-xs font-normal text-text-primary/60">
                  {PAY_TYPE_LABELS[person.pay_type] ?? "Not set"}
                  {person.employment_type ? ` · ${person.employment_type}` : ""}
                </span>
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="col-span-2 sm:col-span-1">
                  <label htmlFor={`pt-${person.id}`} className={LABEL}>
                    Pay type
                  </label>
                  <select id={`pt-${person.id}`} name="pay_type" defaultValue={person.pay_type} className={FIELD}>
                    {PAY_TYPES.map((type) => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor={`pa-${person.id}`} className={LABEL}>
                    ₹ / month
                  </label>
                  <input id={`pa-${person.id}`} name="pay_amount" inputMode="decimal" defaultValue={person.pay_amount ?? ""} className={FIELD} />
                </div>
                <div>
                  <label htmlFor={`pc-${person.id}`} className={LABEL}>
                    Commission %
                  </label>
                  <input id={`pc-${person.id}`} name="commission_rate" inputMode="decimal" defaultValue={person.commission_rate ?? ""} className={FIELD} />
                </div>
                <div>
                  <label htmlFor={`pd-${person.id}`} className={LABEL}>
                    Pay day
                  </label>
                  <input id={`pd-${person.id}`} name="pay_day" type="number" min={1} max={31} defaultValue={person.pay_day ?? ""} className={FIELD} placeholder="5" />
                </div>
                <div className="col-span-2 sm:col-span-4">
                  <label htmlFor={`pn-${person.id}`} className={LABEL}>
                    Terms they will see
                  </label>
                  <input id={`pn-${person.id}`} name="pay_notes" defaultValue={person.pay_notes ?? ""} className={FIELD} placeholder="e.g. 10% of deal value once the client pays the advance; ₹500/month data allowance." />
                </div>
              </div>
              <div className="mt-3">
                <SubmitButton variant="ghost">Save pay setup</SubmitButton>
              </div>
            </form>
          ))}
        </div>
      </section>
    </div>
  );
}
