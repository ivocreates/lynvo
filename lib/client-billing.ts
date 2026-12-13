import "server-only";

import { createAdminClient } from "@/lib/db/server";
import { getDb } from "@/lib/db/cloudflare";
import { sendEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/env";
import { emailBillingDocument } from "@/lib/deliver";
import { getSetting, insertDocument } from "@/lib/admin/billing-server";
import { PAYMENT_METHOD_LABELS, addDays, addMonths, cycleLabel, cycleMonths, readRegion, todayIso } from "@/lib/admin/billing";
import { CLIENT_MESSAGES_KEY, fill, parseList, presetKind, readMessages, type MessageKind } from "@/lib/client-messages";
import { contactFor, sendTemplate, sendText, windowOpen } from "@/lib/growth/whatsapp";
import { isConnected, toE164Digits, twilioEnv } from "@/lib/growth/config";

/**
 * Client billing automation: maintenance invoices after the free period,
 * payment reminders by email / WhatsApp / SMS, and how each client may pay.
 * Runs from the cron (runBillingAutomation) and from buttons in the admin.
 */

type Db = ReturnType<typeof createAdminClient>;

export type ClientRow = {
  id: string;
  name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  gstin: string | null;
  region: string | null;
  payment_methods: unknown;
  preferred_payment: string | null;
  notify_channels: unknown;
  reminders_paused: boolean | number | null;
};

type DocumentRow = { id: string; number: string; total: number; balance_due: number | null; currency: string; due_date: string | null; status: string; client_id: string | null };
type SubscriptionRow = Record<string, any>;

export const DEFAULT_METHODS = ["bank_transfer", "upi"];
const money = (amount: number, currency: string) => new Intl.NumberFormat("en-IN", { style: "currency", currency: currency || "INR" }).format(amount);
const longDate = (iso: string | null | undefined) =>
  iso ? new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";
const firstName = (name: string | null | undefined) => String(name ?? "").trim().split(/\s+/)[0] || "there";
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export function allowedMethods(client: Pick<ClientRow, "payment_methods">) {
  const list = parseList(client.payment_methods, DEFAULT_METHODS).filter((method) => PAYMENT_METHOD_LABELS[method]);
  return list.length ? list : DEFAULT_METHODS;
}

export type PaymentOption = { method: string; label: string; detail: string; link?: string };

/** How a client can pay, limited to the methods they are allowed, for messages and the portal. */
export async function paymentOptions(client: Pick<ClientRow, "payment_methods" | "preferred_payment">, amount?: { value: number; currency: string; reference?: string }) {
  const db = createAdminClient();
  const [bank, upi, payee, legal, brand] = await Promise.all([
    getSetting(db, "billing_bank_details"),
    getSetting(db, "billing_upi_id"),
    getSetting(db, "billing_cheque_payee"),
    getSetting(db, "billing_legal_name"),
    getSetting(db, "billing_brand_name"),
  ]);
  const methods = allowedMethods(client);
  const ordered = client.preferred_payment && methods.includes(client.preferred_payment) ? [client.preferred_payment, ...methods.filter((method) => method !== client.preferred_payment)] : methods;
  return ordered.map((method): PaymentOption => {
    const label = PAYMENT_METHOD_LABELS[method] ?? method;
    switch (method) {
      case "bank_transfer":
        return { method, label, detail: bank || "Bank details are on the invoice." };
      case "upi": {
        if (!upi) return { method, label, detail: "Ask us for our UPI ID." };
        const params = new URLSearchParams({ pa: upi, pn: brand || "LYNVO", cu: "INR" });
        if (amount && amount.currency === "INR" && amount.value > 0) params.set("am", amount.value.toFixed(2));
        if (amount?.reference) params.set("tn", amount.reference.slice(0, 50));
        return { method, label, detail: `UPI ID: ${upi}`, link: `upi://pay?${params.toString()}` };
      }
      case "cheque":
        return { method, label, detail: `Cheque payable to "${payee || legal || brand || "LYNVO"}".` };
      case "cash":
        return { method, label, detail: "Cash at our office or to a LYNVO partner, against a receipt." };
      case "card":
      case "gateway":
        return { method, label, detail: "Pay online with the link we send with the invoice." };
      default:
        return { method, label, detail: "Contact us to arrange payment." };
    }
  });
}

// ---------------------------------------------------------------- sending

async function sendSms(phone: string, body: string) {
  const { accountSid, authToken, number } = await twilioEnv();
  if (!accountSid || !authToken || !number) return { ok: false as const, error: "SMS isn't connected (Twilio)." };
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${accountSid}:${authToken}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: `+${toE164Digits(phone)}`, From: number, Body: body.slice(0, 600) }).toString(),
  }).catch((error: unknown) => ({ ok: false, status: 0, text: async () => (error instanceof Error ? error.message : "network") }) as Response);
  if (response.ok) return { ok: true as const };
  return { ok: false as const, error: (await response.text()).slice(0, 300) || `HTTP ${response.status}` };
}

