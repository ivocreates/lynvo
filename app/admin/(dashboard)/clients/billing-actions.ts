"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, recordAudit, requireAdmin, requireAnyPermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { PAYMENT_METHODS } from "@/lib/admin/billing";
import { notifyClient, runBillingAutomation } from "@/lib/client-billing";
import { CLIENT_MESSAGES_KEY, MESSAGE_KINDS, NOTIFY_CHANNELS, readMessages } from "@/lib/client-messages";

const ID = /^[\w-]{1,64}$/;
const flag = (path: string, value: string) => `${path}${path.includes("?") ? "&" : "?"}${value}`;

/** Which payment methods a client may use, their preferred one, and how they hear from us. */
export async function saveClientPaymentPrefs(formData: FormData) {
  await requireAnyPermission(["clients.manage", "billing.manage"]);
  const clientId = String(formData.get("client_id") ?? "");
  if (!ID.test(clientId)) return;
  const target = `/admin/clients/${clientId}/account`;
  const known = PAYMENT_METHODS.map((method) => method.value);
  const methods = formData.getAll("payment_methods").map(String).filter((method) => known.includes(method));
  if (!methods.length) redirect(flag(target, `error=${encodeURIComponent("Allow at least one way to pay.")}`));
  const preferred = String(formData.get("preferred_payment") ?? "");
  const channels = formData
    .getAll("notify_channels")
    .map(String)
    .filter((channel) => NOTIFY_CHANNELS.some((entry) => entry.value === channel));

  await createAdminClient()
    .from("clients")
    .update({
      payment_methods: methods,
      preferred_payment: methods.includes(preferred) ? preferred : null,
      notify_channels: channels,
      reminders_paused: formData.get("reminders_paused") === "on",
      updated_at: new Date().toISOString(),
    })
    .eq("id", clientId);
  await recordAudit("update", "clients", clientId, { payment_methods: methods, notify_channels: channels });
  revalidatePath(target);
  revalidatePath("/admin/clients");
  redirect(flag(target, "saved=1"));
}

/** "Send reminder now" on a client: the manual preset, about one invoice or their whole balance. */
export async function sendClientReminder(formData: FormData) {
  const profile = await requireAnyPermission(["clients.manage", "billing.manage"]);
  const clientId = String(formData.get("client_id") ?? "");
  if (!ID.test(clientId)) return;
  const target = `/admin/clients/${clientId}/account`;
  const documentId = String(formData.get("document_id") ?? "");
  const kind = String(formData.get("kind") ?? "manual");
  const channels = formData
    .getAll("channels")
    .map(String)
    .filter((channel) => NOTIFY_CHANNELS.some((entry) => entry.value === channel));
  if (!channels.length) redirect(flag(target, `error=${encodeURIComponent("Pick at least one channel.")}`));

  const results = await notifyClient({
    clientId,
    kind: MESSAGE_KINDS.some((entry) => entry.value === kind) && kind !== "overdue" ? (kind as "manual") : "manual",
    documentId: ID.test(documentId) ? documentId : null,
    channels,
    sentBy: profile.id,
  });
  await recordAudit("remind", "clients", clientId, { channels, document: documentId || null });
  revalidatePath(target);
  const sent = results.filter((result) => result.status === "sent").map((result) => result.channel);
  const problems = results.filter((result) => result.status !== "sent").map((result) => `${result.channel}: ${result.error ?? result.status}`);
  if (!sent.length) redirect(flag(target, `error=${encodeURIComponent(problems.join(" · ") || "Nothing was sent.")}`));
  redirect(flag(target, `reminded=${encodeURIComponent(sent.join(", "))}${problems.length ? `&error=${encodeURIComponent(problems.join(" · "))}` : ""}`));
}

/** Runs today's reminders and maintenance invoices now instead of waiting for 9:00. */
export async function runRemindersNow() {
  await requireAdmin();
  const summary = await runBillingAutomation(true);
  await recordAudit("run", "billing_automation", null, summary as Record<string, unknown>);
  revalidatePath("/admin/clients");
  const text = "skipped" in summary ? String(summary.skipped) : `${summary.invoices} invoice(s) raised, ${summary.reminders + summary.freeNotices} message(s) sent${summary.errors.length ? `, ${summary.errors.length} problem(s)` : ""}.`;
  redirect(`/admin/clients?ran=${encodeURIComponent(text)}`);
}

/** Billing → Client messages: the preset texts. */
export async function saveClientMessages(formData: FormData) {
  const profile = await requireAnyPermission(["billing.manage"]);
  if (!(await can(profile, "billing.manage"))) return;
  const current = readMessages(null);
  const presets = Object.fromEntries(
    MESSAGE_KINDS.map((kind) => [
      kind.value,
      Object.fromEntries(
        (["subject", "email", "whatsapp", "template", "sms"] as const).map((field) => [
          field,
          String(formData.get(`${kind.value}.${field}`) ?? current.presets[kind.value][field])
            .replace(/\r\n/g, "\n")
            .slice(0, field === "email" ? 4000 : 1000),
        ]),
      ),
    ]),
  );
  const templateLanguage = String(formData.get("templateLanguage") ?? "en").trim().slice(0, 12) || "en";
  await createAdminClient()
    .from("site_settings")
    .upsert({ key: CLIENT_MESSAGES_KEY, value: { templateLanguage, presets }, updated_at: new Date().toISOString() }, { onConflict: "key" });
  await recordAudit("update", "site_settings", null, { scope: "client_messages" });
  revalidatePath("/admin/billing/messages");
  redirect("/admin/billing/messages?saved=1");
}
