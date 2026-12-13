import "server-only";

import { GRAPH } from "@/lib/growth/config";

/**
 * Checks and one-click fixes for the Meta (WhatsApp / Facebook / Instagram)
 * setup, used by LYNVO OS → Connections. Every call reports Meta's own error
 * text, which is usually the fastest way to see what's missing.
 */

type GraphError = { error?: { message?: string; code?: number; error_subcode?: number; type?: string } };

async function graph<T>(path: string, token: string, init: RequestInit = {}): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const response = await fetch(`${GRAPH}/${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await response.json().catch(() => ({}))) as T & GraphError;
    if (!response.ok || data.error) return { ok: false, error: explain(data.error?.message ?? `HTTP ${response.status}`, data.error?.code) };
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Meta's messages are terse; add the usual fix. */
function explain(message: string, code?: number) {
  if (code === 190) return `${message} — the access token is invalid or expired. Create a permanent System User token (step 4).`;
  if (code === 100 && /does not exist|missing permissions/i.test(message)) return `${message} — check the ID, and that the System User was given this asset with Full control (step 4).`;
  if (code === 10 || code === 200) return `${message} — the token is missing a permission. Generate it again with the permissions listed in step 4.`;
  return message;
}

export type PhoneCheck = { displayPhone: string; verifiedName: string; quality: string; nameStatus: string; platform: string; throughput: string };

/** Token + phone number ID: is this the number we think it is, and can it send? */
export async function checkPhoneNumber(token: string, phoneNumberId: string) {
  const result = await graph<{ display_phone_number?: string; verified_name?: string; quality_rating?: string; name_status?: string; platform_type?: string; throughput?: { level?: string } }>(
    `${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating,name_status,platform_type,throughput`,
    token
  );
  if (!result.ok) return result;
  const data = result.data;
  return {
    ok: true as const,
    data: {
      displayPhone: data.display_phone_number ?? "?",
      verifiedName: data.verified_name ?? "?",
      quality: data.quality_rating ?? "UNKNOWN",
      nameStatus: data.name_status ?? "UNKNOWN",
      platform: data.platform_type ?? "UNKNOWN",
      throughput: data.throughput?.level ?? "STANDARD",
    } satisfies PhoneCheck,
  };
}

/**
 * Meta only delivers a WhatsApp account's messages to apps subscribed to it.
 * Forgetting this is the most common reason "the webhook verified but no
 * messages arrive".
 */
export async function subscribedApps(token: string, wabaId: string) {
  const result = await graph<{ data?: { whatsapp_business_api_data?: { name?: string; id?: string } }[] }>(`${encodeURIComponent(wabaId)}/subscribed_apps`, token);
  if (!result.ok) return result;
  return { ok: true as const, data: (result.data.data ?? []).map((entry) => entry.whatsapp_business_api_data?.name ?? entry.whatsapp_business_api_data?.id ?? "app") };
}

export async function subscribeApp(token: string, wabaId: string) {
  const result = await graph<{ success?: boolean }>(`${encodeURIComponent(wabaId)}/subscribed_apps`, token, { method: "POST" });
  if (!result.ok) return result;
  return { ok: true as const, data: Boolean(result.data.success) };
}

export type Template = { name: string; language: string; status: string; category: string; body: string; variables: number };

export async function listTemplates(token: string, wabaId: string) {
  const result = await graph<{ data?: { name: string; language: string; status: string; category: string; components?: { type: string; text?: string }[] }[] }>(
    `${encodeURIComponent(wabaId)}/message_templates?fields=name,language,status,category,components&limit=100`,
    token
  );
  if (!result.ok) return result;
  return {
    ok: true as const,
    data: (result.data.data ?? []).map((template) => {
      const body = template.components?.find((component) => component.type === "BODY")?.text ?? "";
      return { name: template.name, language: template.language, status: template.status, category: template.category, body, variables: new Set(body.match(/\{\{\d+\}\}/g) ?? []).size } satisfies Template;
    }),
  };
}

export type PageOption = { id: string; name: string; token: string; instagramId: string | null; instagramUsername: string | null };

/** The Facebook Pages this token manages, each with its own Page token and linked Instagram account. */
export async function listPages(token: string) {
  const result = await graph<{ data?: { id: string; name: string; access_token?: string; instagram_business_account?: { id: string; username?: string } }[] }>(
    "me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=50",
    token
  );
  if (!result.ok) return result;
  return {
    ok: true as const,
    data: (result.data.data ?? [])
      .filter((page) => page.access_token)
      .map((page) => ({ id: page.id, name: page.name, token: page.access_token!, instagramId: page.instagram_business_account?.id ?? null, instagramUsername: page.instagram_business_account?.username ?? null }) satisfies PageOption),
  };
}

export async function checkPage(pageId: string, pageToken: string) {
  return graph<{ id: string; name: string }>(`${encodeURIComponent(pageId)}?fields=id,name`, pageToken);
}

export async function checkTelegram(token: string, channel: string) {
  try {
    const me = (await (await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(10_000) })).json()) as { ok: boolean; result?: { username?: string }; description?: string };
    if (!me.ok) return { ok: false as const, error: me.description ?? "Invalid bot token" };
    const chat = (await (await fetch(`https://api.telegram.org/bot${token}/getChat?chat_id=${encodeURIComponent(channel)}`, { signal: AbortSignal.timeout(10_000) })).json()) as {
      ok: boolean;
      result?: { title?: string };
      description?: string;
    };
    if (!chat.ok) return { ok: false as const, error: `${chat.description ?? "Channel not found"} — add @${me.result?.username} to the channel as an admin.` };
    return { ok: true as const, data: `@${me.result?.username} can post to ${chat.result?.title ?? channel}` };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function checkTwilio(accountSid: string, authToken: string) {
  try {
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}.json`, {
      headers: { Authorization: `Basic ${btoa(`${accountSid}:${authToken}`)}` },
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await response.json().catch(() => ({}))) as { friendly_name?: string; status?: string; message?: string };
    if (!response.ok) return { ok: false as const, error: data.message ?? `HTTP ${response.status}` };
    return { ok: true as const, data: `${data.friendly_name ?? "Account"} (${data.status ?? "active"})` };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : String(error) };
  }
}
