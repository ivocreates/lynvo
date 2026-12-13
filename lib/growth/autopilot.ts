import "server-only";

import { createAdminClient } from "@/lib/db/server";
import { getSecrets } from "@/lib/secrets";
import { sendEmail } from "@/lib/email";
import { getAppUrl, getStudioUrl, getTechUrl } from "@/lib/env";
import { draftBlogPost, draftSocialPost, weeklyContentPlan } from "@/lib/ai";
import { generateImage } from "@/lib/growth/ai-media";
import { getGrowthConfig } from "@/lib/growth/config";
import { RECEIVABLE_STATUSES, addDays, formatMoney, todayIso } from "@/lib/admin/billing";
import { OPEN_STATUSES } from "@/lib/crm";

/**
 * The weekly AI autopilot. Every week it drafts one blog article, two image
 * posts and one reel script, then asks the partners to approve them in
 * LYNVO OS → AI autopilot. Nothing is published without a person's yes.
 * It makes one item per cron run (every 10 minutes), so a slow or failed AI
 * call never blocks the others, and it stops after a few failed attempts.
 */

export const AUTOPILOT_KEY = "autopilot_config";
const STATE_KEY = "autopilot_state";
const MAX_ATTEMPTS = 6;

export type AutopilotConfig = {
  enabled: boolean;
  posts: number;
  reels: number;
  blogs: number;
  site: "studio" | "tech";
  channels: string[];
  digest: boolean;
};

export const DEFAULT_AUTOPILOT: AutopilotConfig = { enabled: true, posts: 2, reels: 1, blogs: 1, site: "studio", channels: ["facebook", "instagram"], digest: true };

type State = { week: string; attempts: number; notified: boolean; digest: boolean; plan?: Plan };
type Plan = Awaited<ReturnType<typeof weeklyContentPlan>>;

export async function getAutopilotConfig(): Promise<AutopilotConfig> {
  const { data } = await createAdminClient().from("site_settings").select("value").eq("key", AUTOPILOT_KEY).maybeSingle();
  const saved = ((data as { value?: Partial<AutopilotConfig> } | null)?.value ?? {}) as Partial<AutopilotConfig>;
  return { ...DEFAULT_AUTOPILOT, ...saved };
}

/** Monday 00:00 UTC of this week, and an ISO-week label like 2026-W50. */
export function weekOf(date = new Date()) {
  const day = (date.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - day));
  const thursday = new Date(monday.getTime() + 3 * 86_400_000);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return { start: monday.toISOString(), label: `${thursday.getUTCFullYear()}-W${String(week).padStart(2, "0")}` };
}

async function saveState(state: State) {
  await createAdminClient().from("site_settings").upsert({ key: STATE_KEY, value: state, updated_at: new Date().toISOString() }, { onConflict: "key" });
}

/** People who approve content and get the weekly digest: partners and admins. */
async function partnerEmails() {
  const { data } = await createAdminClient().from("profiles").select("email, role").in("role", ["super_admin", "senior_partner", "admin", "junior_partner"]).eq("is_active", true);
  return [...new Set(((data ?? []) as { email: string }[]).map((row) => row.email).filter(Boolean))];
}

const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_-]+/g, "-")
    .slice(0, 70)
    .replace(/-+$/, "");

async function uniqueSlug(base: string) {
  const db = createAdminClient();
  let slug = slugify(base) || `article-${Date.now()}`;
  for (let attempt = 2; attempt < 20; attempt += 1) {
    const { data } = await db.from("blog_posts").select("id").eq("slug", slug).maybeSingle();
    if (!data) return slug;
    slug = `${slugify(base)}-${attempt}`;
  }
  return `${slug}-${Date.now()}`;
}

