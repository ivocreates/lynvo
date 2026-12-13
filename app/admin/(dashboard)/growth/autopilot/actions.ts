"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { can, getCurrentProfile, recordAudit, requireAdmin, type Profile } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { AUTOPILOT_KEY, blogUrl, publishToDevto, runWeeklyAutopilot } from "@/lib/growth/autopilot";
import { CHANNELS } from "@/lib/growth/social";

type Result = { ok: boolean; message: string; url?: string };
const ID = /^[\w-]{1,64}$/;

async function actor(permission: "social" | "website"): Promise<Profile> {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login?as=team");
  if (!(await can(profile, permission))) redirect("/admin?denied=1");
  return profile;
}

function refresh() {
  revalidatePath("/admin/growth/autopilot");
  revalidatePath("/admin/growth/social");
}

// ---------------------------------------------------------------- social posts & reels

const approveInput = z.object({
  caption: z.string().min(1).max(5000),
  when: z.enum(["now", "schedule"]),
  scheduledAt: z.string().max(40).optional(),
});

export async function approveSocial(id: string, input: z.input<typeof approveInput>): Promise<Result> {
  const profile = await actor("social");
  const parsed = approveInput.safeParse(input);
  if (!ID.test(id) || !parsed.success) return { ok: false, message: "Check the caption and time." };
  const db = createAdminClient();
  const { data } = await db.from("social_posts").select("id, format, media_kind, channels, approval").eq("id", id).maybeSingle();
  const post = data as { format: string | null; media_kind: string; channels: string[]; approval: string | null } | null;
  if (!post) return { ok: false, message: "That draft is gone." };
  if (post.format === "reel" && post.media_kind !== "video") return { ok: false, message: "Make the reel video first." };
  if (!post.channels?.length) return { ok: false, message: "No channels to post to. Pick them in the autopilot settings." };
  if (post.channels.includes("instagram") && post.media_kind === "none") return { ok: false, message: "Instagram needs a picture or video." };
  const when = parsed.data.when === "schedule" && parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : new Date();
  if (Number.isNaN(when.getTime())) return { ok: false, message: "Pick a valid time." };
  await db
    .from("social_posts")
    .update({ caption: parsed.data.caption, approval: "approved", status: "scheduled", scheduled_at: when.toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id);
  await recordAudit("approve", "social_posts", id, { by: profile.id });
  refresh();
  return { ok: true, message: parsed.data.when === "now" ? "Approved. It goes out within 10 minutes." : `Approved and scheduled.` };
}

export async function attachReelVideo(id: string, url: string): Promise<Result> {
  await actor("social");
  if (!ID.test(id) || !/^\/media\/[\w/.-]+$/.test(url)) return { ok: false, message: "Upload failed." };
  await createAdminClient().from("social_posts").update({ media_url: url, media_kind: "video", ai_media: true, updated_at: new Date().toISOString() }).eq("id", id);
  refresh();
  return { ok: true, message: "Reel attached. Check it, then approve." };
}

export async function skipContent(kind: "social" | "blog", id: string): Promise<Result> {
  const profile = await actor(kind === "blog" ? "website" : "social");
  if (!ID.test(id)) return { ok: false, message: "Unknown draft." };
  await createAdminClient()
    .from(kind === "blog" ? "blog_posts" : "social_posts")
    .update({ approval: "rejected", updated_at: new Date().toISOString() })
    .eq("id", id);
  await recordAudit("reject", kind === "blog" ? "blog_posts" : "social_posts", id, { by: profile.id });
  refresh();
  return { ok: true, message: "Skipped. It stays as a draft you can reuse later." };
}

// ---------------------------------------------------------------- blog

type BlogRow = { id: string; title: string; slug: string; site: string | null; content: string; excerpt: string | null; tags: unknown; cover_image_url: string | null; syndication: Record<string, unknown> | null };

async function crossPost(post: BlogRow) {
  const result = await publishToDevto(post);
  if (result.ok) {
    await createAdminClient()
      .from("blog_posts")
      .update({ syndication: { ...(post.syndication ?? {}), devto: { url: result.url, id: result.id, at: new Date().toISOString() } } })
      .eq("id", post.id);
  }
  return result;
}

export async function approveBlog(id: string, options: { devto: boolean }): Promise<Result> {
  const profile = await actor("website");
  if (!ID.test(id)) return { ok: false, message: "Unknown article." };
  const db = createAdminClient();
  const { data } = await db.from("blog_posts").select("id, title, slug, site, content, excerpt, tags, cover_image_url, syndication").eq("id", id).maybeSingle();
  const post = data as BlogRow | null;
  if (!post) return { ok: false, message: "That article is gone." };
  await db.from("blog_posts").update({ status: "published", approval: "approved", published_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id);
  await recordAudit("approve", "blog_posts", id, { by: profile.id, devto: options.devto });
  revalidatePath("/blog");
  revalidatePath(`/blog/${post.slug}`);
  refresh();
  let message = "Published on our blog.";
  if (options.devto) {
    const result = await crossPost(post);
    message += result.ok ? " Cross-posted to dev.to." : ` dev.to: ${result.error}`;
  }
  return { ok: true, message: `${message} For Medium, use Import a story below.`, url: blogUrl(post) };
}

export async function crossPostToDevto(id: string): Promise<Result> {
  await actor("website");
  if (!ID.test(id)) return { ok: false, message: "Unknown article." };
  const { data } = await createAdminClient().from("blog_posts").select("id, title, slug, site, content, excerpt, tags, cover_image_url, syndication, status").eq("id", id).maybeSingle();
  const post = data as (BlogRow & { status: string }) | null;
  if (!post || post.status !== "published") return { ok: false, message: "Publish the article first." };
  if ((post.syndication as { devto?: unknown } | null)?.devto) return { ok: false, message: "Already on dev.to." };
  const result = await crossPost(post);
  refresh();
  return result.ok ? { ok: true, message: "Cross-posted to dev.to.", url: result.url } : { ok: false, message: result.error };
}

export async function markSyndicated(id: string, platform: "medium" | "linkedin", url: string): Promise<Result> {
  await actor("website");
  if (!ID.test(id) || !/^https:\/\/[^\s]{4,300}$/.test(url)) return { ok: false, message: "Paste the full https:// link." };
  const db = createAdminClient();
  const { data } = await db.from("blog_posts").select("syndication").eq("id", id).maybeSingle();
  const current = ((data as { syndication?: Record<string, unknown> } | null)?.syndication ?? {}) as Record<string, unknown>;
  await db.from("blog_posts").update({ syndication: { ...current, [platform]: { url, at: new Date().toISOString() } } }).eq("id", id);
  refresh();
  return { ok: true, message: "Saved." };
}

// ---------------------------------------------------------------- settings

export async function saveAutopilotSettings(formData: FormData) {
  await requireAdmin();
  const number = (name: string, max: number) => Math.max(0, Math.min(max, Math.round(Number(formData.get(name) ?? 0) || 0)));
  const known = CHANNELS.map((channel) => channel.key as string);
  const value = {
    enabled: formData.get("enabled") === "on",
    posts: number("posts", 7),
    reels: number("reels", 3),
    blogs: number("blogs", 2),
    site: formData.get("site") === "tech" ? "tech" : "studio",
    channels: formData.getAll("channels").map(String).filter((channel) => known.includes(channel)),
    digest: formData.get("digest") === "on",
  };
  await createAdminClient().from("site_settings").upsert({ key: AUTOPILOT_KEY, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  await recordAudit("update", "site_settings", null, { key: AUTOPILOT_KEY });
  refresh();
  redirect("/admin/growth/autopilot?saved=1");
}

/** Makes the next missing draft of this week right away (one per press). */
export async function draftNextNow(): Promise<Result> {
  await requireAdmin();
  const result = (await runWeeklyAutopilot(true)) as Record<string, unknown>;
  refresh();
  if (result.made) return { ok: true, message: `Drafted a ${result.made}. Press again for the next one.` };
  if (result.failed) return { ok: false, message: "The AI couldn't draft it just now (the free daily allowance may be used up). Try again later." };
  if (result.notified) return { ok: true, message: "This week's drafts are all made. Partners have been emailed." };
  return { ok: true, message: "This week's drafts are all made." };
}
