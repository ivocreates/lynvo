import "server-only";

import { createClient } from "@/lib/db/server";
import { INVOICE_INCOME_CATEGORY, PAYROLL_CATEGORY, fyRange } from "@/lib/accounts";
import { PAY_KIND_LABELS } from "@/lib/company";

export type LedgerRow = {
  id: string;
  source: "ledger" | "invoice" | "payroll";
  entry_type: "income" | "expense";
  entry_date: string;
  category: string;
  party_name: string | null;
  party_gstin: string | null;
  description: string | null;
  amount: number;
  gst_amount: number;
  gst_rate: number;
  tds_amount: number;
  currency: string;
  payment_method: string;
  reference: string | null;
  bill_number: string | null;
  /** For invoice payments: the billing document to link to. */
  document_id?: string;
  /** For salary payments: the pay month, to link to /admin/payroll. */
  period?: string;
  /** For manual entries: the uploaded bill in R2 (private/bills/...). */
  attachment_key?: string | null;
  attachment_name?: string | null;
};

/** The day pay actually went out: the pay date if it is set and not later than when it was marked paid. */
export function payrollPaidOn(row: { pay_date?: string | null; paid_at?: string | null; period?: string | null }) {
  const marked = row.paid_at ? String(row.paid_at).slice(0, 10) : null;
  const planned = row.pay_date ? String(row.pay_date).slice(0, 10) : null;
  if (planned && (!marked || planned <= marked)) return planned;
  return marked ?? (row.period ? `${row.period}-01` : null);
}

export type InvoiceIssued = { id: string; number: string; issue_date: string; client_name: string; client_gstin: string | null; subtotal: number; discount_amount: number; tax_amount: number; total: number; currency: string };

/**
 * Everything for a financial year: manual ledger entries, invoice payments
 * (as income) and salaries marked paid in Payroll (as expenses). GST collected
 * on a payment is the invoice's tax share of it.
 */
export async function loadFinancialYear(fy: number) {
  const { start, end } = fyRange(fy);
  const db = createClient();

  const [ledger, payments, invoices, payroll] = await Promise.all([
    db.from("ledger_entries").select("*").gte("entry_date", start).lte("entry_date", end).order("entry_date", { ascending: false }),
    db
      .from("billing_payments")
      .select("*, billing_documents(id, number, client_name, client_gstin, total, tax_amount)")
      .gte("paid_on", start)
      .lte("paid_on", end)
      .order("paid_on", { ascending: false }),
    db
      .from("billing_documents")
      .select("id, number, issue_date, client_name, client_gstin, subtotal, discount_amount, tax_amount, total, currency, status")
      .eq("doc_type", "invoice")
      .not("status", "in", "(draft,cancelled)")
      .gte("issue_date", start)
      .lte("issue_date", end)
      .order("issue_date"),
    // The accounts permission can read every person's pay. Filtered to the
    // year below, because the paid date is worked out per row.
    db
      .from("payroll_entries")
      .select("id, user_id, period, kind, label, amount, currency, pay_date, paid_at, reference, profiles(display_name)")
      .eq("status", "paid")
      // A month's pay can go out a little after the month ends (and, rarely, early).
      .gte("period", `${fy - 1}-10`)
      .lte("period", `${fy + 1}-03`)
      .order("period", { ascending: false }),
  ]);

  const rows: LedgerRow[] = ((ledger.data ?? []) as Record<string, any>[]).map((row) => ({
    id: row.id,
    source: "ledger",
    entry_type: row.entry_type,
    entry_date: row.entry_date,
    category: row.category,
    party_name: row.party_name,
    party_gstin: row.party_gstin,
    description: row.description,
    amount: Number(row.amount),
    gst_amount: Number(row.gst_amount),
    gst_rate: Number(row.gst_rate),
    tds_amount: Number(row.tds_amount),
    currency: row.currency,
    payment_method: row.payment_method,
    reference: row.reference,
    bill_number: row.bill_number,
    attachment_key: row.attachment_key ?? null,
    attachment_name: row.attachment_name ?? null,
  }));

  for (const row of (payments.data ?? []) as Record<string, any>[]) {
    const doc = row.billing_documents ?? {};
    const settled = Number(row.amount) + Number(row.tds_amount ?? 0);
    const taxShare = Number(doc.total) > 0 ? Number(doc.tax_amount) / Number(doc.total) : 0;
    rows.push({
      id: row.id,
      source: "invoice",
      entry_type: "income",
      entry_date: row.paid_on,
      category: INVOICE_INCOME_CATEGORY,
      party_name: doc.client_name ?? null,
      party_gstin: doc.client_gstin ?? null,
      description: doc.number ? `Payment for ${doc.number}` : "Invoice payment",
      amount: settled,
      gst_amount: Math.round(settled * taxShare * 100) / 100,
      gst_rate: 0,
      tds_amount: Number(row.tds_amount ?? 0),
      currency: row.currency,
      payment_method: row.method,
      reference: row.reference,
      bill_number: doc.number ?? null,
      document_id: doc.id,
    });
  }

  for (const row of (payroll.data ?? []) as Record<string, any>[]) {
    const paidOn = payrollPaidOn(row);
    if (!paidOn || paidOn < start || paidOn > end) continue;
    const kindLabel = PAY_KIND_LABELS[row.kind] ?? row.kind;
    // A deduction lowers what was paid out, so it counts against salary cost.
    const sign = row.kind === "deduction" ? -1 : 1;
    rows.push({
      id: row.id,
      source: "payroll",
      entry_type: "expense",
      entry_date: paidOn,
      category: PAYROLL_CATEGORY,
      party_name: row.profiles?.display_name ?? null,
      party_gstin: null,
      description: row.label ?? `${kindLabel} · ${row.period}`,
      amount: sign * Number(row.amount),
      gst_amount: 0,
      gst_rate: 0,
      tds_amount: 0,
      currency: row.currency ?? "INR",
      payment_method: "bank_transfer",
      reference: row.reference ?? null,
      bill_number: null,
      period: row.period,
    });
  }

  rows.sort((a, b) => b.entry_date.localeCompare(a.entry_date));

  return {
    rows,
    invoices: (invoices.data ?? []) as InvoiceIssued[],
    setupError: ledger.error ? ledger.error.message : null,
  };
}