async function imageOrNull(prompt: string) {
  try {
    return await generateImage(prompt);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- making the drafts

async function makeBlog(plan: Plan, config: AutopilotConfig) {
  const growth = await getGrowthConfig();
  const draft = await draftBlogPost({ topic: plan.blog.topic, angle: plan.blog.angle, brandVoice: growth.social.brandVoice });
  const cover = await imageOrNull(draft.cover_prompt);
  await createAdminClient()
    .from("blog_posts")
    .insert({
      title: draft.title.slice(0, 200),
      slug: await uniqueSlug(draft.title),
      excerpt: draft.excerpt.slice(0, 300),
      content: draft.content,
      tags: draft.tags.map((tag) => tag.toLowerCase().replace(/[^a-z0-9]/g, "")).filter(Boolean).slice(0, 4),
      cover_image_url: cover,
      seo_title: draft.seo_title.slice(0, 70),
      seo_description: draft.seo_description.slice(0, 160),
      status: "draft",
      site: config.site,
      approval: "pending",
      origin: "autopilot",
    });
}

async function makeSocial(topic: { topic: string; goal: string }, format: "post" | "reel", config: AutopilotConfig) {
  const growth = await getGrowthConfig();
  const draft = await draftSocialPost({ topic: topic.topic, goal: topic.goal, format, brandVoice: growth.social.brandVoice, hashtags: growth.social.hashtags });
  const image = await imageOrNull(draft.image_prompt);
  const caption = `${draft.caption.trim()}\n\n${draft.hashtags.map((tag) => `#${tag.replace(/^#/, "")}`).join(" ")}`;
  await createAdminClient()
    .from("social_posts")
    .insert({
      title: draft.title.slice(0, 200),
      caption,
      link_url: config.site === "tech" ? getTechUrl() : getStudioUrl(),
      // A post uses its picture directly; a reel keeps it as the background until someone makes the video.
      media_url: format === "post" ? image : null,
      media_kind: format === "post" && image ? "image" : "none",
      ai_media: Boolean(image),
      channels: config.channels,
      status: "draft",
      approval: "pending",
      origin: "autopilot",
      format,
      notes: JSON.stringify({ background: image, reel_lines: draft.reel_lines, linkedin: draft.linkedin, x_post: draft.x_post }),
    });
}

/** One step of this week's autopilot. Called by the cron every 10 minutes; cheap when there is nothing to do. */
export async function runWeeklyAutopilot(force = false) {
  const config = await getAutopilotConfig();
  if (!config.enabled && !force) return { skipped: "off" };
  const now = new Date();
  const week = weekOf(now);
  // From Monday 10:00 IST.
  if (!force && Date.now() < Date.parse(week.start) + 4.5 * 3_600_000) return { skipped: "before Monday 10:00 IST" };

  const db = createAdminClient();
  const { data: stateRow } = await db.from("site_settings").select("value").eq("key", STATE_KEY).maybeSingle();
  let state = ((stateRow as { value?: State } | null)?.value ?? null) as State | null;
  if (!state || state.week !== week.label) state = { week: week.label, attempts: 0, notified: false, digest: false };

  // The digest goes with the scheduled Monday run, not with "draft the next one now".
  if (config.digest && !state.digest && !force) {
    state.digest = true;
    await saveState(state);
    await sendWeeklyDigest().catch((error) => console.warn("[autopilot] digest failed:", error));
  }

  const [{ count: blogs }, { count: posts }, { count: reels }] = await Promise.all([
    db.from("blog_posts").select("id", { count: "exact", head: true }).eq("origin", "autopilot").gte("created_at", week.start),
    db.from("social_posts").select("id", { count: "exact", head: true }).eq("origin", "autopilot").eq("format", "post").gte("created_at", week.start),
    db.from("social_posts").select("id", { count: "exact", head: true }).eq("origin", "autopilot").eq("format", "reel").gte("created_at", week.start),
  ]);
  const missing = { blog: config.blogs - (blogs ?? 0), post: config.posts - (posts ?? 0), reel: config.reels - (reels ?? 0) };
  const complete = missing.blog <= 0 && missing.post <= 0 && missing.reel <= 0;

  if (!complete && (state.attempts < MAX_ATTEMPTS || force)) {
    state.attempts += 1;
    await saveState(state);
    try {
      if (!state.plan) {
        const [{ data: recentBlogs }, { data: recentPosts }] = await Promise.all([
          db.from("blog_posts").select("title").order("created_at", { ascending: false }).limit(20),
          db.from("social_posts").select("title").order("created_at", { ascending: false }).limit(20),
        ]);
        state.plan = await weeklyContentPlan([...((recentBlogs ?? []) as { title: string }[]), ...((recentPosts ?? []) as { title: string | null }[])].map((row) => row.title ?? "").filter(Boolean));
        await saveState(state);
      }
      const plan = state.plan;
      if (missing.blog > 0) await makeBlog(plan, config);
      else if (missing.post > 0) await makeSocial(plan.posts[(posts ?? 0) % Math.max(1, plan.posts.length)] ?? plan.reel, "post", config);
      else if (missing.reel > 0) await makeSocial(plan.reel, "reel", config);
      return { made: missing.blog > 0 ? "blog" : missing.post > 0 ? "post" : "reel" };
    } catch (error) {
      console.warn("[autopilot] draft failed:", error instanceof Error ? error.message : error);
      return { failed: true };
    }
  }

  if (!state.notified) {
    state.notified = true;
    await saveState(state);
    await notifyPartners(week.start);
    return { notified: true };
  }
  return { done: true };
}

/** "This week's content is ready to approve", to every partner. */
export async function notifyPartners(since: string) {
  const db = createAdminClient();
  const [{ data: blogRows }, { data: postRows }] = await Promise.all([
    db.from("blog_posts").select("title").eq("approval", "pending").gte("created_at", since),
    db.from("social_posts").select("title, format").eq("approval", "pending").gte("created_at", since),
  ]);
  const blogs = (blogRows ?? []) as { title: string }[];
  const posts = (postRows ?? []) as { title: string | null; format: string | null }[];
  if (!blogs.length && !posts.length) return false;
  const to = await partnerEmails();
  if (!to.length) return false;
  const url = `${getAppUrl()}/admin/growth/autopilot`;
  const lines = [...blogs.map((blog) => `Blog: ${blog.title}`), ...posts.map((post) => `${post.format === "reel" ? "Reel" : "Post"}: ${post.title ?? "Untitled"}`)];
  return sendEmail({
    to,
    subject: `This week's content is ready to approve (${lines.length})`,
    text: `The AI autopilot drafted this week's content:\n\n${lines.join("\n")}\n\nApprove, edit or skip each one: ${url}\n\nNothing is published until a partner approves it.`,
    branded: {
      stamp: "AI AUTOPILOT",
      heading: "This week's content is ready",
      paragraphs: ["The AI autopilot drafted this week's content. Nothing is published until a partner approves it.", lines.join("\n")],
      button: { label: "Review and approve", url },
    },
  });
}

/** Monday digest for partners: sales, money and what's waiting, from the database (no AI guesses). */
export async function sendWeeklyDigest() {
  const db = createAdminClient();
  const today = todayIso();
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [{ count: newLeads }, { count: due }, { count: won }, { data: owed }, { data: renewals }, { count: tasks }] = await Promise.all([
    db.from("crm_leads").select("id", { count: "exact", head: true }).gte("created_at", weekAgo),
    db.from("crm_leads").select("id", { count: "exact", head: true }).lte("next_follow_up", today).in("status", OPEN_STATUSES),
    db.from("crm_leads").select("id", { count: "exact", head: true }).eq("status", "won").gte("updated_at", weekAgo),
    db.from("billing_documents").select("currency, balance_due, due_date").eq("doc_type", "invoice").in("status", RECEIVABLE_STATUSES).gt("balance_due", 0),
    db.from("client_subscriptions").select("name, next_invoice_on, clients(name)").eq("status", "active").lte("next_invoice_on", addDays(today, 7)).order("next_invoice_on"),
    db.from("staff_tasks").select("id", { count: "exact", head: true }).in("status", ["todo", "working", "blocked"]).lt("due_date", today),
  ]);
  const money = new Map<string, { owed: number; overdue: number }>();
  for (const doc of (owed ?? []) as { currency: string; balance_due: number; due_date: string | null }[]) {
    const entry = money.get(doc.currency) ?? { owed: 0, overdue: 0 };
    entry.owed += Number(doc.balance_due);
    if (doc.due_date && doc.due_date < today) entry.overdue += Number(doc.balance_due);
    money.set(doc.currency, entry);
  }
  const owedText = [...money.entries()].map(([currency, entry]) => `${formatMoney(entry.owed, currency)} owed (${formatMoney(entry.overdue, currency)} overdue)`).join("; ") || "Nothing owed";
  const renewalLines = ((renewals ?? []) as { name: string; next_invoice_on: string; clients: { name: string } | null }[]).map((row) => `${row.clients?.name ?? "Client"}: ${row.name} on ${row.next_invoice_on}`);
  const to = await partnerEmails();
  if (!to.length) return false;
  const details: [string, string][] = [
    ["New leads this week", String(newLeads ?? 0)],
    ["Follow-ups due", String(due ?? 0)],
    ["Won this week", String(won ?? 0)],
    ["Money", owedText],
    ["Overdue team tasks", String(tasks ?? 0)],
  ];
  return sendEmail({
    to,
    subject: "LYNVO weekly digest",
    text: [...details.map(([label, value]) => `${label}: ${value}`), "", "Maintenance invoices in the next 7 days:", ...(renewalLines.length ? renewalLines : ["None"]), "", `${getAppUrl()}/admin`].join("\n"),
    branded: {
      stamp: "WEEKLY DIGEST",
      heading: "Your week at LYNVO",
      paragraphs: ["Here's where things stand this Monday.", renewalLines.length ? `Maintenance invoices going out in the next 7 days:\n${renewalLines.join("\n")}` : "No maintenance invoices in the next 7 days."],
      details,
      button: { label: "Open LYNVO OS", url: `${getAppUrl()}/admin` },
    },
  });
}

// ---------------------------------------------------------------- syndication

export function blogUrl(post: { slug: string; site: string | null }) {
  return `${post.site === "tech" ? getTechUrl() : getStudioUrl()}/blog/${post.slug}`;
}

/** Cross-posts a published article to dev.to with our page as the canonical URL (no SEO penalty). */
export async function publishToDevto(post: { title: string; slug: string; site: string | null; content: string; excerpt: string | null; tags: unknown; cover_image_url: string | null }) {
  const { DEVTO_API_KEY: key } = await getSecrets(["DEVTO_API_KEY"]);
  if (!key) return { ok: false as const, error: "Add a dev.to API key in Connections first." };
  const canonical = blogUrl(post);
  const tags = (Array.isArray(post.tags) ? post.tags : []).map((tag) => String(tag).toLowerCase().replace(/[^a-z0-9]/g, "")).filter(Boolean).slice(0, 4);
  const cover = post.cover_image_url ? (/^https?:/.test(post.cover_image_url) ? post.cover_image_url : `${getAppUrl()}${post.cover_image_url}`) : undefined;
  try {
    const response = await fetch("https://dev.to/api/articles", {
      method: "POST",
      headers: { "api-key": key, "Content-Type": "application/json", Accept: "application/vnd.forem.api-v1+json" },
      body: JSON.stringify({
        article: {
          title: post.title,
          body_markdown: `${post.content}\n\n---\n*Originally published at [${new URL(canonical).host}](${canonical}).*`,
          published: true,
          tags,
          canonical_url: canonical,
          description: post.excerpt ?? undefined,
          main_image: cover,
        },
      }),
    });
    const data = (await response.json().catch(() => ({}))) as { url?: string; id?: number; error?: string };
    if (!response.ok || !data.url) return { ok: false as const, error: data.error || `dev.to said HTTP ${response.status}` };
    return { ok: true as const, url: data.url, id: data.id };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Network error" };
  }
}
