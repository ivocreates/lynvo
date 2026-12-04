import Link from "next/link";
import { createClient } from "@/lib/db/server";
import { requirePermission } from "@/lib/auth";
import { formatMoney } from "@/lib/admin/billing";
import { PROJECT_STAGES, PROJECT_STAGE_TONES } from "@/lib/company";
import CrmNav from "@/components/admin/crm-nav";
import { updateDeal } from "../deal-actions";

export const metadata = { title: "Deals & projects" };

type Deal = {
  id: string;
  company: string;
  contact_name: string | null;
  deal_value: number | null;
  advance_percent: number | null;
  project_stage: string | null;
  commission_amount: number | null;
  currency: string;
  owner_id: string | null;
  updated_at: string;
};

export default async function DealsPage() {
  await requirePermission("crm");
  const db = createClient();
  const [{ data }, { data: owners }] = await Promise.all([
    db
      .from("crm_leads")
      .select("id, company, contact_name, deal_value, advance_percent, project_stage, commission_amount, currency, owner_id, updated_at")
      .or("status.eq.won,project_stage.not.is.null")
      .order("updated_at", { ascending: false })
      .limit(300),
    db.from("profiles").select("id, display_name, email").neq("role", "client"),
  ]);
  const deals = (data ?? []) as Deal[];
  const nameOf = new Map(((owners ?? []) as { id: string; display_name: string | null; email: string }[]).map((owner) => [owner.id, owner.display_name ?? owner.email]));
  const groups = [{ value: "", label: "Won — stage not set" }, ...PROJECT_STAGES].map((stage) => ({
    ...stage,
    deals: deals.filter((deal) => (deal.project_stage ?? "") === stage.value),
  }));
  const active = deals.filter((deal) => deal.project_stage !== "cancelled");
  const pipelineValue = active.reduce((sum, deal) => sum + Number(deal.deal_value ?? 0), 0);
  const commission = active.reduce((sum, deal) => sum + Number(deal.commission_amount ?? 0), 0);

  return (
    <div>
      <p className="section-stamp">SALES</p>
      <h1 className="mt-1 font-display text-2xl font-semibold text-ink-900">Deals &amp; projects</h1>
      <p className="mt-1 max-w-2xl text-sm text-text-primary/70">
        Jobs that were landed, from advance payment to completion. When a deal reaches <strong>Advance received</strong>, the owner&apos;s commission is
        added to their pay automatically.
      </p>
      <div className="mt-4">
        <CrmNav active="deals" fab={false} />
      </div>

      <div className="mb-6 grid grid-cols-3 gap-3">
        {[
          ["Active deals", String(active.length)],
          ["Total value", formatMoney(pipelineValue, "INR")],
          ["Commission", formatMoney(commission, "INR")],
        ].map(([label, value]) => (
          <div key={label} className="rounded-card border border-border bg-surface p-3 sm:p-4">
            <p className="text-[11px] uppercase tracking-[0.16em] text-text-primary/60">{label}</p>
            <p className="mt-1 font-display text-lg font-semibold text-ink-900 sm:text-2xl">{value}</p>
          </div>
        ))}
      </div>

      <div className="space-y-6">
        {groups
          .filter((group) => group.deals.length > 0)
          .map((group) => (
            <section key={group.value || "unset"}>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink-900">
                {group.value ? <span className={`rounded-card border px-2 py-0.5 text-xs ${PROJECT_STAGE_TONES[group.value]}`}>{group.label}</span> : group.label}
                <span className="text-text-primary/50">{group.deals.length}</span>
              </h2>
              <ul className="space-y-2">
                {group.deals.map((deal) => (
                  <li key={deal.id} className="rounded-card border border-border bg-surface p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link href={`/admin/crm/leads/${deal.id}#deal`} className="min-w-0 font-medium text-ink-900 underline-offset-4 hover:underline">
                        {deal.company}
                      </Link>
                      <span className="font-mono text-ink-900">{deal.deal_value ? formatMoney(Number(deal.deal_value), deal.currency) : "value not set"}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-text-primary/60">
                      {deal.owner_id ? nameOf.get(deal.owner_id) ?? "—" : "No owner"}
                      {deal.advance_percent ? ` · ${deal.advance_percent}% advance` : ""}
                      {deal.commission_amount ? ` · commission ${formatMoney(Number(deal.commission_amount), deal.currency)}` : ""}
                    </p>
                    <form action={updateDeal} className="mt-2 flex flex-wrap gap-1">
                      <input type="hidden" name="id" value={deal.id} />
                      <input type="hidden" name="deal_value" value={deal.deal_value ?? ""} />
                      <input type="hidden" name="advance_percent" value={deal.advance_percent ?? ""} />
                      {PROJECT_STAGES.filter((stage) => stage.value !== deal.project_stage).map((stage) => (
                        <button key={stage.value} type="submit" name="project_stage" value={stage.value} className="rounded-card border border-border px-2 py-1 text-xs hover:bg-canvas-warm">
                          → {stage.label}
                        </button>
                      ))}
                    </form>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        {deals.length === 0 && (
          <p className="rounded-card border border-dashed border-border p-8 text-center text-sm text-text-primary/70">No won deals yet. Mark a lead won to see it here.</p>
        )}
      </div>
    </div>
  );
}
