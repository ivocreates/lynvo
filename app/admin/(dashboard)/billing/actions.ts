"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/db/server";
import { requirePermission, requireAdmin, recordAudit, getCurrentProfile } from "@/lib/auth";
import { uploadImage } from "@/lib/storage";
import { emailBillingDocument, emailReceipt, inBackground } from "@/lib/deliver";
import {
  BILLING_SETTING_KEYS,
  MANUAL_STATUSES,
  PAYMENT_METHODS,
  SUBSCRIPTION_CYCLES,
  addDays,
  addMonths,
  buildInvoiceFromQuote,
  calculateTotals,
  currencyForRegion,
  cycleMonths,
  parseLineItems,
  readRegion,
  todayIso,
  type ConversionMode,
  type DocType,
  type LineItem,
} from "@/lib/admin/billing";
import {
  ITEM_COLUMNS,
  UUID,
  ensureClientAccount,
  getSetting,
  insertDocument,
  normaliseItems,
} from "@/lib/admin/billing-server";

export type BillingState = { ok: boolean; message: string };

export type BillingSettingsState = { ok: boolean; message: string };

function readDocType(value: FormDataEntryValue | null): DocType {
  return value === "invoice" ? "invoice" : "quote";
}

function revalidateBilling(id?: string, clientId?: string | null) {
  revalidatePath("/admin/billing");
  revalidatePath("/admin/billing/payments");
  revalidatePath("/client/quotes");
  revalidatePath("/client");
  if (id) revalidatePath(`/admin/billing/${id}`);
  if (clientId) revalidatePath(`/admin/clients/${clientId}/account`);
}

function back(formData: FormData, fallback: string) {
  const target = String(formData.get("redirect_to") ?? "");
  // Only same-site admin paths; never an open redirect.
  return target.startsWith("/admin/") ? target : fallback;
}

/** Money from a form field, rounded to paise; blank or invalid is zero. */
function cents(value: FormDataEntryValue | null) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) && number > 0 ? Math.round(number * 100) / 100 : 0;
}

function withFlag(path: string, flag: string) {
  return `${path}${path.includes("?") ? "&" : "?"}${flag}`;
}

// ---------------------------------------------------------------------------
// Create / edit
// ---------------------------------------------------------------------------

