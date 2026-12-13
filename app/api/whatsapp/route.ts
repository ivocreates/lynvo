import { getCloudflareContext } from "@opennextjs/cloudflare";
import { safeEqual, whatsappEnv } from "@/lib/growth/config";
import { processWebhook, validSignature } from "@/lib/growth/whatsapp";
import { createAdminClient } from "@/lib/db/server";

/** Remembered so LYNVO OS → Connections can show "webhook verified" / "last event". */
async function remember(key: "whatsapp_webhook_verified_at" | "whatsapp_webhook_last_event_at") {
  await createAdminClient()
    .from("site_settings")
    .upsert({ key, value: new Date().toISOString(), updated_at: new Date().toISOString() }, { onConflict: "key" })
    .then(() => undefined, () => undefined);
}

/**
 * WhatsApp Cloud API webhook. In the Meta app → WhatsApp → Configuration:
 *   Callback URL: https://app.lynvo.studio/api/whatsapp
 *   Verify token: the WHATSAPP_VERIFY_TOKEN secret
 *   Subscribe to: messages
 * Every POST must carry a valid X-Hub-Signature-256 (META_APP_SECRET).
 */

export const dynamic = "force-dynamic";

/** Meta's one-time verification handshake. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const { verifyToken } = await whatsappEnv();
  if (
    verifyToken &&
    url.searchParams.get("hub.mode") === "subscribe" &&
    safeEqual(url.searchParams.get("hub.verify_token") ?? "", verifyToken)
  ) {
    await remember("whatsapp_webhook_verified_at");
    return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > 512_000) return new Response("Too large", { status: 413 });
  if (!(await validSignature(raw, request.headers.get("x-hub-signature-256")))) return new Response("Invalid signature", { status: 401 });

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  // Answer Meta at once (it retries slow webhooks); the AI reply runs after the response.
  const work = Promise.all([remember("whatsapp_webhook_last_event_at"), processWebhook(payload)]).catch((error) => console.error("[whatsapp] webhook failed:", error));
  try {
    getCloudflareContext().ctx.waitUntil(work);
  } catch {
    await work;
  }
  return new Response("ok");
}
