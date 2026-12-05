import "server-only";

import { createAdminClient, createClient, type Client } from "@/lib/db/server";
import { getEnv } from "@/lib/db/cloudflare";

/**
 * Short-lived signed links to a print page, used only by the PDF renderer
 * (Cloudflare's headless browser has no login). A token is an HMAC of the
 * exact path and an expiry, so it opens that one document for 10 minutes.
 */

const TTL_SECONDS = 600;

function secret() {
  let value: string | undefined;
  try {
    value = getEnv().BETTER_AUTH_SECRET;
  } catch {
    value = undefined;
  }
  value ||= process.env.BETTER_AUTH_SECRET;
  if (!value || value.length < 16) throw new Error("BETTER_AUTH_SECRET is required for print links.");
  return value;
}

async function hmac(message: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`print-link:${secret()}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(signature))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function signPrintPath(path: string) {
  const expires = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  return `${expires}.${await hmac(`${path}|${expires}`)}`;
}

export async function verifyPrintToken(path: string, token: string | undefined) {
  if (!token) return false;
  const [expiresRaw, signature] = token.split(".");
  const expires = Number(expiresRaw);
  if (!signature || !Number.isFinite(expires) || expires < Date.now() / 1000) return false;
  const expected = await hmac(`${path}|${expires}`);
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let index = 0; index < expected.length; index += 1) diff |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
  return diff === 0;
}

/**
 * For print pages: a valid render token gives read access with the system
 * client; otherwise the normal sign-in check runs and the caller's own access applies.
 */
export async function printAccess<T>(path: string, token: string | undefined, requireSignIn: () => Promise<T>): Promise<{ db: Client; rendered: boolean; viewer: T | null }> {
  if (await verifyPrintToken(path, token)) return { db: createAdminClient(), rendered: true, viewer: null };
  const viewer = await requireSignIn();
  return { db: createClient(), rendered: false, viewer };
}