export type NotifyResult = { channel: string; status: "sent" | "failed" | "skipped"; error?: string };

/**
 * Sends one preset message to a client on their chosen channels and logs each
 * attempt. Automatic reminders about an invoice go once per channel: a second
 * call for the same invoice and kind is skipped (the unique index enforces it).
 */
export async function notifyClient(options: {
  clientId: string;
  kind: MessageKind | `overdue_${number}`;
  documentId?: string | null;
  subscriptionId?: string | null;
  channels?: string[];
  sentBy?: string | null;
  extra?: Record<string, string>;
}): Promise<NotifyResult[]> {
  const db = createAdminClient();
  const [{ data: clientData }, { data: docData }, { data: subData }, { data: setting }, { data: logins }] = await Promise.all([
    db.from("clients").select("*").eq("id", options.clientId).maybeSingle(),
    options.documentId ? db.from("billing_documents").select("id, number, total, balance_due, currency, due_date, status, client_id").eq("id", options.documentId).maybeSingle() : Promise.resolve({ data: null }),
    options.subscriptionId ? db.from("client_subscriptions").select("*").eq("id", options.subscriptionId).maybeSingle() : Promise.resolve({ data: null }),
    db.from("site_settings").select("value").eq("key", CLIENT_MESSAGES_KEY).maybeSingle(),
    db.from("profiles").select("email").eq("client_id", options.clientId).eq("is_active", true),
  ]);
  const client = clientData as ClientRow | null;
  if (!client) return [{ channel: "email", status: "skipped", error: "Client not found." }];
  const doc = docData as DocumentRow | null;
  const subscription = subData as SubscriptionRow | null;
  const messages = readMessages((setting as { value?: unknown } | null)?.value);
  const preset = messages.presets[presetKind(options.kind)];

  const owed = doc ? Number(doc.balance_due ?? doc.total ?? 0) : Number(subscription?.amount ?? 0);
  const currency = doc?.currency ?? subscription?.currency ?? "INR";
  const options_ = await paymentOptions(client, { value: owed, currency, reference: doc?.number });
  const values: Record<string, string> = {
    client: firstName(client.contact_name || client.name),
    company: client.name,
    amount: money(owed, currency),
    invoice_number: doc?.number ?? "",
    due_date: longDate(doc?.due_date),
    days_overdue: doc?.due_date ? String(Math.max(0, daysBetween(doc.due_date, todayIso()))) : "",
    plan: subscription ? `${subscription.name} (${cycleLabel(subscription.cycle).toLowerCase()})` : "",
    free_until: longDate(subscription?.free_until),
    methods: options_.map((option) => `• ${option.label}: ${option.detail}`).join("\n"),
    pay_link: doc ? `${getAppUrl()}/client/quotes/${doc.id}` : `${getAppUrl()}/client`,
    ...options.extra,
  };

  const channels = (options.channels ?? parseList(client.notify_channels, ["email"])).filter((channel) => ["email", "whatsapp", "sms"].includes(channel));
  const results: NotifyResult[] = [];
  const once = Boolean(options.documentId) && options.kind !== "manual";

  for (const channel of channels) {
    if (once) {
      const { data: already } = await db.from("client_notifications").select("id").eq("document_id", options.documentId!).eq("kind", options.kind).eq("channel", channel).maybeSingle();
      if (already) continue;
    }
    let result: NotifyResult;
    let recipient: string | null = null;
    try {
      if (channel === "email") {
        const emails = [...new Set([client.email, ...((logins ?? []) as { email: string }[]).map((row) => row.email)].filter((value): value is string => Boolean(value)).map((value) => value.toLowerCase()))];
        recipient = emails.join(", ") || null;
        if (!emails.length) result = { channel, status: "skipped", error: "No email address." };
        else if (options.kind === "invoice_issued" && doc) {
          // New invoices go out as the standard invoice email with the PDF attached.
          result = (await emailBillingDocument(doc.id)) ? { channel, status: "sent" } : { channel, status: "failed", error: "Email not sent (is Resend set up?)." };
        } else {
          const body = fill(preset.email, values);
          const ok = await sendEmail({
            to: emails,
            subject: fill(preset.subject, values),
            text: body,
            branded: {
              stamp: options.kind.startsWith("overdue") || options.kind.startsWith("due") || options.kind === "manual" ? "PAYMENT REMINDER" : "LYNVO",
              heading: fill(preset.subject, values),
              paragraphs: body.split(/\n{2,}/),
              button: doc ? { label: "View invoice", url: values.pay_link } : undefined,
            },
          });
          result = ok ? { channel, status: "sent" } : { channel, status: "failed", error: "Email not sent (is Resend set up?)." };
        }
      } else if (channel === "whatsapp") {
        recipient = client.phone;
        if (!client.phone) result = { channel, status: "skipped", error: "No phone number." };
        else if (!(await isConnected("whatsapp"))) result = { channel, status: "skipped", error: "WhatsApp isn't connected." };
        else {
          const { contact } = await contactFor(client.phone, client.contact_name || client.name);
          if (contact.opted_out) result = { channel, status: "skipped", error: "They opted out of WhatsApp messages." };
          else if (windowOpen(contact.last_inbound_at)) {
            const sent = await sendText(contact, fill(preset.whatsapp, values), { automated: !options.sentBy, sentBy: options.sentBy ?? null });
            result = sent.ok ? { channel, status: "sent" } : { channel, status: "failed", error: sent.error };
          } else if (preset.template) {
            const sent = await sendTemplate(contact, { name: preset.template, language: messages.templateLanguage, params: [values.client, values.amount, values.invoice_number || "-", values.due_date || "-"] }, options.sentBy ?? null);
            result = sent.ok ? { channel, status: "sent" } : { channel, status: "failed", error: sent.error };
          } else result = { channel, status: "skipped", error: "No approved WhatsApp template for this message, and no open chat." };
        }
      } else {
        recipient = client.phone;
        if (!client.phone) result = { channel, status: "skipped", error: "No phone number." };
        else {
          const sent = await sendSms(client.phone, fill(preset.sms, values));
          result = sent.ok ? { channel, status: "sent" } : { channel, status: "failed", error: sent.error };
        }
      }
    } catch (error) {
      result = { channel, status: "failed", error: error instanceof Error ? error.message : "Unknown error" };
    }
    results.push(result);
    await getDb()
      .prepare(
        "insert or ignore into client_notifications (id, client_id, document_id, subscription_id, kind, channel, recipient, status, error, sent_by) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(crypto.randomUUID(), client.id, options.documentId ?? null, options.subscriptionId ?? null, options.kind, channel, recipient, result.status, result.error?.slice(0, 500) ?? null, options.sentBy ?? null)
      .run();
  }
  return results;
}

// ---------------------------------------------------------------- maintenance invoices

/** Raises the next period's invoice for a subscription and moves its next date on. */
export async function raiseSubscriptionInvoice(db: Db, subscriptionId: string, actorId: string | null, issue: boolean): Promise<{ id: string; number: string; clientId: string } | { error: string }> {
  const { data: row } = await db.from("client_subscriptions").select("*, clients(name, email, phone, address, gstin, region)").eq("id", subscriptionId).maybeSingle();
  if (!row) return { error: "Subscription not found." };
  const subscription = row as SubscriptionRow;
  const client = (subscription.clients ?? {}) as Record<string, any>;
  if (subscription.status !== "active") return { error: "Only active subscriptions can be invoiced." };

  const periodStart: string = subscription.next_invoice_on ?? todayIso();
  const months = cycleMonths(subscription.cycle);
  const periodEnd = addDays(addMonths(periodStart, months), -1);
  const fmt = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const today = todayIso();
  const invoiceTerms = await getSetting(db, "billing_invoice_terms");

  const result = await insertDocument(
    db,
    {
      doc_type: "invoice",
      status: issue ? "sent" : "draft",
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
      engagement_id: subscription.engagement_id ?? null,
    },
    [
      {
        name: subscription.name,
        description: [subscription.description, `Service period: ${fmt(periodStart)} – ${fmt(periodEnd)}`].filter(Boolean).join("\n"),
        category: subscription.category ?? "Maintenance",
        recurring: "one_time",
        unit: months === 12 ? "year" : months === 1 ? "month" : `${months} months`,
        hsn_sac: null,
        quantity: 1,
        unit_price: Number(subscription.amount),
        tax_rate: Number(subscription.tax_rate),
        line_total: Number(subscription.amount),
      },
    ],
    (actorId ?? subscription.created_by ?? null) as string,
  );
  if ("error" in result) return result;
  await db
    .from("client_subscriptions")
    .update({ next_invoice_on: addMonths(periodStart, months), last_invoice_id: result.id, updated_at: new Date().toISOString() })
    .eq("id", subscriptionId);
  return { ...result, clientId: subscription.client_id };
}

/** The dates of a maintenance plan that starts free: free for `freeMonths` after go-live, billed from the day after. */
export function maintenanceDates(goLive: string, freeMonths: number) {
  const freeUntil = freeMonths > 0 ? addDays(addMonths(goLive, freeMonths), -1) : addDays(goLive, -1);
  return { freeUntil: freeMonths > 0 ? freeUntil : null, firstInvoice: addDays(freeUntil, 1) };
}

// ---------------------------------------------------------------- the daily job

const RUN_KEY = "billing_automation_day";

/**
 * Once a day (from 9:00 IST): free-period notices, automatic maintenance
 * invoices, and reminders before and after due dates. Each step is limited so
 * one run stays well inside the Worker's time.
 */
export async function runBillingAutomation(force = false) {
  const db = createAdminClient();
  const now = new Date();
  const today = todayIso();
  if (!force) {
    if (now.getUTCHours() * 60 + now.getUTCMinutes() < 3 * 60 + 30) return { skipped: "before 9:00 IST" };
    const { data } = await db.from("site_settings").select("value").eq("key", RUN_KEY).maybeSingle();
    if ((data as { value?: { text?: string } } | null)?.value?.text === today) return { skipped: "already ran today" };
  }
  await db.from("site_settings").upsert({ key: RUN_KEY, value: { text: today }, updated_at: now.toISOString() }, { onConflict: "key" });

  const summary = { freeNotices: 0, invoices: 0, reminders: 0, errors: [] as string[] };
  const paused = new Set(
    (((await db.from("clients").select("id").eq("reminders_paused", true)).data ?? []) as { id: string }[]).map((row) => row.id),
  );

  // 1. Free maintenance ends within a week: tell the client once.
  const { data: ending } = await db
    .from("client_subscriptions")
    .select("id, client_id, free_until")
    .eq("status", "active")
    .is("free_notice_sent_at", null)
    .gte("free_until", today)
    .lte("free_until", addDays(today, 7))
    .limit(30);
  for (const sub of (ending ?? []) as { id: string; client_id: string }[]) {
    if (!paused.has(sub.client_id)) {
      const results = await notifyClient({ clientId: sub.client_id, kind: "free_ending", subscriptionId: sub.id });
      summary.freeNotices += results.filter((result) => result.status === "sent").length;
    }
    await db.from("client_subscriptions").update({ free_notice_sent_at: now.toISOString() }).eq("id", sub.id);
  }

  // 2. Maintenance invoices that are due: raise, issue and send them.
  const { data: due } = await db
    .from("client_subscriptions")
    .select("id, client_id")
    .eq("status", "active")
    .eq("auto_invoice", true)
    .lte("next_invoice_on", today)
    .order("next_invoice_on", { ascending: true })
    .limit(20);
  for (const sub of (due ?? []) as { id: string; client_id: string }[]) {
    const raised = await raiseSubscriptionInvoice(db, sub.id, null, true);
    if ("error" in raised) {
      summary.errors.push(`${sub.id}: ${raised.error}`);
      continue;
    }
    summary.invoices += 1;
    if (!paused.has(sub.client_id)) await notifyClient({ clientId: sub.client_id, kind: "invoice_issued", documentId: raised.id, subscriptionId: sub.id });
  }

  // 3. Reminders on invoices with money owed.
  const { data: open } = await db
    .from("billing_documents")
    .select("id, client_id, due_date, balance_due, status")
    .eq("doc_type", "invoice")
    .in("status", ["sent", "partially_paid", "overdue"])
    .gt("balance_due", 0)
    .gte("due_date", addDays(today, -45))
    .lte("due_date", addDays(today, 3))
    .limit(200);
  for (const doc of (open ?? []) as { id: string; client_id: string | null; due_date: string }[]) {
    if (!doc.client_id || paused.has(doc.client_id)) continue;
    const late = daysBetween(doc.due_date, today);
    const kind = late < 0 ? "due_soon" : late === 0 ? "due_today" : late >= 30 ? "overdue_30" : late >= 10 ? "overdue_10" : late >= 3 ? "overdue_3" : null;
    if (!kind) continue;
    const results = await notifyClient({ clientId: doc.client_id, kind: kind as MessageKind, documentId: doc.id });
    summary.reminders += results.filter((result) => result.status === "sent").length;
  }

  return summary;
}
