"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { createClient } from "@/lib/db/server";
import { emailHrDocumentSigned, inBackground } from "@/lib/deliver";
import { requireTeamMember } from "@/lib/auth";
import { deleteFile, mediaUrl, putFile } from "@/lib/storage";
import type { SignatureMethod, SignatureMode } from "@/lib/documents";

const MAX_SIGNATURE_BYTES = 2 * 1024 * 1024;

export type DocumentSignatureState = { ok: boolean; message: string };

export async function acknowledgeDocument(formData: FormData) {
  const profile = await requireTeamMember();

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const db = createClient();
  // The trigger reverts every other column for non-managers; the .or() blocks
  // acknowledgement server-side until a required signature has been uploaded.
  const { data: accepted } = await db
    .from("staff_documents")
    .update({ acknowledged_at: new Date().toISOString() })
    .eq("id", id)
    .eq("recipient_id", profile.id)
    .is("acknowledged_at", null)
    .or("signature_required.eq.false,recipient_signed_at.not.is.null")
    .select("id");

  // The signed PDF goes to the employee (and whoever issued it) by email.
  if (accepted && (accepted as unknown[]).length > 0) inBackground(emailHrDocumentSigned(id));

  revalidatePath("/staff/documents");
}

const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

function requestIp() {
  const list = headers();
  return (list.get("cf-connecting-ip") ?? list.get("x-forwarded-for")?.split(",")[0] ?? "").trim().slice(0, 64) || null;
}

/**
 * Records the recipient's signature. The method must be one the admin allowed
 * for this document (signature_mode); e-signatures also need the signer's
 * full name and explicit consent. Method, name, time and IP form the audit trail.
 */
export async function signDocument(formData: FormData): Promise<DocumentSignatureState> {
  const profile = await requireTeamMember();
  const id = String(formData.get("id") ?? "").trim();
  const method = String(formData.get("method") ?? "") as SignatureMethod;
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  const consent = formData.get("consent") === "on";
  const file = formData.get("file");

  if (!id || !["upload", "draw", "type"].includes(method)) return { ok: false, message: "Choose how to sign." };
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: method === "upload" ? "Choose an image of your signature." : "Add your signature first." };
  }
  if (file.size > MAX_SIGNATURE_BYTES) return { ok: false, message: "The signature must be smaller than 2 MB." };
  const extension = IMAGE_TYPES[file.type];
  if (!extension) return { ok: false, message: "Use a PNG, JPG or WebP image." };

  const esign = method !== "upload";
  if (esign && name.length < 2) return { ok: false, message: "Type your full name to confirm the e-signature." };
  if (esign && !consent) return { ok: false, message: "Tick the box to agree that your e-signature is legally binding." };

  const db = createClient();
  const { data } = await db
    .from("staff_documents")
    .select("id, acknowledged_at, signature_required, signature_mode")
    .eq("id", id)
    .eq("recipient_id", profile.id)
    .eq("status", "issued")
    .maybeSingle();
  const document = data as { id: string; acknowledged_at: string | null; signature_required: boolean; signature_mode: SignatureMode } | null;

  if (!document || !document.signature_required) return { ok: false, message: "This document is not awaiting your signature." };
  if (document.acknowledged_at) return { ok: false, message: "This document has already been acknowledged." };
  if (document.signature_mode === "upload" && esign) return { ok: false, message: "This document needs an uploaded signature image." };
  if (document.signature_mode === "esign" && !esign) return { ok: false, message: "This document must be e-signed on screen." };

  const path = `recipient-signatures/${profile.id}/${id}/${crypto.randomUUID()}.${extension}`;
  try {
    await putFile(path, file);
  } catch {
    return { ok: false, message: "Upload failed. Please try again." };
  }

  const { error: updateError } = await db
    .from("staff_documents")
    .update({
      recipient_signature_url: mediaUrl(path),
      recipient_signed_at: new Date().toISOString(),
      recipient_signature_method: method,
      recipient_signature_name: esign ? name : null,
      recipient_signature_ip: requestIp(),
    })
    .eq("id", id)
    .eq("recipient_id", profile.id);

  if (updateError) {
    await deleteFile(path).catch(() => undefined);
    return { ok: false, message: "Could not save the signature. Nothing was changed." };
  }

  revalidatePath("/staff/documents");
  revalidatePath(`/admin/documents/${id}`);
  revalidatePath(`/admin/print/document/${id}`);
  return { ok: true, message: "Signed. Read the document once more, then accept it below to unlock the download." };
}