export async function saveDocument(_prev: BillingState, formData: FormData): Promise<BillingState> {
  const profile = await requirePermission("billing.manage");

  const id = String(formData.get("__id") ?? "").trim();
  const docType = readDocType(formData.get("doc_type"));
  const clientName = String(formData.get("client_name") ?? "").trim();

  if (!clientName) return { ok: false, message: "Client name is required." };

  const items = parseLineItems(formData);
  if (items.length === 0) return { ok: false, message: "Add at least one line item." };

  const discountInput = Number(formData.get("discount_amount") ?? 0) || 0;
  const { subtotal, discount, taxAmount, total } = calculateTotals(items, discountInput);

  const text = (field: string) => {
    const value = String(formData.get(field) ?? "").trim();
    return value || null;
  };

  const db = createClient();
  const region = readRegion(formData.get("region"));

  let clientId = text("client_id");
  if (clientId && !UUID.test(clientId)) clientId = null;

  // "Create a client account" is on by default so every client ends up with one.
  if (!clientId && formData.get("create_client") === "on") {
    clientId = await ensureClientAccount(
      db,
      {
        name: clientName,
        email: text("client_email"),
        phone: text("client_phone"),
        address: text("client_address"),
        gstin: text("client_gstin"),
        region,
      },
      profile.id
    );
  }

  const requestedStatus = String(formData.get("status") ?? "draft");
  const values = {
    doc_type: docType,
    issue_date: text("issue_date") ?? todayIso(),
    due_date: text("due_date"),
    client_name: clientName,
    client_email: text("client_email"),
    client_phone: text("client_phone"),
    client_address: text("client_address"),
    client_gstin: text("client_gstin"),
    client_id: clientId,
    region,
    currency: text("currency") ?? currencyForRegion(region),
    discount_amount: discount,
    subtotal,
    tax_amount: taxAmount,
    total,
    notes: text("notes"),
    terms: text("terms"),
  };
  const percentInput = Number(formData.get("discount_percent") ?? "");
  const discountMeta = {
    discount_percent: Number.isFinite(percentInput) && percentInput > 0 ? Math.min(100, percentInput) : null,
    offer_code: text("offer_code"),
  };

  let documentId = id;

  if (id) {
    const { data: current } = await db
      .from("billing_documents")
      .select("status, amount_paid")
      .eq("id", id)
      .maybeSingle();

    // Paid / partially-paid follow payments; only manual statuses may be set by hand.
    const keepStatus =
      !MANUAL_STATUSES[docType].includes(requestedStatus) ||
      (current && ["paid", "partially_paid"].includes((current as { status: string }).status) && requestedStatus !== "cancelled");

    const update = keepStatus ? values : { ...values, status: requestedStatus };
    let { error } = await db.from("billing_documents").update({ ...update, ...discountMeta }).eq("id", id);
    // discount_percent / offer_code arrive with migration 0032.
    if (error?.code === "42703" || error?.code === "PGRST204") ({ error } = await db.from("billing_documents").update(update).eq("id", id));
    if (error) return { ok: false, message: friendlyError(error.message) };

    await db.from("billing_document_items").delete().eq("document_id", documentId);
    const { error: itemsError } = await db
      .from("billing_document_items")
      .insert(items.map((item, index) => ({ ...item, document_id: documentId, position: index })));
    if (itemsError) return { ok: false, message: "Saved the document but could not save its line items." };

    // Totals may have changed; re-derive paid status against the new total.
    await db.rpc("refresh_billing_document_payments", { doc: id });
  } else {
    const result = await insertDocument(
      db,
      {
        ...values,
        status: MANUAL_STATUSES[docType].includes(requestedStatus) ? requestedStatus : "draft",
        discount: discountInput,
      },
      items,
      profile.id
    );
    if ("error" in result) return { ok: false, message: result.error };
    documentId = result.id;
    if (discountMeta.discount_percent || discountMeta.offer_code) {
      await db.from("billing_documents").update(discountMeta).eq("id", documentId);
    }
  }

  await recordAudit(id ? "update" : "create", "billing_documents", documentId, { docType });

  revalidateBilling(documentId, clientId);
  redirect(`/admin/billing/${documentId}?saved=1`);
}

export async function deleteDocument(formData: FormData) {
  await requireAdmin();

  const id = String(formData.get("__id") ?? "").trim();
  if (!id) return;

  const db = createClient();
  const { error } = await db.from("billing_documents").delete().eq("id", id);

  if (!error) await recordAudit("delete", "billing_documents", id);

  revalidateBilling();
  redirect(`/admin/billing?deleted=${error ? "0" : "1"}`);
}

export async function setDocumentStatus(formData: FormData) {
  await requirePermission("billing.manage");

  const id = String(formData.get("__id") ?? "").trim();
  const status = String(formData.get("status") ?? "");
  const target = back(formData, `/admin/billing/${id}`);
  if (!UUID.test(id)) return;

  const db = createClient();
  const { data: doc } = await db
    .from("billing_documents")
    .select("doc_type, client_id")
    .eq("id", id)
    .maybeSingle();
  if (!doc) redirect(withFlag(target, "error=missing"));

  const { doc_type, client_id } = doc as { doc_type: DocType; client_id: string | null };
  if (!MANUAL_STATUSES[doc_type].includes(status)) redirect(withFlag(target, "error=status"));

  const { error } = await db.from("billing_documents").update({ status }).eq("id", id);
  if (error) redirect(withFlag(target, "error=status"));

  // Moving an invoice back from cancelled/draft must respect payments already recorded.
  if (doc_type === "invoice" && status === "sent") {
    await db.rpc("refresh_billing_document_payments", { doc: id });
  }

  await recordAudit("status_change", "billing_documents", id, { status });
  // Marking a quote/invoice as sent emails it to the client with the PDF (untick "email the client" to skip).
  if (status === "sent" && formData.get("notify") !== "0") inBackground(emailBillingDocument(id));
  revalidateBilling(id, client_id);
  redirect(withFlag(target, "saved=1"));
}

