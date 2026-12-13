import Link from "next/link";
import { can, hasRole, requirePermission } from "@/lib/auth";
import { RECEIVABLE_STATUSES, addDays, cycleLabel, formatMoney, todayIso } from "@/lib/admin/billing";
import { runRemindersNow } from "./billing-actions";
import { createClient } from "@/lib/db/server";
import PageHeader from "@/components/admin/page-header";
import { ENGAGEMENT_LABELS, ENGAGEMENT_STYLES, type Client, type Engagement } from "@/lib/clients";
import { createClientRecord } from "./actions";

const FIELD_CLASS =
  "mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm focus:border-brand-700 focus:outline-none";
const LABEL_CLASS = "block text-xs uppercase tracking-[0.18em] text-text-primary/60";

const STATUS_STYLES: Record<string, string> = {
  active: "bg-success/10 text-success",
  paused: "bg-sand-400/25 text-clay-500",
  archived: "bg-border/50 text-text-primary/60",
};

type Money = Map<string, number>;
const add = (map: Money, currency: string, amount: number) => map.set(currency, (map.get(currency) ?? 0) + amount);
const show = (map: Money | undefined) => (map && map.size ? [...map.entries()].map(([currency, amount]) => formatMoney(amount, currency)).join(" + ") : "");

const VIEWS = [
  { key: "", label: "All" },
  { key: "owes", label: "Owe money" },
  { key: "overdue", label: "Overdue" },
  { key: "maintenance", label: "On maintenance" },
  { key: "free", label: "In free period" },
] as const;

