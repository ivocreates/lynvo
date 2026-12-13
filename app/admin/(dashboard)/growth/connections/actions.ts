"use server";

import { revalidatePath } from "next/cache";
import { recordAudit, requireAdmin } from "@/lib/auth";
import { getSecrets, isSecretName, setSecret, type SecretName } from "@/lib/secrets";
import { GRAPH, toE164Digits } from "@/lib/growth/config";
import { checkPage, checkPhoneNumber, checkTelegram, checkTwilio, listPages, listTemplates, subscribeApp, subscribedApps, type PageOption } from "@/lib/growth/meta-setup";

export type Outcome<T = string> = { ok: true; data: T } | { ok: false; error: string };

/**
 * Save the fields of one connection. An empty field keeps what is saved,
 * unless "clear" lists it.
 */
export async function saveConnection(values: Record<string, string>, clear: string[] = []): Promise<Outcome> {
  const actor = await requireAdmin();
  const changed: string[] = [];
  for (const [name, value] of Object.entries(values)) {
    if (!isSecretName(name) || !value.trim()) continue;
    if (value.length > 4000) return { ok: false, error: `${name} is too long.` };
    await setSecret(name, value, actor.id);
    changed.push(name);
  }
  for (const name of clear) {
    if (!isSecretName(name)) continue;
    await setSecret(name, "", actor.id);
    changed.push(name);
  }
  await recordAudit("update", "integration_secrets", null, { names: changed });
  revalidatePath("/admin/growth", "layout");
  return { ok: true, data: changed.length ? `Saved ${changed.length} value${changed.length === 1 ? "" : "s"}.` : "Nothing to save." };
}

