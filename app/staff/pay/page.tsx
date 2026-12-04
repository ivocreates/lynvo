import { createAdminClient, createClient } from "@/lib/db/server";
import { can, requireTeamMember } from "@/lib/auth";
import { formatMoney } from "@/lib/admin/billing";
import {
  PAY_KIND_LABELS,
  PAY_STATUS_LABELS,
  PAY_STATUS_TONES,
  PAY_TYPE_LABELS,
  PROJECT_STAGE_LABELS,
  PROJECT_STAGE_TONES,
  periodLabel,
  signedAmount,
  type PayrollEntry,
} from "@/lib/company";

export const metadata = { title: "My pay" };

export default async function MyPayPage() {
  const profile = await requireTeamMember();
  const isSales = await can(profile, "crm");

  const db = createClient();
  const [{ data: setup }, { data: entryRows }, { data: dealRows }] = await Promise.all([
    // Own row only; pay columns are read with the system client and never another person's.
    createAdminClient().from("profiles").select("pay_type, pay_amount, commission_rate, pay_day, pay_notes").eq("id", profile.id).maybeSingle(),
    db.from("payroll_entries").select("*").eq("user_id", profile.id).neq("status", "cancelled").order("period", { ascending: false }).limit(200),
    isSales
      ? db
          .from("crm_leads")
          .select("id, company, deal_value, project_stage, commission_amount, currency, status")
          .eq("owner_id", profile.id)
          .or("status.eq.won,project_stage.not.is.null")
          .order("updated_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] }),
  ]);

  const pay = (setup ?? {}) as { pay_type?: string; pay_amount?: number | null; commission_rate?: number | null; pay_day?: number | null; pay_notes?: string | null };
  const entries = (entryRows ?? []) as PayrollEntry[];
  const deals = (dealRows ?? []) as { id: string; company: string; deal_value: number | null; project_stage: string | null; commission_amount: number | null; currency: string }[];
  const upcoming = entries
    .filter((entry) => entry.status === "scheduled" || entry.status === "pending")
    .sort((a, b) => (a.pay_date ?? "9999").localeCompare(b.pay_date ?? "9999"));
  const next = upcoming[0];
  const year = new Date().getFullYear().toString();
  const paidThisYear = entries.filter((entry) => entry.status === "paid" && entry.period.startsWith(year)).reduce((sum, entry) => sum + signedAmount(entry), 0);
  const commissionThisYear = entries.filter((entry) => entry.kind === "commission" && entry.period.startsWith(year)).reduce((sum, entry) => sum + Number(entry.amount), 0);
  const pending = upcoming.reduce((sum, entry) => sum + signedAmount(entry), 0);
  const byPeriod = new Map<string, PayrollEntry[]>();
  for (const entry of entries) byPeriod.set(entry.period, [...(byPeriod.get(entry.period) ?? []), entry]);
  const showCommission = isSales || ["commission", "salary_commission"].includes(pay.pay_type ?? "");

  return (
    <div className="mx-auto max-w-3xl">
      <p className="section-stamp">MY PAY</p>
      <h1 className="mt-2 font-display text-2xl font-semibold text-ink-900 sm:text-3xl">Pay &amp; earnings</h1>

      <div className="mt-6 rounded-card bg-ink-900 p-5 text-text-inverse">
        <p className="text-[11px] uppercase tracking-[0.18em] text-text-inverse/60">Next payment</p>
        {next ? (
          <>
            <p className="mt-1 font-display text-3xl font-semibold">{formatMoney(signedAmount(next), next.currency)}</p>
            <p className="mt-1 text-sm text-text-inverse/80">
              {next.label ?? PAY_KIND_LABELS[next.kind]} · {next.pay_date ? `expected ${new Date(`${next.pay_date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" })}` : "date to be confirmed"} ·{" "}
              {PAY_STATUS_LABELS[next.status]}
            </p>
          </>
        ) : (
          <p className="mt-1 text-sm text-text-inverse/80">Nothing scheduled right now.</p>
        )}
      </div>

      <div className={`mt-4 grid gap-3 ${showCommission ? "grid-cols-3" : "grid-cols-2"}`}>
        <div className="rounded-card border border-border bg-surface p-4">
          <p className="text-[11px] uppercase tracking-[0.16em] text-text-primary/60">Paid in {year}</p>
          <p className="mt-1 font-display text-xl font-semibold text-ink-900">{formatMoney(paidThisYear, "INR")}</p>
        </div>
        <div className="rounded-card border border-border bg-surface p-4">
          <p className="text-[11px] uppercase tracking-[0.16em] text-text-primary/60">Coming up</p>
          <p className="mt-1 font-display text-xl font-semibold text-ink-900">{formatMoney(pending, "INR")}</p>
        </div>
        {showCommission && (
          <div className="rounded-card border border-border bg-surface p-4">
            <p className="text-[11px] uppercase tracking-[0.16em] text-text-primary/60">Commission {year}</p>
            <p className="mt-1 font-display text-xl font-semibold text-success">{formatMoney(commissionThisYear, "INR")}</p>
          </div>
        )}
      </div>

      <section className="mt-6 rounded-card border border-border bg-surface p-4 text-sm sm:p-5">
        <p className="section-stamp">MY TERMS</p>
        <p className="mt-2 text-ink-900">
          {PAY_TYPE_LABELS[pay.pay_type ?? "none"] ?? "Not set"}
          {pay.pay_amount ? ` · ${formatMoney(Number(pay.pay_amount), "INR")} / month` : ""}
          {pay.commission_rate ? ` · ${pay.commission_rate}% commission` : ""}
          {pay.pay_day ? ` · paid around the ${pay.pay_day}${[1, 21, 31].includes(pay.pay_day) ? "st" : [2, 22].includes(pay.pay_day) ? "nd" : [3, 23].includes(pay.pay_day) ? "rd" : "th"}` : ""}
        </p>
        {pay.pay_notes && <p className="mt-1 text-text-primary/75">{pay.pay_notes}</p>}
        {(!pay.pay_type || pay.pay_type === "none") && <p className="mt-1 text-text-primary/60">Your pay terms haven&apos;t been added yet. Ask a partner.</p>}
      </section>

      {showCommission && deals.length > 0 && (
        <section className="mt-6">
          <p className="section-stamp">MY DEALS</p>
          <ul className="mt-3 space-y-2">
            {deals.map((deal) => (
              <li key={deal.id} className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border bg-surface px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-ink-900">{deal.company}</p>
                  <p className="text-xs text-text-primary/60">{deal.deal_value ? `Deal ${formatMoney(Number(deal.deal_value), deal.currency)}` : "Deal value not set yet"}</p>
                </div>
                <div className="flex items-center gap-2">
                  {deal.project_stage && (
                    <span className={`rounded-card border px-2 py-0.5 text-xs ${PROJECT_STAGE_TONES[deal.project_stage]}`}>{PROJECT_STAGE_LABELS[deal.project_stage]}</span>
                  )}
                  <span className="font-mono text-sm text-success">
                    {deal.commission_amount ? formatMoney(Number(deal.commission_amount), deal.currency) : pay.commission_rate && deal.deal_value ? `~${formatMoney((Number(deal.deal_value) * Number(pay.commission_rate)) / 100, deal.currency)}` : "—"}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-text-primary/60">Commission is added to your pay once the client pays the advance. &ldquo;~&rdquo; is an estimate before that.</p>
        </section>
      )}

      <section className="mt-8">
        <p className="section-stamp">HISTORY</p>
        {entries.length === 0 ? (
          <p className="mt-3 rounded-card border border-dashed border-border p-8 text-center text-sm text-text-primary/70">No pay records yet.</p>
        ) : (
          <div className="mt-3 space-y-4">
            {[...byPeriod.entries()].map(([period, list]) => (
              <div key={period} className="rounded-card border border-border bg-surface">
                <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
                  <p className="font-medium text-ink-900">{periodLabel(period)}</p>
                  <p className="font-mono text-sm text-ink-900">{formatMoney(list.reduce((sum, entry) => sum + signedAmount(entry), 0), "INR")}</p>
                </div>
                <ul className="divide-y divide-border">
                  {list.map((entry) => (
                    <li key={entry.id} className="px-4 py-3 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-ink-900">{entry.label ?? PAY_KIND_LABELS[entry.kind]}</p>
                          <p className="text-xs text-text-primary/60">
                            {PAY_KIND_LABELS[entry.kind]}
                            {entry.status === "paid" && entry.paid_at
                              ? ` · paid ${new Date(entry.paid_at).toLocaleDateString("en-IN")}`
                              : entry.pay_date
                                ? ` · expected ${entry.pay_date}`
                                : ""}
                            {entry.reference ? ` · ref ${entry.reference}` : ""}
                          </p>
                          {entry.notes && <p className="mt-1 text-xs text-text-primary/70">{entry.notes}</p>}
                        </div>
                        <div className="shrink-0 text-right">
                          <p className={`font-mono ${entry.kind === "deduction" ? "text-error" : "text-ink-900"}`}>
                            {entry.kind === "deduction" ? "−" : ""}
                            {formatMoney(Number(entry.amount), entry.currency)}
                          </p>
                          <span className={`mt-1 inline-block rounded-card px-1.5 py-0.5 font-mono text-[10px] uppercase ${PAY_STATUS_TONES[entry.status]}`}>{PAY_STATUS_LABELS[entry.status]}</span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
