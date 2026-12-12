import "server-only";

import { createAdminClient } from "@/lib/db/server";

/**
 * Growth tools: lead finder, WhatsApp, social publishing, phone IVR.
 * Keys and tokens are Worker secrets (never in the database or wrangler.toml);
 * behaviour the team can change lives in site_settings under GROWTH_KEY.
 * Setup steps for every secret: docs/GROWTH-TOOLS.md.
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

export const whatsappEnv = () => ({
  token: env("WHATSAPP_TOKEN"),
  phoneNumberId: env("WHATSAPP_PHONE_NUMBER_ID"),
  verifyToken: env("WHATSAPP_VERIFY_TOKEN"),
  appSecret: env("META_APP_SECRET"),
});

export const metaEnv = () => ({
  pageId: env("META_PAGE_ID"),
  pageToken: env("META_PAGE_TOKEN"),
  instagramId: env("INSTAGRAM_ACCOUNT_ID"),
});

export const telegramEnv = () => ({ token: env("TELEGRAM_BOT_TOKEN"), channel: env("TELEGRAM_CHANNEL") });

export const twilioEnv = () => ({
  accountSid: env("TWILIO_ACCOUNT_SID"),
  authToken: env("TWILIO_AUTH_TOKEN"),
  number: env("TWILIO_NUMBER"),
});

export const voiceSecret = () => env("TELEPHONY_WEBHOOK_SECRET");

/** Graph API version for WhatsApp, Facebook and Instagram calls. v26.0 was released 29 July 2026. */
export const GRAPH = `https://graph.facebook.com/${env("META_GRAPH_VERSION") || "v26.0"}`;

export type Connection = { key: string; name: string; connected: boolean; free: string; needs: string[] };

export function connections(): Connection[] {
  const wa = whatsappEnv();
  const meta = metaEnv();
  const tg = telegramEnv();
  const tw = twilioEnv();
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
      connected: Boolean(env("GOOGLE_PLACES_API_KEY")),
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
      connected: voiceSecret().length >= 16,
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
  ];
}

export const isConnected = (key: string) => connections().find((entry) => entry.key === key)?.connected ?? false;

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
