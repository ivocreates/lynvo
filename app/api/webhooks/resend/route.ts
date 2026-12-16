import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/db/server";
import { suppress } from "@/lib/compliance";
import { getSecret } from "@/lib/secrets";

/**
 * Resend delivery events (Resend → Webhooks → https://app.lynvo.studio/api/webhooks/resend).
 *
 *  - email.bounced (hard) and email.complained: the address goes on the
 *    do-not-contact list at once, so no mailbox, sequence or newsletter
 *    writes to it again. Repeated bounces and spam complaints are what get a
 *    sending domain junked by Gmail and Outlook.
 *  - every event: the copy in Sent shows Delivered / Bounced / Spam
 *    complaint, so the team sees which emails never arrived.
 *
 * Signed with Svix (svix-id, svix-timestamp, svix-signature); the signing
 * secret (whsec_…) is RESEND_WEBHOOK_SECRET in Connections or a Worker secret.
 */

type ResendEvent = {
  type: string;
  created_at?: string;
  data?: {
    email_id?: string;
    to?: string[] | string;
    subject?: string;
    bounce?: { type?: string; subType?: string; message?: string };
    failed?: { reason?: string };
  };
};

const encoder = new TextEncoder();

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function verify(secret: string, id: string, timestamp: string, signatures: string, body: string) {
  const seconds = Number(timestamp);
  if (!id || !Number.isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > 5 * 60) return false;
  let keyBytes: Uint8Array<ArrayBuffer>;
  try {
    keyBytes = fromBase64(secret.replace(/^whsec_/, ""));
  } catch {
    return false;
  }
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = toBase64(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(`${id}.${timestamp}.${body}`))));
  return signatures.split(" ").some((entry) => {
    const [version, signature] = entry.split(",");
    if (version !== "v1" || !signature || signature.length !== expected.length) return false;
    let diff = 0;
    for (let index = 0; index < expected.length; index += 1) diff |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
    return diff === 0;
  });
}

const STATUS: Record<string, string> = {
  "email.sent": "sent",
  "email.delivered": "delivered",
  "email.delivery_delayed": "delayed",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.failed": "failed",
};

/** Later events win, but a delivered message never goes back to "sent". */
const RANK: Record<string, number> = { sent: 0, delayed: 1, delivered: 2, failed: 3, bounced: 3, complained: 4 };

export async function POST(request: Request) {
  const secret = await getSecret("RESEND_WEBHOOK_SECRET");
  if (!secret) return NextResponse.json({ error: "Webhook secret not set" }, { status: 503 });

  const body = await request.text();
  const ok = await verify(
    secret,
    request.headers.get("svix-id") ?? "",
    request.headers.get("svix-timestamp") ?? "",
    request.headers.get("svix-signature") ?? "",
    body,
  );
  if (!ok) return NextResponse.json({ error: "Bad signature" }, { status: 401 });

  let event: ResendEvent;
  try {
    event = JSON.parse(body) as ResendEvent;
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }

  const status = STATUS[event.type];
  if (!status) return NextResponse.json({ ok: true, ignored: event.type });

  const data = event.data ?? {};
  const recipients = (Array.isArray(data.to) ? data.to : data.to ? [data.to] : []).map((address) => address.trim().toLowerCase()).filter(Boolean);
  const bounceType = data.bounce?.type ?? "";
  const hardBounce = event.type === "email.bounced" && !/transient/i.test(bounceType);
  const detail =
    event.type === "email.bounced"
      ? [hardBounce ? "Hard bounce" : "Soft bounce", data.bounce?.subType, data.bounce?.message].filter(Boolean).join(": ")
      : event.type === "email.complained"
        ? "The recipient marked this email as spam."
        : event.type === "email.failed"
          ? data.failed?.reason ?? "Resend could not send it."
          : event.type === "email.delivery_delayed"
            ? "The receiving server is delaying it; Resend keeps retrying."
            : null;

  const db = createAdminClient();

  // Keep the stop list right first: this is what protects the domain.
  if (hardBounce || event.type === "email.complained") {
    for (const address of recipients) {
      await suppress(address, hardBounce ? "bounce" : "complaint", { source: "Resend webhook", note: detail ?? undefined });
      await db.from("crm_leads").update({ email_status: hardBounce ? "invalid" : "complained" }).eq("email", address).then(undefined, () => undefined);
    }
  }

  if (data.email_id) {
    const { data: row } = await db.from("mail_messages").select("id, delivery_status").eq("resend_id", data.email_id).maybeSingle();
    const current = (row as { id: string; delivery_status: string | null } | null) ?? null;
    if (current && (RANK[status] ?? 0) >= (RANK[current.delivery_status ?? "sent"] ?? 0)) {
      await db.from("mail_messages").update({ delivery_status: status, delivery_detail: detail?.slice(0, 500) ?? null }).eq("id", current.id);
    }
  }

  return NextResponse.json({ ok: true });
}