export async function duplicateDocument(formData: FormData) {
  const profile = await requirePermission("billing.manage");

  const id = String(formData.get("__id") ?? "").trim();
  if (!UUID.test(id)) return;

  const db = createClient();
  const [{ data: doc }, { data: itemRows }] = await Promise.all([
    db.from("billing_documents").select("*").eq("id", id).maybeSingle(),
    db.from("billing_document_items").select(ITEM_COLUMNS).eq("document_id", id).order("position"),
  ]);
  if (!doc) redirect("/admin/billing?error=missing");

  const source = doc as Record<string, any>;
  const result = await insertDocument(
    db,
    {
      doc_type: source.doc_type,
      client_id: source.client_id,
      client_name: source.client_name,
      client_email: source.client_email,
      client_phone: source.client_phone,
      client_address: source.client_address,
      client_gstin: source.client_gstin,
      region: readRegion(source.region),
      currency: source.currency,
      discount: Number(source.discount_amount),
      notes: source.notes,
      terms: source.terms,
      engagement_id: source.engagement_id,
    },
    normaliseItems(itemRows),
    profile.id
  );

  if ("error" in result) redirect(`/admin/billing/${id}?error=${encodeURIComponent(result.error)}`);

  await recordAudit("duplicate", "billing_documents", result.id, { from: id });
  revalidateBilling(result.id, source.client_id);
  redirect(`/admin/billing/${result.id}/edit?duplicated=1`);
}

// ---------------------------------------------------------------------------
// Quote -> invoice
// ---------------------------------------------------------------------------

