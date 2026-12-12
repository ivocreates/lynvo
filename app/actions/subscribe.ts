"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/db/server";
import { sendEmail } from "@/lib/email";
import { ALL_TOPICS, isEmailAddress, isTopic, unsubscribeUrl, upsertSubscriber, type Topic } from "@/lib/subscribers";

export type SubscribeState = { ok: boolean; message: string };

const attempts = new Map<string, { count: number; resetAt: number }>();
function limited(key: string) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || now > entry.resetAt) {
    attempts.set(key, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 5;
}

/** Website footer: subscribe to new posts, product releases and updates. */
export async function subscribe(_prev: SubscribeState, formData: FormData): Promise<SubscribeState> {
  // Bots fill the hidden field; people leave it empty.
  if (String(formData.get("website") ?? "")) return { ok: true, message: "Thanks! You're subscribed." };
  const ip = (headers().get("cf-connecting-ip") ?? headers().get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (limited(ip)) return { ok: false, message: "Too many attempts. Try again in a minute." };

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!isEmailAddress(email)) return { ok: false, message: "Enter a valid email address." };

  const result = await upsertSubscriber({ email, source: "website" });
  if (!result.ok) return { ok: false, message: "Something went wrong. Please try again." };
  // Signing up themselves is fresh consent: an earlier opt-out no longer applies.
  await createAdminClient().from("email_suppressions").delete().eq("email", email);

  if (result.created) {
    const { data } = await createAdminClient().from("subscribers").select("token").eq("email", email).maybeSingle();
    const token = (data as { token?: string } | null)?.token;
    await sendEmail({
      to: email,
      subject: "You're subscribed to LYNVO updates",
      text: `Thanks for subscribing.\n\nWe'll email you when we publish a new blog post, release a product or have news worth sharing. Not often, and never spam.${
        token ? `\n\nChanged your mind? Unsubscribe or choose topics: ${unsubscribeUrl(token)}` : ""
      }`,
    }).catch(() => false);
  }
  return { ok: true, message: "Thanks! You're subscribed." };
}

/** The unsubscribe page: choose topics, or unsubscribe from everything. */
export async function updatePreferences(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  if (!/^[a-f0-9]{64}$/.test(token)) return;
  const unsubscribeAll = formData.get("all") === "1";
  const topics = formData.getAll("topics").map(String).filter(isTopic) as Topic[];
  const off = unsubscribeAll || topics.length === 0;
  await createAdminClient()
    .from("subscribers")
    .update({ status: off ? "unsubscribed" : "active", ...(off ? {} : { topics }), updated_at: new Date().toISOString() })
    .eq("token", token);
  revalidatePath(`/unsubscribe/${token}`);
}

export async function resubscribe(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  if (!/^[a-f0-9]{64}$/.test(token)) return;
  await createAdminClient().from("subscribers").update({ status: "active", topics: ALL_TOPICS, updated_at: new Date().toISOString() }).eq("token", token);
  revalidatePath(`/unsubscribe/${token}`);
}