/** Totals in INR only; other currencies are reported separately so they are never mixed. */
export function summarise(rows: LedgerRow[], invoices: InvoiceIssued[]) {
  const inr = rows.filter((row) => row.currency === "INR");
  const income = inr.filter((row) => row.entry_type === "income");
  const expense = inr.filter((row) => row.entry_type === "expense");
  const sum = (list: LedgerRow[], pick: (row: LedgerRow) => number) => Math.round(list.reduce((total, row) => total + pick(row), 0) * 100) / 100;

  const incomeGross = sum(income, (row) => row.amount);
  const incomeGst = sum(income, (row) => row.gst_amount);
  const expenseGross = sum(expense, (row) => row.amount);
  const expenseGst = sum(expense, (row) => row.gst_amount);
  const inrInvoices = invoices.filter((doc) => doc.currency === "INR");
  const outputGstInvoices = Math.round(inrInvoices.reduce((total, doc) => total + Number(doc.tax_amount), 0) * 100) / 100;
  const outputGstOther = sum(income.filter((row) => row.source === "ledger"), (row) => row.gst_amount);

  return {
    incomeGross,
    incomeNet: Math.round((incomeGross - incomeGst) * 100) / 100,
    expenseGross,
    expenseNet: Math.round((expenseGross - expenseGst) * 100) / 100,
    profit: Math.round((incomeGross - incomeGst - (expenseGross - expenseGst)) * 100) / 100,
    // GST is due when the invoice is issued, so output GST comes from invoices.
    outputGst: Math.round((outputGstInvoices + outputGstOther) * 100) / 100,
    inputGst: expenseGst,
    tdsReceivable: sum(income, (row) => row.tds_amount),
    tdsPayable: sum(expense, (row) => row.tds_amount),
    turnover: Math.round(inrInvoices.reduce((total, doc) => total + Number(doc.subtotal) - Number(doc.discount_amount), 0) * 100) / 100,
    foreign: rows.filter((row) => row.currency !== "INR"),
  };
}
