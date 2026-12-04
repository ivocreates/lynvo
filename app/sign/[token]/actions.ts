"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/db/server";
import { putFile, mediaUrl } from "@/lib/storage";
import { sendEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/env";
import { sanitizePlacements, type Placement } from "@/lib/letters";
import {
  MAX_OTP_ATTEMPTS,
  MAX_OTP_SENDS,
  OTP_MINUTES,
  VERIFIED_WINDOW_MINUTES,
  letterFingerprint,
  maskEmail,
  newOtp,
  phoneKey,
  requestForToken,
  requestNetwork,
  sha256,
} from "@/lib/esign";

/*
 * Public, unauthenticated actions: the link token is the credential. Every
 * call re-reads the request by token and re-checks its state.
 */

type Result = { ok: boolean; message: string };
const MAX_SIGNATURE_BYTES = 2 * 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

const open = (status: string) => status === "pending" || status === "viewed";

/** Step 1: the signer confirms the email and phone the letter was sent to; a code goes to that email. */
export async function sendSignCode(token: string, email: string, phone: string): Promise<Result> {
  const request = await requestForToken(token);
  if (!request || !open(request.status)) return { ok: false, message: "This signing link is no longer active." };
  if (request.otp_sent_count >= MAX_OTP_SENDS) return { ok: false, message: "Too many codes requested. Ask the sender to resend the link." };
  // Same message for either mismatch: don't reveal which one was wrong.
  if (email.trim().toLowerCase() !== request.signer_email.toLowerCase() || phoneKey(phone) !== phoneKey(request.signer_phone)) {
    await createAdminClient().from("signature_requests").update({ otp_sent_count: request.otp_sent_count + 1 }).eq("id", request.id);
    return { ok: false, message: "That email and phone number don't match the ones this letter was sent to." };
  }
  const code = newOtp();
  await createAdminClient()
    .from("signature_requests")
    .update({
      otp_hash: await sha256(`${request.id}:${code}`),
      otp_expires_at: new Date(Date.now() + OTP_MINUTES * 60_000).toISOString(),
      otp_attempts: 0,
      otp_sent_count: request.otp_sent_count + 1,
    })
    .eq("id", request.id);
  const sent = await sendEmail({
    to: request.signer_email,
    subject: `${code} is your LYNVO signing code`,
    text: `Your code to sign the letter from LYNVO is: ${code}\n\nIt expires in ${OTP_MINUTES} minutes. Never share it with anyone.`,
  });
  return sent ? { ok: true, message: `We emailed a 6-digit code to ${maskEmail(request.signer_email)}.` } : { ok: false, message: "We couldn't send the code. Please try again shortly." };
}

/** Step 2: the code proves control of the email address. */
export async function verifySignCode(token: string, code: string): Promise<Result> {
  const request = await requestForToken(token);
  if (!request || !open(request.status)) return { ok: false, message: "This signing link is no longer active." };
  if (!request.otp_hash || !request.otp_expires_at || request.otp_expires_at < new Date().toISOString()) return { ok: false, message: "That code has expired. Request a new one." };
  if (request.otp_attempts >= MAX_OTP_ATTEMPTS) return { ok: false, message: "Too many wrong attempts. Request a new code." };
  const system = createAdminClient();
  if ((await sha256(`${request.id}:${code.replace(/\D/g, "")}`)) !== request.otp_hash) {
    await system.from("signature_requests").update({ otp_attempts: request.otp_attempts + 1 }).eq("id", request.id);
    return { ok: false, message: `Wrong code. ${MAX_OTP_ATTEMPTS - request.otp_attempts - 1} attempts left.` };
  }
  await system.from("signature_requests").update({ email_verified_at: new Date().toISOString(), otp_hash: null }).eq("id", request.id);
  return { ok: true, message: "Email confirmed. Now add your signature." };
}

/** Records that the signer opened the letter (first view only). */
export async function markViewed(token: string) {
  const request = await requestForToken(token);
  if (!request || request.status !== "pending") return;
  await createAdminClient().from("signature_requests").update({ status: "viewed", viewed_at: new Date().toISOString() }).eq("id", request.id);
}

/** Step 3: stores the signature, the audit trail, and places the signature on the letter. */
export async function signLetter(formData: FormData): Promise<Result> {
  const token = String(formData.get("id") ?? "");
  const request = await requestForToken(token);
  if (!request || !open(request.status)) return { ok: false, message: "This signing link is no longer active." };
  const windowStart = new Date(Date.now() - VERIFIED_WINDOW_MINUTES * 60_000).toISOString();
  if (!request.email_verified_at || request.email_verified_at < windowStart) return { ok: false, message: "Confirm your email with a code first (it's valid for 30 minutes)." };

  const method = String(formData.get("method") ?? "");
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  const file = formData.get("file");
  if (!["draw", "type", "upload"].includes(method)) return { ok: false, message: "Choose how to sign." };
  if (name.length < 2) return { ok: false, message: "Type your full name." };
  if (formData.get("consent") !== "on") return { ok: false, message: "Tick the box to agree to sign electronically." };
  if (!(file instanceof File) || file.size === 0 || file.size > MAX_SIGNATURE_BYTES || !IMAGE_TYPES[file.type]) return { ok: false, message: "Add a signature image under 2 MB (PNG, JPG or WebP)." };

  const lat = Number(formData.get("geo_lat"));
  const lng = Number(formData.get("geo_lng"));
  const accuracy = Number(formData.get("geo_accuracy"));
  const hasGeo = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && formData.get("geo_lat") !== null && formData.get("geo_lat") !== "";
  const geoStatus = hasGeo ? "granted" : ["denied", "unavailable", "timeout"].includes(String(formData.get("geo_status"))) ? String(formData.get("geo_status")) : "unavailable";

  const system = createAdminClient();
  const { data: letter } = await system.from("letters").select("id, title, reference, letter_date, recipient, subject, body, placements, created_by").eq("id", request.letter_id).maybeSingle();
  if (!letter) return { ok: false, message: "This letter is no longer available." };

  const key = `esign/${request.id}/${crypto.randomUUID()}.${IMAGE_TYPES[file.type]}`;
  try {
    await putFile(key, file);
  } catch {
    return { ok: false, message: "Upload failed. Please try again." };
  }
  const network = requestNetwork();
  const signedAt = new Date().toISOString();

  // Claim the request atomically-enough: only an open request moves to signed.
  const { data: claimed } = await system
    .from("signature_requests")
    .update({
      status: "signed",
      signature_url: mediaUrl(key),
      signature_method: method,
      signed_name: name,
      signed_at: signedAt,
      signed_ip: network.ip,
      signed_user_agent: network.userAgent,
      ip_country: network.country,
      ip_city: network.city,
      geo_lat: hasGeo ? Math.round(lat * 1e6) / 1e6 : null,
      geo_lng: hasGeo ? Math.round(lng * 1e6) / 1e6 : null,
      geo_accuracy: hasGeo && Number.isFinite(accuracy) ? Math.round(accuracy) : null,
      geo_status: geoStatus,
      document_hash: await letterFingerprint(letter),
    })
    .eq("id", request.id)
    .in("status", ["pending", "viewed"])
    .select("id");
  if (!claimed || (claimed as unknown[]).length === 0) return { ok: false, message: "This letter has already been signed." };

  // Put the signature into its [[signature]] area, next to any signature already there.
  const placements = sanitizePlacements(letter.placements) as Placement[];
  const inArea = placements.filter((placement) => placement.anchor === request.anchor && placement.kind !== "stamp");
  const x = inArea.reduce((right, placement) => Math.max(right, placement.x + placement.w + 8), 0);
  placements.push({ id: `es${request.id.replace(/-/g, "").slice(0, 32)}`, kind: "signature", src: mediaUrl(key), x: Math.min(x, 120), y: 1, w: 45, rotate: 0, anchor: request.anchor });
  await system.from("letters").update({ placements }).eq("id", letter.id);
  await system.from("audit_logs").insert({
    actor_id: null,
    action: "esign_signed",
    entity: "letters",
    entity_id: letter.id,
    metadata: { request: request.id, signer: request.signer_email, ip: network.ip, geo: geoStatus },
  });

  if (request.created_by) {
    const { data: creator } = await system.from("profiles").select("email").eq("id", request.created_by).maybeSingle();
    if (creator?.email) {
      await sendEmail({
        to: String(creator.email),
        subject: `Signed: ${letter.title} — ${name}`,
        text: `${name} (${request.signer_email}) signed “${letter.title}” on ${new Date(signedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST.\n\nThe signature is now on the letter: ${getAppUrl()}/admin/letters/${letter.id}`,
      });
    }
  }
  await sendEmail({
    to: request.signer_email,
    subject: `You signed: ${letter.title}`,
    text: `Thank you, ${name.split(" ")[0]}. Your electronic signature on “${letter.title}” from LYNVO was recorded on ${new Date(signedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST.\n\nIf you didn't sign this, reply to this email straight away.`,
  });

  revalidatePath(`/admin/letters/${letter.id}`);
  revalidatePath(`/admin/print/letter/${letter.id}`);
  return { ok: true, message: "Signed. Thank you — a confirmation has been emailed to you." };
}

export async function declineLetter(token: string, reason: string): Promise<Result> {
  const request = await requestForToken(token);
  if (!request || !open(request.status)) return { ok: false, message: "This signing link is no longer active." };
  await createAdminClient()
    .from("signature_requests")
    .update({ status: "declined", decline_reason: reason.trim().slice(0, 500) || null })
    .eq("id", request.id);
  return { ok: true, message: "You declined to sign. The sender has been told." };
}