/** A random verify token for the WhatsApp webhook (Meta asks you to invent one). */
export async function generateVerifyToken(): Promise<Outcome> {
  const actor = await requireAdmin();
  const token = `lynvo-${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
  await setSecret("WHATSAPP_VERIFY_TOKEN", token, actor.id);
  revalidatePath("/admin/growth/connections");
  return { ok: true, data: token };
}

/** Shows the verify token so it can be pasted into Meta. Admins only. */
export async function revealVerifyToken(): Promise<Outcome> {
  await requireAdmin();
  const { WHATSAPP_VERIFY_TOKEN } = await getSecrets(["WHATSAPP_VERIFY_TOKEN"]);
  return WHATSAPP_VERIFY_TOKEN ? { ok: true, data: WHATSAPP_VERIFY_TOKEN } : { ok: false, error: "Generate a verify token first." };
}

export type WhatsAppReport = {
  phone: Outcome<{ displayPhone: string; verifiedName: string; quality: string; nameStatus: string; platform: string; throughput: string }>;
  subscribed: Outcome<string[]> | null;
  templates: Outcome<{ name: string; language: string; status: string; category: string; variables: number }[]> | null;
  missing: SecretName[];
};

/** Runs every check at once and reports what's done and what's missing. */
export async function testWhatsApp(): Promise<WhatsAppReport> {
  await requireAdmin();
  const v = await getSecrets(["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_BUSINESS_ACCOUNT_ID", "WHATSAPP_VERIFY_TOKEN", "META_APP_SECRET"]);
  const missing = (Object.keys(v) as SecretName[]).filter((name) => !v[name as keyof typeof v]);
  if (!v.WHATSAPP_TOKEN || !v.WHATSAPP_PHONE_NUMBER_ID) {
    return { phone: { ok: false, error: "Paste the access token and phone number ID first (step 5)." }, subscribed: null, templates: null, missing };
  }
  const [phone, subscribed, templates] = await Promise.all([
    checkPhoneNumber(v.WHATSAPP_TOKEN, v.WHATSAPP_PHONE_NUMBER_ID),
    v.WHATSAPP_BUSINESS_ACCOUNT_ID ? subscribedApps(v.WHATSAPP_TOKEN, v.WHATSAPP_BUSINESS_ACCOUNT_ID) : Promise.resolve(null),
    v.WHATSAPP_BUSINESS_ACCOUNT_ID ? listTemplates(v.WHATSAPP_TOKEN, v.WHATSAPP_BUSINESS_ACCOUNT_ID) : Promise.resolve(null),
  ]);
  return {
    phone,
    subscribed,
    templates: templates && (templates.ok ? { ok: true, data: templates.data.map(({ name, language, status, category, variables }) => ({ name, language, status, category, variables })) } : templates),
    missing,
  };
}

export async function subscribeWhatsAppApp(): Promise<Outcome> {
  await requireAdmin();
  const v = await getSecrets(["WHATSAPP_TOKEN", "WHATSAPP_BUSINESS_ACCOUNT_ID"]);
  if (!v.WHATSAPP_TOKEN || !v.WHATSAPP_BUSINESS_ACCOUNT_ID) return { ok: false, error: "Paste the access token and WhatsApp Business Account ID first." };
  const result = await subscribeApp(v.WHATSAPP_TOKEN, v.WHATSAPP_BUSINESS_ACCOUNT_ID);
  return result.ok ? { ok: true, data: result.data ? "Subscribed: messages will now reach LYNVO OS." : "Meta did not confirm. Try again." } : result;
}

/** Sends the approved hello_world template (or another) to a number, to prove sending works. */
export async function sendTestTemplate(to: string, template = "hello_world", language = "en_US"): Promise<Outcome> {
  await requireAdmin();
  const v = await getSecrets(["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"]);
  const phone = toE164Digits(to);
  if (phone.length < 11) return { ok: false, error: "Enter the number with country code, e.g. 9198XXXXXXXX." };
  try {
    const response = await fetch(`${GRAPH}/${v.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${v.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: phone, type: "template", template: { name: template, language: { code: language } } }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await response.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; error_data?: { details?: string } } };
    if (!response.ok || !data.messages?.length) return { ok: false, error: data.error?.error_data?.details || data.error?.message || `HTTP ${response.status}` };
    return { ok: true, data: `Sent to +${phone}. It should arrive within a minute.` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Lists the Facebook Pages (and linked Instagram accounts) the pasted token can manage. */
export async function findPages(userOrSystemToken: string): Promise<Outcome<Omit<PageOption, "token">[]>> {
  await requireAdmin();
  const token = userOrSystemToken.trim() || (await getSecrets(["WHATSAPP_TOKEN"])).WHATSAPP_TOKEN;
  if (!token) return { ok: false, error: "Paste a token first." };
  const result = await listPages(token);
  if (!result.ok) return result;
  if (!result.data.length) return { ok: false, error: "This token manages no Pages. In Business settings → System users, add your Facebook Page as an asset, then generate the token again." };
  return { ok: true, data: result.data.map(({ token: _token, ...page }) => page) };
}

/** Saves the chosen Page's own token, its ID and its Instagram account in one go. */
export async function usePage(userOrSystemToken: string, pageId: string): Promise<Outcome> {
  const actor = await requireAdmin();
  const token = userOrSystemToken.trim() || (await getSecrets(["WHATSAPP_TOKEN"])).WHATSAPP_TOKEN;
  const result = await listPages(token);
  if (!result.ok) return result;
  const page = result.data.find((entry) => entry.id === pageId);
  if (!page) return { ok: false, error: "That Page is not available with this token." };
  await setSecret("META_PAGE_ID", page.id, actor.id);
  await setSecret("META_PAGE_TOKEN", page.token, actor.id);
  await setSecret("INSTAGRAM_ACCOUNT_ID", page.instagramId ?? "", actor.id);
  await recordAudit("update", "integration_secrets", null, { names: ["META_PAGE_ID", "META_PAGE_TOKEN", "INSTAGRAM_ACCOUNT_ID"] });
  revalidatePath("/admin/growth", "layout");
  return {
    ok: true,
    data: page.instagramId
      ? `Connected ${page.name} and Instagram @${page.instagramUsername ?? page.instagramId}.`
      : `Connected ${page.name}. No Instagram account is linked to this Page: link one in the Page settings (Linked accounts), then choose the Page again.`,
  };
}

export async function testFacebook(): Promise<Outcome> {
  await requireAdmin();
  const v = await getSecrets(["META_PAGE_ID", "META_PAGE_TOKEN"]);
  if (!v.META_PAGE_ID || !v.META_PAGE_TOKEN) return { ok: false, error: "No Page connected yet." };
  const result = await checkPage(v.META_PAGE_ID, v.META_PAGE_TOKEN);
  return result.ok ? { ok: true, data: `Can post to ${result.data.name}.` } : result;
}

export async function testTelegramConnection(): Promise<Outcome> {
  await requireAdmin();
  const v = await getSecrets(["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHANNEL"]);
  if (!v.TELEGRAM_BOT_TOKEN || !v.TELEGRAM_CHANNEL) return { ok: false, error: "Save the bot token and channel first." };
  return checkTelegram(v.TELEGRAM_BOT_TOKEN, v.TELEGRAM_CHANNEL);
}

export async function testTwilioConnection(): Promise<Outcome> {
  await requireAdmin();
  const v = await getSecrets(["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN"]);
  if (!v.TWILIO_ACCOUNT_SID || !v.TWILIO_AUTH_TOKEN) return { ok: false, error: "Save the Account SID and Auth Token first." };
  return checkTwilio(v.TWILIO_ACCOUNT_SID, v.TWILIO_AUTH_TOKEN);
}

/** A long random key for the phone webhooks (the provider calls our URL with it). */
export async function generateVoiceSecret(): Promise<Outcome> {
  const actor = await requireAdmin();
  const secret = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  await setSecret("TELEPHONY_WEBHOOK_SECRET", secret, actor.id);
  revalidatePath("/admin/growth", "layout");
  return { ok: true, data: secret };
}

/** The phone webhook URLs carry the key; shown to admins on request. */
export async function revealVoiceKey(): Promise<Outcome> {
  await requireAdmin();
  const { TELEPHONY_WEBHOOK_SECRET } = await getSecrets(["TELEPHONY_WEBHOOK_SECRET"]);
  return TELEPHONY_WEBHOOK_SECRET ? { ok: true, data: TELEPHONY_WEBHOOK_SECRET } : { ok: false, error: "Generate the webhook key first." };
}