export async function convertQuote(formData: FormData) {
  const profile = await requirePermission("billing.manage");

  const quoteId = String(formData.get("quote_id") ?? "").trim();
  const mode = String(formData.get("mode") ?? "percent") as ConversionMode;
  const value = Number(formData.get("value") ?? 0) || 0;
  const dueInDays = Math.max(0, Math.min(120, Number(formData.get("due_in_days") ?? 7) || 0));
  const issueNow = formData.get("issue_now") === "on";
  const createSubscriptions = formData.get("create_subscriptions") === "on";
  const fail = (message: string): never =>
    redirect(`/admin/billing/${quoteId}?error=${encodeURIComponent(message)}`);

  if (!UUID.test(quoteId)) return;
  if (!["full", "percent", "amount", "balance"].includes(mode)) fail("Choose how much to invoice.");

  const db = createClient();
  const [{ data: quoteRow }, { data: itemRows }, { data: priorRows }] = await Promise.all([
    db.from("billing_documents").select("*").eq("id", quoteId).eq("doc_type", "quote").maybeSingle(),
    db.from("billing_document_items").select(ITEM_COLUMNS).eq("document_id", quoteId).order("position"),
    db
      .from("billing_documents")
      .select("total, status")
      .eq("source_quote_id", quoteId)
      .eq("doc_type", "invoice"),
  ]);

  if (!quoteRow) fail("Quote not found.");
  const quote = quoteRow as Record<string, any>;
  if (quote.status === "cancelled") fail("This quote is cancelled.");

  const items = normaliseItems(itemRows);
  const alreadyInvoiced = ((priorRows ?? []) as { total: number; status: string }[])
    .filter((row) => row.status !== "cancelled")
    .reduce((sum, row) => sum + Number(row.total), 0);

  const built = buildInvoiceFromQuote({
    quote: {
      number: quote.number,
      subtotal: Number(quote.subtotal),
      discount_amount: Number(quote.discount_amount),
      tax_amount: Number(quote.tax_amount),
      total: Number(quote.total),
      currency: quote.currency,
    },
    items,
    mode,
    value,
    alreadyInvoiced,
  });

  if (!built.ok) fail(built.message);
  const conversion = built as Extract<typeof built, { ok: true }>;

  const clientId =
    quote.client_id ??
    (await ensureClientAccount(
      db,
      {
        name: quote.client_name,
        email: quote.client_email,
        phone: quote.client_phone,
        address: quote.client_address,
        gstin: quote.client_gstin,
        region: readRegion(quote.region),
      },
      profile.id
    ));

  const invoiceTerms = await getSetting(db, "billing_invoice_terms");
  const today = todayIso();

  const result = await insertDocument(
    db,
    {
      doc_type: "invoice",
      status: issueNow ? "sent" : "draft",
      issue_date: today,
      due_date: addDays(today, dueInDays),
      client_id: clientId,
      client_name: quote.client_name,
      client_email: quote.client_email,
      client_phone: quote.client_phone,
      client_address: quote.client_address,
      client_gstin: quote.client_gstin,
      region: readRegion(quote.region),
      currency: quote.currency,
      discount: conversion.discount,
      notes: conversion.summary,
      terms: invoiceTerms || quote.terms,
      invoice_kind: conversion.kind,
      source_quote_id: quoteId,
      engagement_id: quote.engagement_id,
    },
    conversion.items,
    profile.id
  );

  if ("error" in result) fail(result.error);
  const invoice = result as { id: string; number: string };

  // Raising an invoice means the client has agreed to the quote.
  const quoteUpdates: Record<string, unknown> = {};
  if (["draft", "sent"].includes(quote.status)) quoteUpdates.status = "accepted";
  if (!quote.client_id && clientId) quoteUpdates.client_id = clientId;
  if (Object.keys(quoteUpdates).length > 0) {
    await db.from("billing_documents").update(quoteUpdates).eq("id", quoteId);
  }

  // Recurring quote lines (maintenance, hosting, retainers) become subscriptions once.
  if (createSubscriptions && clientId && alreadyInvoiced === 0) {
    const recurring = items.filter((item) => item.recurring !== "one_time");
    if (recurring.length > 0) {
      await db.from("client_subscriptions").insert(
        recurring.map((item: LineItem) => ({
          client_id: clientId,
          name: item.name,
          description: item.description,
          category: item.category ?? "Maintenance",
          amount: Number(item.unit_price) * Number(item.quantity),
          tax_rate: item.tax_rate,
          currency: quote.currency,
          cycle: item.recurring === "yearly" ? "yearly" : "monthly",
          start_date: today,
          next_invoice_on: today,
          created_by: profile.id,
        }))
      );
    }
  }

  await recordAudit("convert", "billing_documents", invoice.id, { quote: quoteId, mode, kind: conversion.kind });

  revalidateBilling(quoteId, clientId);
  revalidatePath("/admin/billing/subscriptions");
  redirect(`/admin/billing/${invoice.id}?converted=1`);
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

export async function recordPayment(formData: FormData) {
  const profile = await requirePermission("billing.manage");

  const documentId = String(formData.get("document_id") ?? "").trim();
  const target = back(formData, `/admin/billing/${documentId}`);
  if (!UUID.test(documentId)) return;

  const db = createClient();
  const { data: doc } = await db
    .from("billing_documents")
    .select("doc_type, status, total, amount_paid, client_id")
    .eq("id", documentId)
    .maybeSingle();

  if (!doc) redirect(withFlag(target, "error=missing"));
  const invoice = doc as { doc_type: string; status: string; total: number; amount_paid: number; client_id: string | null };

  if (invoice.doc_type !== "invoice") redirect(withFlag(target, `error=${encodeURIComponent("Payments are recorded against invoices.")}`));
  if (invoice.status === "cancelled") redirect(withFlag(target, `error=${encodeURIComponent("This invoice is cancelled.")}`));

  const balance = Math.round((Number(invoice.total) - Number(invoice.amount_paid)) * 100) / 100;
  const fullBalance = formData.get("full_balance") === "on";
  const tds = fullBalance ? 0 : cents(formData.get("tds_amount"));
  const amount = fullBalance ? balance : cents(formData.get("amount"));

  if (!(amount + tds > 0)) redirect(withFlag(target, `error=${encodeURIComponent("Enter the amount received.")}`));
  if (amount + tds > balance + 0.01) {
    redirect(withFlag(target, `error=${encodeURIComponent("That is more than the balance due on this invoice.")}`));
  }

  const method = String(formData.get("method") ?? "bank_transfer");
  const text = (field: string) => String(formData.get(field) ?? "").trim() || null;

  // A draft invoice that gets paid has evidently been issued.
  if (invoice.status === "draft") {
    await db.from("billing_documents").update({ status: "sent" }).eq("id", documentId);
  }

  const row = {
    document_id: documentId,
    amount,
    paid_on: text("paid_on") ?? todayIso(),
    method: PAYMENT_METHODS.some((entry) => entry.value === method) ? method : "other",
    reference: text("reference"),
    notes: text("notes"),
    recorded_by: profile.id,
  };
  let { data: payment, error } = await db
    .from("billing_payments")
    .insert((tds > 0 ? { ...row, tds_amount: tds } : row) as Record<string, unknown>)
    .select("id")
    .maybeSingle();
  // tds_amount arrives with migration 0033.
  if (error && tds > 0 && (error.code === "42703" || error.code === "PGRST204")) {
    redirect(withFlag(target, `error=${encodeURIComponent("TDS needs migration 0033. Record the amount received without TDS for now.")}`));
  }

  if (error || !payment) redirect(withFlag(target, `error=${encodeURIComponent("Could not record the payment.")}`));

  await recordAudit("payment", "billing_documents", documentId, { amount, method });
  if (formData.get("email_receipt") !== "0") inBackground(emailReceipt((payment as { id: string }).id));
  revalidateBilling(documentId, invoice.client_id);
  redirect(withFlag(target, "paid=1"));
}

/** Fixes a payment recorded with the wrong date, amount, method or reference. */
export async function updatePayment(formData: FormData) {
  await requirePermission("billing.manage");

  const id = String(formData.get("payment_id") ?? "").trim();
  const target = back(formData, "/admin/billing/payments");
  if (!UUID.test(id)) return;

  const db = createClient();
  const { data: current } = await db.from("billing_payments").select("*").eq("id", id).maybeSingle();
  if (!current) redirect(withFlag(target, "error=missing"));
  const payment = current as { document_id: string; client_id: string | null; amount: number; tds_amount?: number };

  const { data: doc } = await db.from("billing_documents").select("total, amount_paid").eq("id", payment.document_id).maybeSingle();
  const invoice = doc as { total: number; amount_paid: number } | null;

  const amount = cents(formData.get("amount"));
  const tds = cents(formData.get("tds_amount"));
  const paidOn = String(formData.get("paid_on") ?? "");
  const method = String(formData.get("method") ?? "bank_transfer");

  if (!(amount + tds > 0)) redirect(withFlag(target, `error=${encodeURIComponent("Enter the amount received.")}`));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) redirect(withFlag(target, `error=${encodeURIComponent("Enter a valid date.")}`));
  if (invoice) {
    // Everything else already paid on the invoice, plus this payment's new value.
    const others = Number(invoice.amount_paid) - Number(payment.amount) - Number(payment.tds_amount ?? 0);
    if (others + amount + tds > Number(invoice.total) + 0.01) {
      redirect(withFlag(target, `error=${encodeURIComponent("That would be more than the invoice total.")}`));
    }
  }

  const values: Record<string, unknown> = {
    amount,
    paid_on: paidOn,
    method: PAYMENT_METHODS.some((entry) => entry.value === method) ? method : "other",
    reference: String(formData.get("reference") ?? "").trim() || null,
    notes: String(formData.get("notes") ?? "").trim() || null,
  };
  if ("tds_amount" in (current as object)) values.tds_amount = tds;

  const { error } = await db.from("billing_payments").update(values).eq("id", id);
  if (error) redirect(withFlag(target, `error=${encodeURIComponent("Could not update the payment.")}`));

  await recordAudit("payment_update", "billing_payments", id, { amount, paid_on: paidOn });
  revalidateBilling(payment.document_id, payment.client_id);
  revalidatePath("/admin/accounts");
  redirect(withFlag(target, "saved=1"));
}

