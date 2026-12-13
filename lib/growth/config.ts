import "server-only";

import { createAdminClient } from "@/lib/db/server";
import { getSecrets } from "@/lib/secrets";

/**
 * Growth tools: lead finder, WhatsApp, social publishing, phone IVR.
 * Keys and tokens are pasted in LYNVO OS → Connections (stored encrypted, see
 * lib/secrets.ts) or set as Worker secrets; never in wrangler.toml. Behaviour
 * the team can change lives in site_settings under GROWTH_KEY.
 * Setup steps for every secret: docs/app/GROWTH-TOOLS.md.
 */

const env = (name: string) => (process.env[name] ?? "").trim();

export const GROWTH_KEY = "growth_config";

export type IvrOption = { digit: string; label: string; action: "forward" | "ai" | "voicemail" | "message"; target: string };

export type GrowthConfig = {
  whatsapp: {
    /** The AI answers questions in the 24h window until a person replies. */
    autoReply: boolean;
    /** First message to a new number. */
    welcome: string;
    /** Sent when the customer asks for a person, or the AI is unsure. */
    handoff: string;
    /** Create a CRM lead for every new number that writes in. */
    createLeads: boolean;
  };
  ivr: {
    greeting: string;
    options: IvrOption[];
    /** Said when nobody presses anything. */
    fallback: "ai" | "voicemail" | "forward";
    forwardTo: string;
    /** Twilio voice name, e.g. Polly.Aditi (Indian English) or alice. */
    voice: string;
    language: string;
  };
  social: {
    brandVoice: string;
    hashtags: string;
  };
};

export const DEFAULT_CONFIG: GrowthConfig = {
  whatsapp: {
    autoReply: true,
    welcome:
      "Hi! Thanks for messaging LYNVO 👋 We build websites, brands and software for businesses. Tell us what you need and we'll help. Reply STOP any time to stop messages.",
    handoff: "Thanks! A member of our team will reply here shortly (Mon–Sat, 10am–7pm IST).",
    createLeads: true,
  },
  ivr: {
    greeting: "Hello, and thank you for calling LYNVO Creative Solutions.",
    options: [
      { digit: "1", label: "discuss a new website, branding or design project", action: "ai", target: "" },
      { digit: "2", label: "get support on an existing project", action: "forward", target: "" },
      { digit: "3", label: "leave a message", action: "voicemail", target: "" },
    ],
    fallback: "ai",
    forwardTo: "",
    voice: "Polly.Aditi",
    language: "en-IN",
  },
  social: {
    brandVoice:
      "Friendly, clear and confident. Plain language for small-business owners. No hype, no fake numbers or client names, at most two emojis.",
    hashtags: "#LYNVO #WebDesign #Branding #SmallBusiness #India",
  },
};

export async function getGrowthConfig(): Promise<GrowthConfig> {
  const { data } = await createAdminClient().from("site_settings").select("value").eq("key", GROWTH_KEY).maybeSingle();
  const saved = ((data as { value: Partial<GrowthConfig> | null } | null)?.value ?? {}) as Partial<GrowthConfig>;
  return {
    whatsapp: { ...DEFAULT_CONFIG.whatsapp, ...(saved.whatsapp ?? {}) },
    ivr: { ...DEFAULT_CONFIG.ivr, ...(saved.ivr ?? {}), options: saved.ivr?.options ?? DEFAULT_CONFIG.ivr.options },
    social: { ...DEFAULT_CONFIG.social, ...(saved.social ?? {}) },
  };
}

export async function saveGrowthConfig(config: GrowthConfig) {
  return createAdminClient()
    .from("site_settings")
    .upsert({ key: GROWTH_KEY, value: config, updated_at: new Date().toISOString() }, { onConflict: "key" });
}

// ---------------------------------------------------------------- connections

export async function whatsappEnv() {
  const v = await getSecrets(["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_BUSINESS_ACCOUNT_ID", "WHATSAPP_VERIFY_TOKEN", "META_APP_SECRET"]);
  return { token: v.WHATSAPP_TOKEN, phoneNumberId: v.WHATSAPP_PHONE_NUMBER_ID, businessAccountId: v.WHATSAPP_BUSINESS_ACCOUNT_ID, verifyToken: v.WHATSAPP_VERIFY_TOKEN, appSecret: v.META_APP_SECRET };
}

export async function metaEnv() {
  const v = await getSecrets(["META_PAGE_ID", "META_PAGE_TOKEN", "INSTAGRAM_ACCOUNT_ID"]);
  return { pageId: v.META_PAGE_ID, pageToken: v.META_PAGE_TOKEN, instagramId: v.INSTAGRAM_ACCOUNT_ID };
}

export async function telegramEnv() {
  const v = await getSecrets(["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHANNEL"]);
  return { token: v.TELEGRAM_BOT_TOKEN, channel: v.TELEGRAM_CHANNEL };
}

export async function twilioEnv() {
  const v = await getSecrets(["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_NUMBER"]);
  return { accountSid: v.TWILIO_ACCOUNT_SID, authToken: v.TWILIO_AUTH_TOKEN, number: v.TWILIO_NUMBER };
}

