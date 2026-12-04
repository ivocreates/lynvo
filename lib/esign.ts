import "server-only";

import { headers } from "next/headers";
import { createAdminClient } from "@/lib/db/server";

/**
 * External e-signatures for letters. The link token and the one-time code are
 * only ever stored as SHA-256 hashes; the token lives in the signer's email.
 */

export const LINK_DAYS = 14;
export const OTP_MINUTES = 10;
export const MAX_OTP_SENDS = 5;
export const MAX_OTP_ATTEMPTS = 5;
/** After the email code is verified, the signer has this long to sign. */
export const VERIFIED_WINDOW_MINUTES = 30;

export type SignatureRequest = {
  id: string;
  letter_id: string;
  signer_name: string;
  signer_email: string;
  signer_phone: string;
  signer_title: string | null;
  anchor: number;
  token_hash: string;
  status: "pending" | "viewed" | "signed" | "declined" | "cancelled";
  otp_hash: string | null;
  otp_expires_at: string | null;
  otp_attempts: number;
  otp_sent_count: number;
  email_verified_at: string | null;
  signature_url: string | null;
  signature_method: string | null;
  signed_name: string | null;
  signed_at: string | null;
  signed_ip: string | null;
  signed_user_agent: string | null;
  geo_lat: number | null;
  geo_lng: number | null;
  geo_accuracy: number | null;
  geo_status: string | null;
  ip_city: string | null;
  ip_country: string | null;
  document_hash: string | null;
  decline_reason: string | null;
  viewed_at: string | null;
  expires_at: string;
  created_by: string | null;
  created_at: string;
};

export async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Six digits, uniform (rejection sampling avoids modulo bias). */
export function newOtp() {
  const buffer = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / 1_000_000) * 1_000_000;
  do crypto.getRandomValues(buffer);
  while (buffer[0] >= limit);
  return String(buffer[0] % 1_000_000).padStart(6, "0");
}

export const isTokenShape = (token: string) => /^[A-Za-z0-9_-]{40,64}$/.test(token);
export const phoneKey = (phone: string | null | undefined) => String(phone ?? "").replace(/\D/g, "").slice(-10);

/** Looks up a request by its link token. Returns null for unknown, cancelled or expired links. */
export async function requestForToken(token: string, { allowFinished = false } = {}) {
  if (!isTokenShape(token)) return null;
  const { data } = await createAdminClient().from("signature_requests").select("*").eq("token_hash", await sha256(token)).maybeSingle();
  const request = data as SignatureRequest | null;
  if (!request) return null;
  if (request.status === "cancelled") return null;
  if (!allowFinished && (request.status === "signed" || request.status === "declined")) return request;
  if (!allowFinished && request.expires_at < new Date().toISOString()) return null;
  return request;
}

/** Network details for the audit trail (Cloudflare adds the country, and the city when visitor location headers are on). */
export function requestNetwork() {
  const list = headers();
  return {
    ip: (list.get("cf-connecting-ip") ?? list.get("x-forwarded-for")?.split(",")[0] ?? "").trim().slice(0, 64) || null,
    userAgent: (list.get("user-agent") ?? "").slice(0, 400) || null,
    country: (list.get("cf-ipcountry") ?? "").slice(0, 8) || null,
    city: decodeURIComponent(list.get("cf-ipcity") ?? "").slice(0, 80) || null,
  };
}

/** What the signer agreed to: the letter text as it was rendered for them. */
export async function letterFingerprint(letter: Record<string, unknown>) {
  return sha256(JSON.stringify([letter.reference ?? "", letter.letter_date ?? "", letter.recipient ?? "", letter.subject ?? "", letter.body ?? ""]));
}

export function maskEmail(email: string) {
  const [user, domain] = email.split("@");
  if (!domain) return email;
  return `${user.slice(0, 2)}${"•".repeat(Math.max(1, user.length - 2))}@${domain}`;
}