/**
 * The client paid an advance against a quote: raise the advance invoice for
 * exactly that amount and record the payment in one step.
 */
export async function recordAdvance(formData: FormData) {
  const profile = await requirePermission("billing.manage");

  const quoteId = String(formData.get("quote_id") ?? "").trim();
  const fail = (message: string): never => redirect(`/admin/billing/${quoteId}?error=${encodeURIComponent(message)}`);
  if (!UUID.test(quoteId)) return;

  const amount = cents(formData.get("amount"));
  const tds = cents(formData.get("tds_amount"));
  const paidOn = String(formData.get("paid_on") ?? "") || todayIso();
  const method = String(formData.get("method") ?? "bank_transfer");
  if (!(amount + tds > 0)) fail("Enter the advance amount received.");

  const db = createClient();
  const [{ data: quoteRow }, { data: itemRows }, { data: priorRows }] = await Promise.all([
    db.from("billing_documents").select("*").eq("id", quoteId).eq("doc_type", "quote").maybeSingle(),
    db.from("billing_document_items").select(ITEM_COLUMNS).eq("document_id", quoteId).order("position"),
    db.from("billing_documents").select("total, status").eq("source_quote_id", quoteId).eq("doc_type", "invoice"),
  ]);
  if (!quoteRow) fail("Quote not found.");
  const quote = quoteRow as Record<string, any>;

  const alreadyInvoiced = ((priorRows ?? []) as { total: number; status: string }[])
    .filter((row) => row.status !== "cancelled")
    .reduce((sum, row) => sum + Number(row.total), 0);

  const built = buildInvoiceFromQuote({
    quote: {
      number: quote.number,
      subtotal: Number(quote.subtotal),
      discount_amount: Number(quote.discount_amount),
      tax_amount: Number(quote.tax_amount),
      total: Number(quote.total),
      currency: quote.currency,
    },
    items: normaliseItems(itemRows),
    mode: "amount",
    value: amount + tds,
    alreadyInvoiced,
  });
  if (!built.ok) fail(built.message);
  const conversion = built as Extract<typeof built, { ok: true }>;

  const clientId =
    quote.client_id ??
    (await ensureClientAccount(
      db,
      { name: quote.client_name, email: quote.client_email, phone: quote.client_phone, address: quote.client_address, gstin: quote.client_gstin, region: readRegion(quote.region) },
      profile.id
    ));

  const result = await insertDocument(
    db,
    {
      doc_type: "invoice",
      status: "sent",
      issue_date: paidOn,
      due_date: paidOn,
      client_id: clientId,
      client_name: quote.client_name,
      client_email: quote.client_email,
      client_phone: quote.client_phone,
      client_address: quote.client_address,
      client_gstin: quote.client_gstin,
      region: readRegion(quote.region),
      currency: quote.currency,
      discount: 0,
      notes: `${conversion.summary} — received on ${paidOn}`,
      terms: quote.terms,
      invoice_kind: conversion.kind,
      source_quote_id: quoteId,
      engagement_id: quote.engagement_id,
    },
    conversion.items,
    profile.id
  );
  if ("error" in result) fail(result.error);
  const invoice = result as { id: string; number: string };

  // Rounding to the quote's tax rate can move the total by a few paise; settle exactly.
  const { data: created } = await db.from("billing_documents").select("total").eq("id", invoice.id).maybeSingle();
  const invoiceTotal = Number((created as { total: number } | null)?.total ?? amount + tds);
  const received = Math.min(amount, Math.max(0, invoiceTotal - tds));

  const payment = {
    document_id: invoice.id,
    amount: received,
    paid_on: paidOn,
    method: PAYMENT_METHODS.some((entry) => entry.value === method) ? method : "other",
    reference: String(formData.get("reference") ?? "").trim() || null,
    notes: "Advance received",
    recorded_by: profile.id,
  };
  const { error: paymentError } = await db.from("billing_payments").insert((tds > 0 ? { ...payment, tds_amount: tds } : payment) as Record<string, unknown>);
  if (paymentError) fail(`Invoice ${invoice.number} was created but the payment could not be recorded. Record it on the invoice.`);

  const quoteUpdates: Record<string, unknown> = {};
  if (["draft", "sent"].includes(quote.status)) quoteUpdates.status = "accepted";
  if (!quote.client_id && clientId) quoteUpdates.client_id = clientId;
  if (Object.keys(quoteUpdates).length) await db.from("billing_documents").update(quoteUpdates).eq("id", quoteId);

  await recordAudit("advance", "billing_documents", invoice.id, { quote: quoteId, amount: received, tds });
  revalidateBilling(quoteId, clientId);
  redirect(`/admin/billing/${invoice.id}?paid=1`);
}

