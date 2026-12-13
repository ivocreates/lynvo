import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/db/server";
import { can, requirePermission } from "@/lib/auth";
import {
  INVOICE_KIND_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  RECEIVABLE_STATUSES,
  cycleLabel,
  effectiveStatus,
  formatMoney,
  todayIso,
  type InvoiceKind,
} from "@/lib/admin/billing";
import PageHeader from "@/components/admin/page-header";
import ClientTabs from "@/components/admin/client-tabs";
import StatusBadge from "@/components/admin/status-badge";
import Flash, { errorText } from "@/components/admin/flash";
import SubscriptionForm, { type SubscriptionRecord } from "@/components/admin/subscription-form";
import { invoiceSubscription } from "../../../billing/actions";
import { saveClientPaymentPrefs, sendClientReminder } from "../../billing-actions";
import { NOTIFY_CHANNELS, parseList } from "@/lib/client-messages";
import SubmitButton from "@/components/admin/submit-button";

type Notification = { id: string; kind: string; channel: string; recipient: string | null; status: string; error: string | null; created_at: string; document_id: string | null };

const KIND_LABELS: Record<string, string> = {
  invoice_issued: "New invoice",
  due_soon: "Due in 3 days",
  due_today: "Due today",
  overdue_3: "3 days overdue",
  overdue_10: "10 days overdue",
  overdue_30: "30 days overdue",
  free_ending: "Free maintenance ending",
  payment_received: "Payment thank-you",
  manual: "Manual reminder",
};

type Doc = {
  id: string;
  doc_type: "quote" | "invoice";
  number: string;
  status: string;
  issue_date: string;
  due_date: string | null;
  currency: string;
  total: number;
  balance_due: number | null;
  invoice_kind: InvoiceKind | null;
  source_quote_id: string | null;
};

type Payment = { id: string; amount: number; currency: string; paid_on: string; method: string; reference: string | null; document_id: string };

type Purchase = { name: string; category: string | null; quantity: number; line_total: number; document_id: string };

function money(rows: { currency: string; amount: number }[]) {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.currency, (totals.get(row.currency) ?? 0) + row.amount);
  if (totals.size === 0) return formatMoney(0, "INR");
  return [...totals.entries()].map(([currency, amount]) => formatMoney(amount, currency)).join(" + ");
}

const BUTTON_PRIMARY = "rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900";

