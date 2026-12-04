"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/db/server";
import { recordAudit, requirePermission } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/env";
import { LINK_DAYS, newToken, phoneKey, sha256 } from "@/lib/esign";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

async function emailLink(to: string, name: string, letterTitle: string, sender: string, token: string, expiresAt: string) {
  const link = `${getAppUrl()}/sign/${token}`;
  return sendEmail({
    to,
    subject: `Please sign: ${letterTitle}`,
    text: `Hello ${name.split(" ")[0]},\n\n${sender} from LYNVO has sent you a letter to sign electronically: “${letterTitle}”.\n\nOpen this private link to read and sign it:\n${link}\n\nYou will confirm your email with a one-time code and your phone number. The link works until ${new Date(expiresAt).toLocaleDateString("en-IN", { dateStyle: "long" })}.\n\nIf you weren't expecting this, you can ignore this email.\n\n— LYNVO`,
  });
}

export async function requestSignature(formData: FormData) {
  const actor = await requirePermission("letters");
  const letterId = String(formData.get("letter_id") ?? "");
  const name = String(formData.get("signer_name") ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  const email = String(formData.get("signer_email") ?? "").trim().toLowerCase().slice(0, 320);
  const phone = String(formData.get("signer_phone") ?? "").trim().slice(0, 40);
  const anchor = Math.max(0, Math.min(9, Number(formData.get("anchor") ?? 0) || 0));
  const back = `/admin/letters/${letterId}`;
  if (!UUID.test(letterId)) redirect("/admin/letters");
  if (name.length < 2 || !EMAIL.test(email) || phoneKey(phone).length < 10) redirect(`${back}?error=${encodeURIComponent("Add the signer's full name, email and 10-digit phone number.")}#esign`);

  const db = createClient();
  const { data: letter } = await db.from("letters").select("id, title").eq("id", letterId).maybeSingle();
  if (!letter) redirect("/admin/letters?error=missing");

  const token = newToken();
  const expiresAt = new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString();
  const { data, error } = await db
    .from("signature_requests")
    .insert({
      letter_id: letterId,
      signer_name: name,
      signer_email: email,
      signer_phone: phone,
      signer_title: String(formData.get("signer_title") ?? "").trim().slice(0, 120) || null,
      anchor,
      token_hash: await sha256(token),
      expires_at: expiresAt,
      created_by: actor.id,
    })
    .select("id")
    .maybeSingle();
  if (error || !data) redirect(`${back}?error=${encodeURIComponent("Could not create the request. Has migration 0006 been applied?")}#esign`);

  const sent = await emailLink(email, name, String(letter.title), actor.display_name ?? "The team", token, expiresAt);
  await recordAudit("esign_request", "letters", letterId, { request: (data as { id: string }).id, email });
  revalidatePath(back);
  redirect(`${back}?${sent ? "esign=sent" : `error=${encodeURIComponent("Request saved, but the email could not be sent. Use Resend.")}`}#esign`);
}

/** New link (the old one stops working) and a fresh email. */
export async function resendSignature(formData: FormData) {
  const actor = await requirePermission("letters");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const db = createClient();
  const { data: request } = await db.from("signature_requests").select("*, letters(title)").eq("id", id).maybeSingle();
  if (!request || ["signed", "cancelled"].includes(String(request.status))) return;
  const token = newToken();
  const expiresAt = new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString();
  await db
    .from("signature_requests")
    .update({ token_hash: await sha256(token), expires_at: expiresAt, status: "pending", otp_hash: null, otp_attempts: 0, otp_sent_count: 0, email_verified_at: null })
    .eq("id", id);
  const title = (request.letters as { title?: string } | null)?.title ?? "Letter";
  await emailLink(String(request.signer_email), String(request.signer_name), title, actor.display_name ?? "The team", token, expiresAt);
  revalidatePath(`/admin/letters/${request.letter_id}`);
  redirect(`/admin/letters/${request.letter_id}?esign=sent#esign`);
}

export async function cancelSignature(formData: FormData) {
  await requirePermission("letters");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const db = createClient();
  const { data } = await db.from("signature_requests").update({ status: "cancelled" }).eq("id", id).neq("status", "signed").select("letter_id").maybeSingle();
  if (data) revalidatePath(`/admin/letters/${(data as { letter_id: string }).letter_id}`);
}
