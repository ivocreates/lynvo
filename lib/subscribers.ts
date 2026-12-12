import "server-only";

import { createAdminClient } from "@/lib/db/server";
import { brandedHtml } from "@/lib/email-template";
import { getAppUrl, getStudioUrl, getTechUrl } from "@/lib/env";
import { senderIdentity, suppressedAmong } from "@/lib/compliance";

/**
 * Updates subscribers (migration 0009): clients and website visitors who get
 * new blog posts, product releases and company updates by email. Every email
 * carries a personal one-click unsubscribe link (and List-Unsubscribe header).
 * Sending goes through Resend's batch endpoint, 100 emails per request.
 */

export const TOPICS = [
  { value: "blog", label: "New blog posts", stamp: "NEW ON THE BLOG" },
  { value: "products", label: "Product releases", stamp: "NEW RELEASE" },
  { value: "updates", label: "Company news & updates", stamp: "LYNVO UPDATE" },
] as const;
export type Topic = (typeof TOPICS)[number]["value"];
export const isTopic = (value: unknown): value is Topic => TOPICS.some((topic) => topic.value === value);
export const ALL_TOPICS: Topic[] = TOPICS.map((topic) => topic.value);

export type Subscriber = {
  id: string;
  email: string;
  name: string | null;
  client_id: string | null;
  topics: Topic[];
  status: "active" | "unsubscribed";
  source: string;
  token: string;
  created_at: string;
};

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const isEmailAddress = (value: string) => EMAIL.test(value) && value.length <= 320;

const newToken = () => `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");

export const unsubscribeUrl = (token: string) => `${getStudioUrl()}/unsubscribe/${token}`;

/**
 * Adds or re-activates a subscriber. Someone who unsubscribed is only
 * re-activated when they ask again themselves (source "website"), never by
 * an import, so an unsubscribe is respected.
 */
export async function upsertSubscriber(input: { email: string; name?: string | null; clientId?: string | null; topics?: Topic[]; source: "website" | "manual" | "client" }) {
  const email = input.email.trim().toLowerCase();
  if (!isEmailAddress(email)) return { ok: false as const, reason: "invalid" as const };
  // Someone on the do-not-contact list is only added if they sign up themselves.
  if (input.source !== "website" && (await suppressedAmong([email])).size > 0) return { ok: true as const, created: false, skipped: "unsubscribed" as const };
  const db = createAdminClient();
  const { data: existing } = await db.from("subscribers").select("id, status, topics, name, client_id").eq("email", email).maybeSingle();
  const topics = input.topics?.length ? input.topics : ALL_TOPICS;

  if (existing) {
    const row = existing as { id: string; status: string; topics: Topic[]; name: string | null; client_id: string | null };
    if (row.status === "unsubscribed" && input.source !== "website") return { ok: true as const, created: false, skipped: "unsubscribed" as const };
    await db
      .from("subscribers")
      .update({
        status: "active",
        topics: input.source === "website" ? topics : [...new Set([...(row.topics ?? []), ...topics])],
        name: row.name ?? input.name ?? null,
        client_id: row.client_id ?? input.clientId ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);
    return { ok: true as const, created: false };
  }

  const { error } = await db.from("subscribers").insert({
    id: crypto.randomUUID(),
    email,
    name: input.name?.trim().slice(0, 120) || null,
    client_id: input.clientId ?? null,
    topics,
    status: "active",
    source: input.source,
    token: newToken(),
  });
  return error ? { ok: false as const, reason: "save" as const } : { ok: true as const, created: true };
}

export type Announcement = {
  key: string;
  topic: Topic;
  subject: string;
  body: string;
  link: string | null;
  linkLabel: string;
  date: string | null;
  image: string | null;
};

/** Published blog posts and products not announced to subscribers yet. */
export async function pendingAnnouncements(): Promise<Announcement[]> {
  const db = createAdminClient();
  const [{ data: posts }, { data: products }, { data: sends }] = await Promise.all([
    db.from("blog_posts").select("id, slug, title, excerpt, site, published_at, cover_image_url").eq("status", "published").order("published_at", { ascending: false }).limit(20),
    db.from("products").select("id, slug, name, tagline, description, product_url, image_url, created_at").eq("status", "published").order("created_at", { ascending: false }).limit(20),
    db.from("subscriber_sends").select("source_ref").not("source_ref", "is", null),
  ]);
  const sent = new Set(((sends ?? []) as { source_ref: string }[]).map((row) => row.source_ref));
  const list: Announcement[] = [];

  for (const post of (posts ?? []) as Record<string, any>[]) {
    const key = `blog:${post.id}`;
    if (sent.has(key)) continue;
    const base = post.site === "tech" ? getTechUrl() : getStudioUrl();
    list.push({
      key,
      topic: "blog",
      subject: `New on the LYNVO blog: ${post.title}`,
      body: post.excerpt || `We've just published “${post.title}”.`,
      link: `${base}/blog/${post.slug}`,
      linkLabel: "Read the post",
      date: post.published_at ? String(post.published_at).slice(0, 10) : null,
      image: post.cover_image_url ?? null,
    });
  }
  for (const product of (products ?? []) as Record<string, any>[]) {
    const key = `product:${product.id}`;
    if (sent.has(key)) continue;
    list.push({
      key,
      topic: "products",
      subject: `Introducing ${product.name}${product.tagline ? `: ${product.tagline}` : ""}`,
      body: product.tagline ? `${product.name}: ${product.tagline}.` : `${product.name} is now available.`,
      link: product.product_url || `${getTechUrl()}/products`,
      linkLabel: "See what it does",
      date: product.created_at ? String(product.created_at).slice(0, 10) : null,
      image: product.image_url ?? null,
    });
  }
  return list;
}