export async function deletePayment(formData: FormData) {
  await requireAdmin();

  const id = String(formData.get("payment_id") ?? "").trim();
  const target = back(formData, "/admin/billing/payments");
  if (!UUID.test(id)) return;

  const db = createClient();
  const { data: payment } = await db
    .from("billing_payments")
    .select("document_id, client_id")
    .eq("id", id)
    .maybeSingle();
  await db.from("billing_payments").delete().eq("id", id);

  await recordAudit("payment_delete", "billing_payments", id);
  const row = payment as { document_id: string; client_id: string | null } | null;
  revalidateBilling(row?.document_id, row?.client_id);
  redirect(withFlag(target, "saved=1"));
}

// ---------------------------------------------------------------------------
// Subscriptions (maintenance, hosting, retainers)
// ---------------------------------------------------------------------------

export async function saveSubscription(formData: FormData) {
  const profile = await requirePermission("billing.manage");

  const id = String(formData.get("id") ?? "").trim();
  const clientId = String(formData.get("client_id") ?? "").trim();
  const target = back(formData, "/admin/billing/subscriptions");
  const name = String(formData.get("name") ?? "").trim();
  const cycle = String(formData.get("cycle") ?? "monthly");
  const status = String(formData.get("status") ?? "active");

  if (!UUID.test(clientId) || !name) {
    redirect(withFlag(target, `error=${encodeURIComponent("Choose a client and name the service.")}`));
  }

  const text = (field: string) => String(formData.get(field) ?? "").trim() || null;
  const startDate = text("start_date") ?? todayIso();

  const values = {
    client_id: clientId,
    name,
    description: text("description"),
    category: text("category") ?? "Maintenance",
    amount: Math.max(0, Number(formData.get("amount") ?? 0) || 0),
    tax_rate: Math.max(0, Math.min(100, Number(formData.get("tax_rate") ?? 0) || 0)),
    currency: (text("currency") ?? "INR").toUpperCase(),
    cycle: SUBSCRIPTION_CYCLES.some((entry) => entry.value === cycle) ? cycle : "monthly",
    start_date: startDate,
    next_invoice_on: text("next_invoice_on") ?? startDate,
    status: ["active", "paused", "cancelled"].includes(status) ? status : "active",
    notes: text("notes"),
    updated_at: new Date().toISOString(),
  };

  const db = createClient();
  const { error } = id
    ? await db.from("client_subscriptions").update(values).eq("id", id)
    : await db.from("client_subscriptions").insert({ ...values, created_by: profile.id });

  if (error) redirect(withFlag(target, `error=${encodeURIComponent("Could not save the subscription.")}`));

  await recordAudit(id ? "update" : "create", "client_subscriptions", id || null, { name });
  revalidatePath("/admin/billing/subscriptions");
  revalidatePath(`/admin/clients/${clientId}/account`);
  redirect(withFlag(target, "saved=1"));
}