export default async function ClientsPage({ searchParams }: { searchParams: { archived?: string; deleted?: string; view?: string; q?: string; ran?: string } }) {
  const profile = await requirePermission("clients.manage");
  const seeMoney = await can(profile, "billing.manage");
  const today = todayIso();

  const db = createClient();
  const [{ data: clientRows }, { data: engagementRows }, { data: openRows }, { data: planRows }] = await Promise.all([
    searchParams.archived
      ? db.from("clients").select("*").eq("status", "archived").order("created_at", { ascending: false })
      : db.from("clients").select("*").neq("status", "archived").order("created_at", { ascending: false }),
    db.from("client_engagements").select("id, client_id, title, status, progress"),
    seeMoney
      ? db.from("billing_documents").select("client_id, currency, balance_due, due_date, status").eq("doc_type", "invoice").in("status", RECEIVABLE_STATUSES).gt("balance_due", 0)
      : Promise.resolve({ data: [] }),
    seeMoney ? db.from("client_subscriptions").select("client_id, name, amount, currency, cycle, next_invoice_on, free_until, status").eq("status", "active") : Promise.resolve({ data: [] }),
  ]);

  const owed = new Map<string, Money>();
  const overdue = new Map<string, Money>();
  for (const doc of (openRows ?? []) as { client_id: string | null; currency: string; balance_due: number; due_date: string | null }[]) {
    if (!doc.client_id) continue;
    add(owed.get(doc.client_id) ?? owed.set(doc.client_id, new Map()).get(doc.client_id)!, doc.currency, Number(doc.balance_due));
    if (doc.due_date && doc.due_date < today) add(overdue.get(doc.client_id) ?? overdue.set(doc.client_id, new Map()).get(doc.client_id)!, doc.currency, Number(doc.balance_due));
  }
  type Plan = { client_id: string; name: string; amount: number; currency: string; cycle: string; next_invoice_on: string | null; free_until: string | null };
  const plans = new Map<string, Plan[]>();
  for (const plan of (planRows ?? []) as Plan[]) plans.set(plan.client_id, [...(plans.get(plan.client_id) ?? []), plan]);
  const totalOwed: Money = new Map();
  const totalOverdue: Money = new Map();
  for (const map of owed.values()) for (const [currency, amount] of map) add(totalOwed, currency, amount);
  for (const map of overdue.values()) for (const [currency, amount] of map) add(totalOverdue, currency, amount);
  const dueSoon = [...plans.values()].flat().filter((plan) => plan.next_invoice_on && plan.next_invoice_on <= addDays(today, 14));

  const term = (searchParams.q ?? "").trim().toLowerCase();
  const clients = ((clientRows ?? []) as Client[]).filter((client) => {
    if (term && ![client.name, client.contact_name, client.email].some((value) => String(value ?? "").toLowerCase().includes(term))) return false;
    switch (searchParams.view) {
      case "owes":
        return owed.has(client.id);
      case "overdue":
        return overdue.has(client.id);
      case "maintenance":
        return plans.has(client.id);
      case "free":
        return (plans.get(client.id) ?? []).some((plan) => plan.free_until && plan.free_until >= today);
      default:
        return true;
    }
  });
  const engagements = (engagementRows ?? []) as Engagement[];

  return (
    <div>
      <PageHeader
        stamp="CLIENTS"
        title="Clients"
        description="Every client, what they owe, and when their maintenance is next billed."
      />
      {searchParams.ran && <p className="mb-4 rounded-card border border-success/40 bg-success/10 px-4 py-2 text-sm text-success">{searchParams.ran}</p>}
      {seeMoney && (
        <div className="mb-6 grid gap-3 sm:grid-cols-4">
          <div className="archive-card p-4">
            <p className="section-stamp">CLIENTS</p>
            <p className="mt-1 font-display text-2xl font-semibold text-ink-900">{(clientRows ?? []).length}</p>
          </div>
          <div className="archive-card p-4">
            <p className="section-stamp">OUTSTANDING</p>
            <p className="mt-1 font-display text-xl font-semibold text-ink-900">{show(totalOwed) || formatMoney(0, "INR")}</p>
          </div>
          <div className="archive-card p-4">
            <p className="section-stamp">OVERDUE</p>
            <p className={`mt-1 font-display text-xl font-semibold ${totalOverdue.size ? "text-error" : "text-ink-900"}`}>{show(totalOverdue) || formatMoney(0, "INR")}</p>
          </div>
          <div className="archive-card p-4">
            <p className="section-stamp">MAINTENANCE DUE IN 14 DAYS</p>
            <p className="mt-1 font-display text-2xl font-semibold text-ink-900">{dueSoon.length}</p>
          </div>
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {VIEWS.map((view) => (
          <Link
            key={view.key}
            href={view.key ? `/admin/clients?view=${view.key}` : "/admin/clients"}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${(searchParams.view ?? "") === view.key ? "border-ink-900 bg-ink-900 text-white" : "border-border bg-surface hover:border-ink-900"}`}
          >
            {view.label}
          </Link>
        ))}
        <form method="get" className="ml-auto flex gap-2">
          {searchParams.view && <input type="hidden" name="view" value={searchParams.view} />}
          <input name="q" defaultValue={searchParams.q ?? ""} placeholder="Search clients" className="rounded-card border border-border bg-surface px-3 py-1.5 text-sm" />
        </form>
        {seeMoney && (
          <Link href="/admin/billing/messages" className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
            Reminder messages
          </Link>
        )}
        {hasRole(profile, "admin") && (
          <form action={runRemindersNow}>
            <button type="submit" className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm" title="Normally runs by itself every morning at 9:00">
              Run today&apos;s reminders now
            </button>
          </form>
        )}
      </div>
      {searchParams.deleted && (
        <p className="mb-4 rounded-card border border-success/40 bg-success/10 px-4 py-2 text-sm text-success">
          Client deleted. Their invoices and payments are kept in billing.
        </p>
      )}
      <p className="mb-6 text-sm">
        {searchParams.archived ? (
          <Link href="/admin/clients" className="text-brand-700 underline">
            ← Back to active clients
          </Link>
        ) : (
          <Link href="/admin/clients?archived=1" className="text-brand-700 underline">
            Show archived clients
          </Link>
        )}
      </p>

      <form action={createClientRecord} className="mb-8 rounded-card border border-border bg-surface p-5">
        <p className="section-stamp mb-3">NEW CLIENT</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="name" className={LABEL_CLASS}>
              Company
            </label>
            <input id="name" name="name" required className={FIELD_CLASS} />
          </div>
          <div>
            <label htmlFor="contact_name" className={LABEL_CLASS}>
              Contact
            </label>
            <input id="contact_name" name="contact_name" className={FIELD_CLASS} />
          </div>
          <div>
            <label htmlFor="email" className={LABEL_CLASS}>
              Email
            </label>
            <input id="email" name="email" type="email" className={FIELD_CLASS} />
          </div>
          <div>
            <label htmlFor="phone" className={LABEL_CLASS}>
              Phone
            </label>
            <input id="phone" name="phone" className={FIELD_CLASS} />
          </div>
        </div>
        <button
          type="submit"
          className="mt-4 rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900"
        >
          Add client
        </button>
      </form>

      {clients.length === 0 ? (
        <div className="rounded-card border border-dashed border-border p-10 text-center text-sm text-text-primary/70">
          No clients yet.
        </div>
      ) : (
        <ul className="space-y-3">
          {clients.map((client) => {
            const theirs = engagements.filter((engagement) => engagement.client_id === client.id);
            const active = theirs.filter(
              (engagement) => !["delivered", "cancelled"].includes(engagement.status)
            );

            return (
              <li key={client.id} className="rounded-card border border-border bg-surface p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/admin/clients/${client.id}`}
                      className="font-display font-semibold text-ink-900 hover:text-brand-700"
                    >
                      {client.name}
                    </Link>
                    <p className="mt-1 text-xs text-text-primary/60">
                      {[client.contact_name, client.email].filter(Boolean).join(" · ") || "No contact yet"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {owed.has(client.id) && (
                      <Link href={`/admin/clients/${client.id}/account`} className={`rounded-card px-2 py-1 font-medium ${overdue.has(client.id) ? "bg-error/10 text-error" : "bg-warning/10 text-warning"}`}>
                        {overdue.has(client.id) ? `Overdue ${show(overdue.get(client.id))}` : `Owes ${show(owed.get(client.id))}`}
                      </Link>
                    )}
                    {(plans.get(client.id) ?? []).map((plan) => (
                      <span key={plan.name} className="rounded-card bg-border/40 px-2 py-1 text-text-primary/70" title={plan.name}>
                        {plan.free_until && plan.free_until >= today
                          ? `Free maintenance till ${plan.free_until}`
                          : `${cycleLabel(plan.cycle)} ${formatMoney(Number(plan.amount), plan.currency)} · next ${plan.next_invoice_on ?? "—"}`}
                      </span>
                    ))}
                    <span className="text-text-primary/60">
                      {theirs.length} engagement{theirs.length === 1 ? "" : "s"}
                      {active.length > 0 ? ` · ${active.length} active` : ""}
                    </span>
                    <span
                      className={`rounded-card px-2 py-1 font-mono uppercase ${STATUS_STYLES[client.status] ?? ""}`}
                    >
                      {client.status}
                    </span>
                  </div>
                </div>

                {active.length > 0 && (
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {active.map((engagement) => (
                      <li
                        key={engagement.id}
                        className={`rounded-card px-2 py-1 text-xs ${ENGAGEMENT_STYLES[engagement.status]}`}
                      >
                        {engagement.title} · {ENGAGEMENT_LABELS[engagement.status]} · {engagement.progress}%
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
