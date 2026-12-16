import "server-only";

import { createAdminClient } from "@/lib/db/server";

/**
 * Keys and tokens pasted in LYNVO OS → Connections (migration 0012).
 *
 * Stored encrypted (AES-GCM, 256-bit key derived from BETTER_AUTH_SECRET), so
 * a database export alone does not reveal them. A Worker secret with the same
 * name is the fallback, so anything set with `wrangler secret put` keeps
 * working. Only admin-checked server code calls these functions.
 */

export const SECRET_NAMES = [
  "WHATSAPP_TOKEN",
  "WHATSAPP_PHONE_NUMBER_ID",
  "WHATSAPP_BUSINESS_ACCOUNT_ID",
  "WHATSAPP_VERIFY_TOKEN",
  "META_APP_SECRET",
  "META_PAGE_ID",
  "META_PAGE_TOKEN",
  "INSTAGRAM_ACCOUNT_ID",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_CHANNEL",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_NUMBER",
  "TELEPHONY_WEBHOOK_SECRET",
  "GOOGLE_PLACES_API_KEY",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_DRIVE_REFRESH_TOKEN",
  "HUNTER_API_KEY",
  "REOON_API_KEY",
  "DEVTO_API_KEY",
  "RESEND_WEBHOOK_SECRET",
] as const;
export type SecretName = (typeof SECRET_NAMES)[number];
export const isSecretName = (value: string): value is SecretName => (SECRET_NAMES as readonly string[]).includes(value);

/** Values that are not secret (IDs, numbers, channel names) may be shown in full. */
const PUBLIC_VALUES = new Set<SecretName>(["WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_BUSINESS_ACCOUNT_ID", "META_PAGE_ID", "INSTAGRAM_ACCOUNT_ID", "TELEGRAM_CHANNEL", "TWILIO_NUMBER", "TWILIO_ACCOUNT_SID", "GOOGLE_CLIENT_ID"]);

const encoder = new TextEncoder();
const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

let keyPromise: Promise<CryptoKey> | null = null;
function key() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set, so saved connections can't be encrypted.");
  keyPromise ??= crypto.subtle
    .digest("SHA-256", encoder.encode(`lynvo-integration-secrets:${secret}`))
    .then((raw) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]));
  return keyPromise;
}

async function encrypt(value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), encoder.encode(value));
  return { value: toB64(new Uint8Array(cipher)), iv: toB64(iv) };
}

async function decrypt(value: string, iv: string) {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(iv) }, await key(), fromB64(value));
  return new TextDecoder().decode(plain);
}

// One isolate serves many requests: keep decrypted values for a short while.
let cache: { at: number; values: Map<string, string> } | null = null;
const TTL = 30_000;

async function saved(): Promise<Map<string, string>> {
  if (cache && Date.now() - cache.at < TTL) return cache.values;
  const values = new Map<string, string>();
  const { data } = await createAdminClient().from("integration_secrets").select("name, value, iv");
  for (const row of (data ?? []) as { name: string; value: string; iv: string }[]) {
    try {
      values.set(row.name, await decrypt(row.value, row.iv));
    } catch {
      // Encrypted with a different BETTER_AUTH_SECRET: treat as not set.
    }
  }
  cache = { at: Date.now(), values };
  return values;
}

/** The value of a key: saved in the app first, then the Worker secret, else "". */
export async function getSecret(name: SecretName) {
  return ((await saved()).get(name) ?? process.env[name] ?? "").trim();
}

export async function getSecrets<T extends SecretName>(names: readonly T[]): Promise<Record<T, string>> {
  const values = await saved();
  return Object.fromEntries(names.map((name) => [name, (values.get(name) ?? process.env[name] ?? "").trim()])) as Record<T, string>;
}

export async function setSecret(name: SecretName, value: string, by: string | null) {
  const trimmed = value.trim();
  const db = createAdminClient();
  if (!trimmed) {
    await db.from("integration_secrets").delete().eq("name", name);
  } else {
    const sealed = await encrypt(trimmed);
    const hint = PUBLIC_VALUES.has(name) ? trimmed : trimmed.length > 8 ? `••••${trimmed.slice(-4)}` : "••••";
    await db
      .from("integration_secrets")
      .upsert({ name, value: sealed.value, iv: sealed.iv, hint, updated_by: by, updated_at: new Date().toISOString() }, { onConflict: "name" });
  }
  cache = null;
}

/** What the Connections page shows: where each value comes from, never the secret itself. */
export async function secretStatus(): Promise<Record<SecretName, { source: "app" | "worker" | "none"; hint: string | null }>> {
  const { data } = await createAdminClient().from("integration_secrets").select("name, hint");
  const rows = new Map(((data ?? []) as { name: string; hint: string | null }[]).map((row) => [row.name, row.hint]));
  return Object.fromEntries(
    SECRET_NAMES.map((name) => {
      if (rows.has(name)) return [name, { source: "app", hint: rows.get(name) ?? null }];
      const fromEnv = (process.env[name] ?? "").trim();
      if (fromEnv) return [name, { source: "worker", hint: PUBLIC_VALUES.has(name) ? fromEnv : `••••${fromEnv.slice(-4)}` }];
      return [name, { source: "none", hint: null }];
    })
  ) as Record<SecretName, { source: "app" | "worker" | "none"; hint: string | null }>;
}