export async function deleteSubscription(formData: FormData) {
  await requireAdmin();

  const id = String(formData.get("id") ?? "").trim();
  const target = back(formData, "/admin/billing/subscriptions");
  if (!UUID.test(id)) return;

  const db = createClient();
  await db.from("client_subscriptions").delete().eq("id", id);
  await recordAudit("delete", "client_subscriptions", id);
  revalidatePath("/admin/billing/subscriptions");
  redirect(withFlag(target, "saved=1"));
}

/** Raises the next period's invoice for a subscription and moves its next date on. */
export async function invoiceSubscription(formData: FormData) {
  const profile = await requirePermission("billing.manage");

  const id = String(formData.get("id") ?? "").trim();
  const target = back(formData, "/admin/billing/subscriptions");
  if (!UUID.test(id)) return;

  const db = createClient();
  const { data: row } = await db
    .from("client_subscriptions")
    .select("*, clients(name, email, phone, address, gstin, region)")
    .eq("id", id)
    .maybeSingle();

  if (!row) redirect(withFlag(target, "error=missing"));
  const subscription = row as Record<string, any>;
  const client = (subscription.clients ?? {}) as Record<string, any>;

  if (subscription.status !== "active") {
    redirect(withFlag(target, `error=${encodeURIComponent("Only active subscriptions can be invoiced.")}`));
  }

  const periodStart: string = subscription.next_invoice_on ?? todayIso();
  const months = cycleMonths(subscription.cycle);
  const periodEnd = addDays(addMonths(periodStart, months), -1);
  const fmt = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

  const today = todayIso();
  const invoiceTerms = await getSetting(db, "billing_invoice_terms");

  const result = await insertDocument(
    db,
    {
      doc_type: "invoice",
      status: formData.get("issue_now") === "on" ? "sent" : "draft",
      issue_date: today,
      due_date: addDays(today, 7),
      client_id: subscription.client_id,
      client_name: client.name ?? "Client",
      client_email: client.email,
      client_phone: client.phone,
      client_address: client.address,
      client_gstin: client.gstin,
      region: readRegion(client.region),
      currency: subscription.currency,
      discount: 0,
      notes: `${subscription.name} for ${fmt(periodStart)} – ${fmt(periodEnd)}`,
      terms: invoiceTerms || null,
      invoice_kind: "recurring",
    },
    [
      {
        name: subscription.name,
        description: [subscription.description, `Service period: ${fmt(periodStart)} – ${fmt(periodEnd)}`]
          .filter(Boolean)
          .join("\n"),
        category: subscription.category ?? "Maintenance",
        // Printed as a one-off charge for this period so it counts toward the invoice total.
        recurring: "one_time",
        unit: months === 12 ? "year" : months === 1 ? "month" : `${months} months`,
        hsn_sac: null,
        quantity: 1,
        unit_price: Number(subscription.amount),
        tax_rate: Number(subscription.tax_rate),
        line_total: Number(subscription.amount),
      },
    ],
    profile.id
  );

  if ("error" in result) redirect(withFlag(target, `error=${encodeURIComponent(result.error)}`));
  const invoice = result as { id: string; number: string };

  await db
    .from("client_subscriptions")
    .update({ next_invoice_on: addMonths(periodStart, months), last_invoice_id: invoice.id, updated_at: new Date().toISOString() })
    .eq("id", id);

  await recordAudit("invoice", "client_subscriptions", id, { invoice: invoice.id });
  revalidateBilling(invoice.id, subscription.client_id);
  revalidatePath("/admin/billing/subscriptions");
  redirect(`/admin/billing/${invoice.id}?converted=1`);
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function saveBillingSettings(
  _prev: BillingSettingsState,
  formData: FormData
): Promise<BillingSettingsState> {
  await requireAdmin();

  const db = createClient();
  const rows = BILLING_SETTING_KEYS.map((key) => ({
    key,
    value: { text: String(formData.get(key) ?? "").trim() },
    updated_at: new Date().toISOString(),
  }));

  const { error } = await db.from("site_settings").upsert(rows, { onConflict: "key" });

  if (error) return { ok: false, message: "Could not save billing settings." };

  await recordAudit("update", "site_settings", null, { scope: "billing" });
  revalidatePath("/admin/billing/settings");
  revalidatePath("/admin/billing");

  return { ok: true, message: "Billing settings saved." };
}

export type ImageUploadState = { ok: boolean; message: string; url?: string };

const IMAGE_TYPES = ["image/png", "image/webp", "image/svg+xml"];
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

/** Uploads a signature/stamp asset and returns its public URL for a settings field. */
export async function uploadSettingsImage(formData: FormData): Promise<ImageUploadState> {
  await requireAdmin();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: "Choose an image file." };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, message: "File is larger than 2 MB." };
  }
  if (!IMAGE_TYPES.includes(file.type)) {
    return { ok: false, message: "Use a PNG, WebP or SVG with a transparent background." };
  }

  const profile = await getCurrentProfile();
  const result = await uploadImage(file, "signatures", profile?.id ?? "", "Signature / stamp", IMAGE_TYPES, MAX_IMAGE_BYTES);
  if (!result.ok) return { ok: false, message: result.message };

  await recordAudit("upload", "media_assets", null, { path: result.path, scope: "billing_settings" });
  return { ok: true, message: "Uploaded.", url: result.url };
}

function friendlyError(message: string) {
  if (message.includes("duplicate key")) return "That document number already exists.";
  if (message.includes("row-level security")) return "You do not have permission to do that.";
  return "Could not save. Please check the values and try again.";
}


/** "Email PDF" on a quote or invoice: to the client (and any extra addresses), with an optional note. */
export async function emailBillingNow(formData: FormData) {
  await requirePermission("billing.manage");
  const id = String(formData.get("id") ?? "").trim();
  if (!UUID.test(id)) return;
  const extra = String(formData.get("to") ?? "")
    .split(/[,;\s]+/)
    .map((value) => value.trim())
    .filter((value) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value))
    .slice(0, 10);
  const note = String(formData.get("message") ?? "").trim().slice(0, 1500);
  const ok = await emailBillingDocument(id, extra, note);
  await recordAudit("email", "billing_documents", id, { extra: extra.length, ok });
  redirect(withFlag(`/admin/billing/${id}`, ok ? "emailed=1" : `error=${encodeURIComponent("Could not email this document. Add the client's email first.")}`));
}