export default async function ClientAccountPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { saved?: string; error?: string; reminded?: string };
}) {
  const profile = await requirePermission("clients.manage");
  const billing = await can(profile, "billing.manage");

  const db = createClient();
  const { data: clientRow } = await db
    .from("clients")
    .select("id, name, contact_name, email, phone, payment_methods, preferred_payment, notify_channels, reminders_paused")
    .eq("id", params.id)
    .maybeSingle();
  if (!clientRow) notFound();
  const client = clientRow as {
    id: string;
    name: string;
    contact_name: string | null;
    email: string | null;
    phone: string | null;
    payment_methods: unknown;
    preferred_payment: string | null;
    notify_channels: unknown;
    reminders_paused: boolean;
  };
  const allowed = parseList(client.payment_methods, ["bank_transfer", "upi"]);
  const channels = parseList(client.notify_channels, ["email"]);
  const today = todayIso();

  const [{ data: docRows }, { data: paymentRows }, { data: subscriptionRows }, { data: notificationRows }] = await Promise.all([
    db
      .from("billing_documents")
      .select("id, doc_type, number, status, issue_date, due_date, currency, total, balance_due, invoice_kind, source_quote_id")
      .eq("client_id", params.id)
      .order("issue_date", { ascending: false }),
    db
      .from("billing_payments")
      .select("id, amount, currency, paid_on, method, reference, document_id")
      .eq("client_id", params.id)
      .order("paid_on", { ascending: false }),
    db.from("client_subscriptions").select("*").eq("client_id", params.id).order("status"),
    db.from("client_notifications").select("id, kind, channel, recipient, status, error, created_at, document_id").eq("client_id", params.id).order("created_at", { ascending: false }).limit(30),
  ]);
  const notifications = (notificationRows ?? []) as Notification[];

  const docs = (docRows ?? []) as Doc[];
  const payments = (paymentRows ?? []) as Payment[];
  const subscriptions = (subscriptionRows ?? []) as SubscriptionRecord[];
  const invoices = docs.filter((doc) => doc.doc_type === "invoice" && doc.status !== "cancelled" && doc.status !== "draft");
  const quotes = docs.filter((doc) => doc.doc_type === "quote");
  const outstanding = invoices.filter((doc) => RECEIVABLE_STATUSES.includes(doc.status) && Number(doc.balance_due ?? doc.total) > 0);
  const numberById = new Map(docs.map((doc) => [doc.id, doc.number]));

  // What the client has actually bought: line items of issued, non-cancelled invoices.
  const invoiceIds = invoices.map((doc) => doc.id);
  const { data: purchaseRows } =
    invoiceIds.length > 0
      ? await db
          .from("billing_document_items")
          .select("name, category, quantity, line_total, document_id")
          .in("document_id", invoiceIds)
      : { data: [] };
  const purchases = (purchaseRows ?? []) as Purchase[];
  const currencyById = new Map(docs.map((doc) => [doc.id, doc.currency]));

  const cards = [
    { label: "Accepted quotes", value: money(quotes.filter((q) => q.status === "accepted").map((q) => ({ currency: q.currency, amount: Number(q.total) }))) },
    { label: "Invoiced", value: money(invoices.map((doc) => ({ currency: doc.currency, amount: Number(doc.total) }))) },
    { label: "Received", value: money(payments.map((p) => ({ currency: p.currency, amount: Number(p.amount) }))), tone: "text-success" },
    {
      label: "Outstanding",
      value: money(outstanding.map((doc) => ({ currency: doc.currency, amount: Number(doc.balance_due ?? doc.total) }))),
      tone: outstanding.length > 0 ? "text-error" : "text-ink-900",
    },
  ];

  return (
    <div>
      <PageHeader
        stamp="CLIENT ACCOUNT"
        title={client.name}
        description={[client.contact_name, client.email, client.phone].filter(Boolean).join(" · ") || "Billing history and plans."}
      />
      <ClientTabs clientId={client.id} active="account" />
      <Flash
        success={searchParams.reminded ? `Reminder sent by ${searchParams.reminded}.` : searchParams.saved ? "Saved." : null}
        error={errorText(searchParams.error)}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="archive-card p-5">
            <p className="section-stamp">{card.label.toUpperCase()}</p>
            <p className={`mt-2 font-display text-xl font-semibold ${card.tone ?? "text-ink-900"}`}>{card.value}</p>
          </div>
        ))}
      </div>

      {billing && (
        <div className="mb-8 flex flex-wrap gap-3">
          <Link href={`/admin/billing/new?type=quote&client=${client.id}`} className={BUTTON_PRIMARY}>
            New quote
          </Link>
          <Link href={`/admin/billing/new?type=invoice&client=${client.id}`} className={BUTTON_PRIMARY}>
            New invoice
          </Link>
          <Link href={`/admin/legal/new?client=${client.id}`} className="rounded-card border border-border px-4 py-2 text-sm font-medium text-ink-900 hover:bg-canvas-warm">
            New agreement
          </Link>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <section className="rounded-card border border-border bg-surface p-5">
            <h2 className="font-display text-lg font-semibold text-ink-900">Quotes &amp; invoices</h2>
            {docs.length === 0 ? (
              <p className="mt-3 text-sm text-text-primary/70">Nothing billed yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead className="border-b border-border text-text-primary/60">
                  <tr>
                    <th className="py-2 pr-2 font-medium">Document</th>
                    <th className="py-2 pr-2 font-medium">Issued</th>
                    <th className="py-2 pr-2 font-medium">Due</th>
                    <th className="py-2 pr-2 font-medium">Status</th>
                    <th className="py-2 pr-2 text-right font-medium">Total</th>
                    <th className="py-2 text-right font-medium">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {docs.map((doc) => (
                    <tr key={doc.id} className="border-b border-border last:border-0">
                      <td className="py-2 pr-2">
                        <Link href={`/admin/billing/${doc.id}`} className="font-medium text-ink-900 hover:underline">
                          {doc.number}
                        </Link>
                        <span className="block text-xs text-text-primary/60">
                          {doc.doc_type === "quote" ? "Quote" : INVOICE_KIND_LABELS[doc.invoice_kind ?? "standard"]}
                          {doc.source_quote_id && numberById.get(doc.source_quote_id) ? ` · from ${numberById.get(doc.source_quote_id)}` : ""}
                        </span>
                      </td>
                      <td className="py-2 pr-2">{doc.issue_date}</td>
                      <td className={`py-2 pr-2 ${doc.doc_type === "invoice" && doc.due_date && doc.due_date < today && Number(doc.balance_due ?? 0) > 0 && RECEIVABLE_STATUSES.includes(doc.status) ? "font-medium text-error" : ""}`}>
                        {doc.doc_type === "invoice" ? doc.due_date ?? "—" : "—"}
                      </td>
                      <td className="py-2 pr-2"><StatusBadge status={effectiveStatus(doc)} /></td>
                      <td className="py-2 pr-2 text-right">{formatMoney(Number(doc.total), doc.currency)}</td>
                      <td className="py-2 text-right font-medium">
                        {doc.doc_type === "invoice" && !["draft", "cancelled"].includes(doc.status)
                          ? formatMoney(Math.max(0, Number(doc.balance_due ?? 0)), doc.currency)
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </section>

          <section className="rounded-card border border-border bg-surface p-5">
            <h2 className="font-display text-lg font-semibold text-ink-900">Purchases</h2>
            <p className="mt-1 text-xs text-text-primary/60">Everything on issued invoices.</p>
            {purchases.length === 0 ? (
              <p className="mt-3 text-sm text-text-primary/70">No purchases yet.</p>
            ) : (
              <ul className="mt-4 divide-y divide-border">
                {purchases.map((item, index) => (
                  <li key={`${item.document_id}-${index}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span>
                      <span className="text-ink-900">{item.name}</span>
                      <span className="block text-xs text-text-primary/60">
                        {item.category ?? "Other"} · {numberById.get(item.document_id)}
                      </span>
                    </span>
                    <span className="text-ink-900">{formatMoney(Number(item.line_total), currencyById.get(item.document_id) ?? "INR")}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-card border border-border bg-surface p-5">
            <h2 className="font-display text-lg font-semibold text-ink-900">Send a reminder</h2>
            {outstanding.length === 0 ? (
              <p className="mt-2 text-sm text-text-primary/70">Nothing outstanding. Reminders go out automatically when an invoice is due{client.reminders_paused ? " (paused for this client)" : ""}.</p>
            ) : (
              <form key={channels.join(",")} action={sendClientReminder} className="mt-3 space-y-3 text-sm">
                <input type="hidden" name="client_id" value={client.id} />
                <select name="document_id" defaultValue={outstanding[outstanding.length - 1]?.id} className="w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm" aria-label="Invoice">
                  {outstanding.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.number} · {formatMoney(Number(doc.balance_due ?? doc.total), doc.currency)} · due {doc.due_date ?? "—"}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap gap-3">
                  {NOTIFY_CHANNELS.map((channel) => (
                    <label key={channel.value} className="flex items-center gap-1.5">
                      <input type="checkbox" name="channels" value={channel.value} defaultChecked={channels.includes(channel.value)} className="accent-brand-700" />
                      {channel.label}
                    </label>
                  ))}
                </div>
                <SubmitButton pendingLabel="Sending...">Send reminder now</SubmitButton>
                <p className="text-[11px] text-text-primary/50">
                  Uses the &ldquo;Manual reminder&rdquo; text from <Link href="/admin/billing/messages" className="underline">Client messages</Link>.
                </p>
              </form>
            )}
          </section>

          <section className="rounded-card border border-border bg-surface p-5">
            <h2 className="font-display text-lg font-semibold text-ink-900">How they pay &amp; hear from us</h2>
            <form key={[...allowed, client.preferred_payment, ...channels, client.reminders_paused].join(",")} action={saveClientPaymentPrefs} className="mt-3 space-y-4 text-sm">
              <input type="hidden" name="client_id" value={client.id} />
              <fieldset>
                <legend className="text-xs uppercase tracking-[0.14em] text-text-primary/60">Allowed to pay by</legend>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {PAYMENT_METHODS.filter((method) => method.value !== "other").map((method) => (
                    <label key={method.value} className="flex items-center gap-1.5">
                      <input type="checkbox" name="payment_methods" value={method.value} defaultChecked={allowed.includes(method.value)} className="accent-brand-700" />
                      {method.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="block text-xs uppercase tracking-[0.14em] text-text-primary/60">
                Preferred
                <select name="preferred_payment" defaultValue={client.preferred_payment ?? ""} className="mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm normal-case tracking-normal">
                  <option value="">No preference</option>
                  {PAYMENT_METHODS.filter((method) => method.value !== "other").map((method) => (
                    <option key={method.value} value={method.value}>{method.label}</option>
                  ))}
                </select>
              </label>
              <fieldset>
                <legend className="text-xs uppercase tracking-[0.14em] text-text-primary/60">Send invoices &amp; reminders by</legend>
                <div className="mt-2 flex flex-wrap gap-3">
                  {NOTIFY_CHANNELS.map((channel) => (
                    <label key={channel.value} className="flex items-center gap-1.5">
                      <input type="checkbox" name="notify_channels" value={channel.value} defaultChecked={channels.includes(channel.value)} className="accent-brand-700" />
                      {channel.label}
                    </label>
                  ))}
                </div>
                {!client.phone && <p className="mt-1 text-[11px] text-warning">Add a phone number on the client for WhatsApp and SMS.</p>}
              </fieldset>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="reminders_paused" defaultChecked={Boolean(client.reminders_paused)} className="accent-brand-700" />
                Pause automatic reminders for this client
              </label>
              <SubmitButton>Save</SubmitButton>
            </form>
          </section>

          <section className="rounded-card border border-border bg-surface p-5">
            <h2 className="font-display text-lg font-semibold text-ink-900">Messages sent</h2>
            {notifications.length === 0 ? (
              <p className="mt-2 text-sm text-text-primary/70">No reminders or notices yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border text-sm">
                {notifications.map((entry) => (
                  <li key={entry.id} className="py-2">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-ink-900">
                        {KIND_LABELS[entry.kind] ?? entry.kind} · {entry.channel}
                        {entry.document_id && numberById.get(entry.document_id) ? ` · ${numberById.get(entry.document_id)}` : ""}
                      </span>
                      <span className={`text-xs ${entry.status === "sent" ? "text-success" : entry.status === "failed" ? "text-error" : "text-text-primary/50"}`}>{entry.status}</span>
                    </span>
                    <span className="block text-xs text-text-primary/60">
                      {new Date(entry.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}
                      {entry.error ? ` · ${entry.error}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-card border border-border bg-surface p-5">
            <h2 className="font-display text-lg font-semibold text-ink-900">Payments</h2>
            {payments.length === 0 ? (
              <p className="mt-3 text-sm text-text-primary/70">No payments yet.</p>
            ) : (
              <ul className="mt-4 divide-y divide-border">
                {payments.map((payment) => (
                  <li key={payment.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span>
                      <span className="font-medium text-ink-900">{formatMoney(Number(payment.amount), payment.currency)}</span>
                      <span className="block text-xs text-text-primary/60">
                        {payment.paid_on} · {PAYMENT_METHOD_LABELS[payment.method] ?? payment.method} · {numberById.get(payment.document_id)}
                      </span>
                    </span>
                    <Link href={`/admin/print/receipt/${payment.id}`} className="text-brand-700 underline">
                      Receipt
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-card border border-border bg-surface p-5">
            <h2 className="font-display text-lg font-semibold text-ink-900">Maintenance &amp; plans</h2>
            {subscriptions.length === 0 && <p className="mt-3 text-sm text-text-primary/70">No recurring services.</p>}
            <ul className="mt-4 space-y-3">
              {subscriptions.map((plan) => (
                <li key={plan.id} className="rounded-card border border-border p-3 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium text-ink-900">{plan.name}</span>
                    <span className="capitalize text-text-primary/70">{plan.status}</span>
                  </div>
                  <p className="text-text-primary/70">
                    {formatMoney(Number(plan.amount), plan.currency)} · {cycleLabel(plan.cycle)} · next invoice {plan.next_invoice_on ?? "—"}
                  </p>
                  <p className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                    {plan.free_until && (
                      <span className={`rounded-full px-2 py-0.5 ${plan.free_until >= today ? "bg-success/10 text-success" : "bg-border/50 text-text-primary/60"}`}>
                        {plan.free_until >= today ? `Free until ${plan.free_until}` : `Free period ended ${plan.free_until}`}
                      </span>
                    )}
                    {plan.go_live_on && <span className="rounded-full bg-border/50 px-2 py-0.5 text-text-primary/60">Live since {plan.go_live_on}</span>}
                    <span className="rounded-full bg-border/50 px-2 py-0.5 text-text-primary/60">{plan.auto_invoice === false ? "Invoiced by hand" : "Invoiced automatically"}</span>
                  </p>
                  {billing && plan.status === "active" && (
                    <form action={invoiceSubscription} className="mt-2">
                      <input type="hidden" name="id" value={plan.id} />
                      <input type="hidden" name="redirect_to" value={`/admin/clients/${client.id}/account`} />
                      <button type="submit" className="text-brand-700 underline">
                        Invoice next period
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
            {billing && (
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-medium text-brand-700">Add a maintenance plan</summary>
                <p className="mt-2 text-xs text-text-primary/60">Maintenance is free for the first 3 months after go-live. The first invoice is raised automatically the day after, then every cycle.</p>
                <div className="mt-3">
                  <SubscriptionForm clients={[]} fixedClientId={client.id} redirectTo={`/admin/clients/${client.id}/account`} />
                </div>
              </details>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