export async function voiceSecret() {
  return (await getSecrets(["TELEPHONY_WEBHOOK_SECRET"])).TELEPHONY_WEBHOOK_SECRET;
}

/** Graph API version for WhatsApp, Facebook and Instagram calls. v26.0 was released 29 July 2026. */
export const GRAPH = `https://graph.facebook.com/${env("META_GRAPH_VERSION") || "v26.0"}`;

export type Connection = { key: string; name: string; connected: boolean; free: string; needs: string[] };

export async function connections(): Promise<Connection[]> {
  const [wa, meta, tg, tw, voice, extra] = await Promise.all([
    whatsappEnv(),
    metaEnv(),
    telegramEnv(),
    twilioEnv(),
    voiceSecret(),
    getSecrets(["GOOGLE_PLACES_API_KEY", "GOOGLE_DRIVE_REFRESH_TOKEN", "HUNTER_API_KEY", "REOON_API_KEY", "DEVTO_API_KEY"]),
  ]);
  return [
    {
      key: "ai",
      name: "AI writing, images & voice (Cloudflare Workers AI)",
      connected: true,
      free: "10,000 neurons a day, shared: roughly 100 images, or a dozen reel voice-overs, or hundreds of captions and replies",
      needs: [],
    },
    {
      key: "osm",
      name: "Lead finder: OpenStreetMap",
      connected: true,
      free: "Free, no key. Coverage varies by city",
      needs: [],
    },
    {
      key: "places",
      name: "Lead finder: Google Places (optional)",
      connected: Boolean(extra.GOOGLE_PLACES_API_KEY),
      free: "Free monthly allowance from Google; needs a billing account",
      needs: ["GOOGLE_PLACES_API_KEY"],
    },
    {
      key: "whatsapp",
      name: "WhatsApp Business (Meta Cloud API)",
      connected: Boolean(wa.token && wa.phoneNumberId && wa.verifyToken && wa.appSecret),
      free: "Replying inside the 24h customer window is free; templates outside it are charged per message",
      needs: ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_VERIFY_TOKEN", "META_APP_SECRET"],
    },
    {
      key: "facebook",
      name: "Facebook Page publishing",
      connected: Boolean(meta.pageId && meta.pageToken),
      free: "Free",
      needs: ["META_PAGE_ID", "META_PAGE_TOKEN"],
    },
    {
      key: "instagram",
      name: "Instagram publishing (posts & reels)",
      connected: Boolean(meta.pageToken && meta.instagramId),
      free: "Free; up to 100 API posts a day",
      needs: ["INSTAGRAM_ACCOUNT_ID", "META_PAGE_TOKEN"],
    },
    {
      key: "telegram",
      name: "Telegram channel",
      connected: Boolean(tg.token && tg.channel),
      free: "Free",
      needs: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHANNEL"],
    },
    {
      key: "voice",
      name: "Phone IVR & AI receptionist (Twilio-compatible)",
      connected: voice.length >= 16,
      free: "Our side is free; the phone number and minutes are billed by the provider",
      needs: ["TELEPHONY_WEBHOOK_SECRET"],
    },
    {
      key: "click_to_call",
      name: "Click-to-call from the CRM (Twilio)",
      connected: Boolean(tw.accountSid && tw.authToken && tw.number),
      free: "Trial credit to start; then per-minute",
      needs: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_NUMBER"],
    },
    {
      key: "drive",
      name: "Google Drive (company files)",
      connected: Boolean(extra.GOOGLE_DRIVE_REFRESH_TOKEN),
      free: "Free with your Google account's storage (15 GB free)",
      needs: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    },
    {
      key: "hunter",
      name: "Prospecting: Hunter (find the right person's email, optional)",
      connected: Boolean(extra.HUNTER_API_KEY),
      free: "25 searches a month free",
      needs: ["HUNTER_API_KEY"],
    },
    {
      key: "devto",
      name: "Blog cross-posting: dev.to",
      connected: Boolean(extra.DEVTO_API_KEY),
      free: "Free. Approved blog articles are cross-posted with a link back to our site",
      needs: ["DEVTO_API_KEY"],
    },
    {
      key: "reoon",
      name: "Prospecting: Reoon (check an email exists before sending, optional)",
      connected: Boolean(extra.REOON_API_KEY),
      free: "Free daily allowance of checks",
      needs: ["REOON_API_KEY"],
    },
  ];
}

export async function isConnected(key: string) {
  return (await connections()).find((entry) => entry.key === key)?.connected ?? false;
}

/** Digits only, with an Indian country code added to bare 10-digit numbers. */
export function toE164Digits(phone: string | null | undefined, defaultCountry = "91") {
  const digits = String(phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length === 10) return `${defaultCountry}${digits}`;
  return digits;
}

export const last10 = (value: string | null | undefined) => String(value ?? "").replace(/\D/g, "").slice(-10);

/** Constant-time compare for webhook secrets. */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}