export function updateEmail(input: { topic: Topic; subject: string; body: string; link: string | null; linkLabel?: string | null; name: string | null; token: string; sender?: string }) {
  const stamp = TOPICS.find((topic) => topic.value === input.topic)?.stamp ?? "LYNVO UPDATE";
  const paragraphs = [input.name ? `Hi ${input.name.split(" ")[0]},` : "Hi,", ...input.body.replace(/\r\n/g, "\n").split(/\n{2,}/).map((block) => block.trim()).filter(Boolean)];
  const unsubscribe = unsubscribeUrl(input.token);
  return {
    html: brandedHtml(
      {
        preheader: input.body.replace(/\s+/g, " ").slice(0, 140),
        stamp,
        heading: input.subject,
        paragraphs,
        button: input.link ? { label: input.linkLabel || "Read more", url: input.link } : undefined,
        footerNote: `${input.sender ? `${input.sender}\n` : ""}You're getting this because you subscribed to LYNVO updates. Unsubscribe: ${unsubscribe}`,
      },
      getAppUrl()
    ),
    text: `${paragraphs.join("\n\n")}${input.link ? `\n\n${input.linkLabel || "Read more"}: ${input.link}` : ""}\n\n—\n${input.sender ?? "LYNVO"}\nUnsubscribe: ${unsubscribe}`,
    unsubscribe,
  };
}

const DEFAULT_FROM = "LYNVO <contact@lynvo.tech>";
const FALLBACK_FROM = "LYNVO <notifications@lynvo.studio>";

async function postBatch(key: string, emails: Record<string, unknown>[]) {
  try {
    const response = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(emails),
    });
    return { ok: response.ok, status: response.status, detail: response.ok ? "" : (await response.text()).slice(0, 300) };
  } catch (error) {
    return { ok: false, status: 0, detail: error instanceof Error ? error.message : "network" };
  }
}

/** Sends one update to every active subscriber of the topic (or a test address only). Returns how many were accepted by Resend. */
export async function sendUpdate(input: { topic: Topic; subject: string; body: string; link: string | null; linkLabel?: string | null; testTo?: string }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false as const, message: "Email sending is not set up (RESEND_API_KEY is missing).", recipients: 0, delivered: 0 };

  let recipients: Pick<Subscriber, "email" | "name" | "token">[];
  if (input.testTo) {
    recipients = [{ email: input.testTo, name: null, token: "test-preview" }];
  } else {
    const { data } = await createAdminClient().from("subscribers").select("email, name, token, topics").eq("status", "active").limit(5000);
    const interested = ((data ?? []) as (Subscriber & { topics: Topic[] })[]).filter((row) => (row.topics ?? ALL_TOPICS).includes(input.topic));
    // The do-not-contact list wins over a subscription.
    const blocked = await suppressedAmong(interested.map((row) => row.email));
    recipients = interested.filter((row) => !blocked.has(row.email.toLowerCase()));
  }
  if (recipients.length === 0) return { ok: false as const, message: "Nobody is subscribed to this topic yet.", recipients: 0, delivered: 0 };

  const from = process.env.UPDATES_FROM || process.env.EMAIL_FROM || DEFAULT_FROM;
  const fallback = process.env.EMAIL_FALLBACK_FROM || FALLBACK_FROM;
  let delivered = 0;
  let sender = from;
  // CAN-SPAM and the EU rules: commercial mail names the sender and its postal address.
  const identity = (await senderIdentity()).line;
  for (let index = 0; index < recipients.length; index += 100) {
    const chunk = recipients.slice(index, index + 100).map((person) => {
      const email = updateEmail({ ...input, name: person.name, token: person.token, sender: identity });
      return {
        to: [person.email],
        subject: input.subject.slice(0, 250),
        html: email.html,
        text: email.text,
        reply_to: "contact@lynvo.tech",
        headers: { "List-Unsubscribe": `<${getStudioUrl()}/api/unsubscribe/${person.token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      };
    });
    let result = await postBatch(key, chunk.map((email) => ({ ...email, from: sender })));
    if (!result.ok && (result.status === 403 || result.status === 422) && sender !== fallback) {
      console.warn(`[updates] ${sender} rejected (${result.status}): ${result.detail}. Retrying from ${fallback}.`);
      sender = fallback;
      result = await postBatch(key, chunk.map((email) => ({ ...email, from: sender })));
    }
    if (result.ok) delivered += chunk.length;
    else console.warn(`[updates] batch failed (${result.status}): ${result.detail}`);
  }
  return delivered > 0
    ? { ok: true as const, message: "", recipients: recipients.length, delivered }
    : { ok: false as const, message: "Resend did not accept the emails. Check the sending domain and try again.", recipients: recipients.length, delivered };
}
