import "server-only";

import { getDb } from "@/lib/db/cloudflare";
import { createAdminClient } from "@/lib/db/server";
import { getAppUrl } from "@/lib/env";
import { GRAPH, metaEnv, telegramEnv } from "@/lib/growth/config";

/**
 * Publishes LYNVO posts to channels with free APIs:
 *  - Facebook Page (Graph API: /photos, /videos, /feed)
 *  - Instagram professional account linked to that Page (Content Publishing API)
 *  - Telegram channel (Bot API)
 * LinkedIn, X and YouTube are shared from the app with one tap instead (their
 * posting APIs need paid plans or partner approval for company pages).
 */

export const CHANNELS = [
  { key: "facebook", label: "Facebook Page" },
  { key: "instagram", label: "Instagram" },
  { key: "telegram", label: "Telegram channel" },
] as const;

export type Channel = (typeof CHANNELS)[number]["key"];

export type ChannelResult = { ok: boolean; id?: string; url?: string; error?: string; pendingContainer?: string };

export type SocialPost = {
  id: string;
  title: string | null;
  caption: string;
  link_url: string | null;
  media_url: string | null;
  media_kind: "none" | "image" | "video";
  ai_media: boolean;
  channels: Channel[];
  status: string;
  scheduled_at: string | null;
  published_at: string | null;
  results: Record<string, ChannelResult>;
};

const absolute = (url: string | null) => (!url ? "" : /^https?:\/\//.test(url) ? url : `${getAppUrl()}${url.startsWith("/") ? "" : "/"}${url}`);

async function graph(path: string, params: Record<string, string>, method: "GET" | "POST" = "POST") {
  const { pageToken } = await metaEnv();
  const body = new URLSearchParams({ ...params, access_token: pageToken });
  const url = method === "GET" ? `${GRAPH}/${path}?${body}` : `${GRAPH}/${path}`;
  const response = await fetch(url, method === "GET" ? {} : { method, body });
  const data = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (!response.ok || data.error) throw new Error(data.error?.error_user_msg || data.error?.message || `HTTP ${response.status}`);
  return data;
}

const fullCaption = (post: SocialPost) => [post.caption.trim(), post.link_url && !post.caption.includes(post.link_url) ? post.link_url : ""].filter(Boolean).join("\n\n");

async function toFacebook(post: SocialPost): Promise<ChannelResult> {
  const { pageId, pageToken } = await metaEnv();
  if (!pageId || !pageToken) return { ok: false, error: "Facebook isn't connected (META_PAGE_ID, META_PAGE_TOKEN)." };
  const message = fullCaption(post);
  let data: Record<string, any>;
  if (post.media_kind === "image" && post.media_url) data = await graph(`${pageId}/photos`, { url: absolute(post.media_url), message });
  else if (post.media_kind === "video" && post.media_url) data = await graph(`${pageId}/videos`, { file_url: absolute(post.media_url), description: message });
  else data = await graph(`${pageId}/feed`, { message: post.caption, ...(post.link_url ? { link: post.link_url } : {}) });
  const id = String(data.post_id ?? data.id ?? "");
  return { ok: true, id, url: id ? `https://www.facebook.com/${id}` : undefined };
}

async function instagramPermalink(mediaId: string) {
  try {
    const data = await graph(mediaId, { fields: "permalink" }, "GET");
    return String(data.permalink ?? "");
  } catch {
    return "";
  }
}

/** Waits for a reel to finish processing (up to ~45s), then publishes it. */
async function finishInstagram(containerId: string, waitMs = 45_000): Promise<ChannelResult> {
  const { instagramId } = await metaEnv();
  const deadline = Date.now() + waitMs;
  for (;;) {
    const status = await graph(containerId, { fields: "status_code,status" }, "GET");
    if (status.status_code === "FINISHED") break;
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") return { ok: false, error: `Instagram couldn't process the video (${status.status ?? status.status_code}). Reels must be MP4 (H.264), 3–90 seconds.` };
    if (Date.now() > deadline) return { ok: false, pendingContainer: containerId, error: "Instagram is still processing the video; it will be published automatically within 10 minutes." };
    await new Promise((resolve) => setTimeout(resolve, 4_000));
  }
  const published = await graph(`${instagramId}/media_publish`, { creation_id: containerId });
  const id = String(published.id ?? "");
  return { ok: true, id, url: (await instagramPermalink(id)) || undefined };
}

async function toInstagram(post: SocialPost): Promise<ChannelResult> {
  const { instagramId, pageToken } = await metaEnv();
  if (!instagramId || !pageToken) return { ok: false, error: "Instagram isn't connected (INSTAGRAM_ACCOUNT_ID, META_PAGE_TOKEN)." };
  if (post.media_kind === "none" || !post.media_url) return { ok: false, error: "Instagram needs an image or a video." };
  const caption = fullCaption(post).slice(0, 2200);
  const params: Record<string, string> =
    post.media_kind === "video"
      ? { media_type: "REELS", video_url: absolute(post.media_url), caption, share_to_feed: "true" }
      : { image_url: absolute(post.media_url), caption };
  // Meta's "AI info" label for AI-made images and videos (Content Publishing API, Sep 2026).
  if (post.ai_media) params.is_ai_generated = "true";
  let container: Record<string, any>;
  try {
    container = await graph(`${instagramId}/media`, params);
  } catch (error) {
    // Older API versions don't know the label parameter: retry without it rather than fail the post.
    if (post.ai_media && /is_ai_generated/i.test(error instanceof Error ? error.message : "")) {
      delete params.is_ai_generated;
      container = await graph(`${instagramId}/media`, params);
    } else throw error;
  }
  return finishInstagram(String(container.id), post.media_kind === "video" ? 45_000 : 20_000);
}

async function toTelegram(post: SocialPost): Promise<ChannelResult> {
  const { token, channel } = await telegramEnv();
  if (!token || !channel) return { ok: false, error: "Telegram isn't connected (TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL)." };
  const caption = fullCaption(post);
  const method = post.media_kind === "image" ? "sendPhoto" : post.media_kind === "video" ? "sendVideo" : "sendMessage";
  const body: Record<string, string> = { chat_id: channel };
  if (method === "sendMessage") body.text = caption.slice(0, 4096);
  else {
    body[method === "sendPhoto" ? "photo" : "video"] = absolute(post.media_url);
    body.caption = caption.slice(0, 1024);
  }
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as { ok?: boolean; description?: string; result?: { message_id?: number; chat?: { username?: string } } };
  if (!data.ok) return { ok: false, error: data.description ?? `HTTP ${response.status}` };
  const username = data.result?.chat?.username;
  return { ok: true, id: String(data.result?.message_id ?? ""), url: username ? `https://t.me/${username}/${data.result?.message_id}` : undefined };
}

const PUBLISHERS: Record<Channel, (post: SocialPost) => Promise<ChannelResult>> = { facebook: toFacebook, instagram: toInstagram, telegram: toTelegram };

function overallStatus(post: SocialPost, results: Record<string, ChannelResult>) {
  const values = post.channels.map((channel) => results[channel]);
  if (values.some((value) => value?.pendingContainer)) return "publishing";
  const ok = values.filter((value) => value?.ok).length;
  return ok === values.length ? "published" : ok > 0 ? "partial" : "failed";
}

/** Publishes to every channel not yet done. Safe to call again: finished channels are skipped. */
export async function publishPost(post: SocialPost) {
  const db = createAdminClient();
  const results: Record<string, ChannelResult> = { ...(post.results ?? {}) };
  for (const channel of post.channels) {
    if (results[channel]?.ok) continue;
    try {
      const pending = results[channel]?.pendingContainer;
      results[channel] = pending && channel === "instagram" ? await finishInstagram(pending, 20_000) : await PUBLISHERS[channel](post);
    } catch (error) {
      results[channel] = { ok: false, error: (error instanceof Error ? error.message : String(error)).slice(0, 400) };
    }
  }
  const status = overallStatus(post, results);
  await db
    .from("social_posts")
    .update({ results, status, published_at: status === "published" || status === "partial" ? new Date().toISOString() : post.published_at, updated_at: new Date().toISOString() })
    .eq("id", post.id);
  return { status, results };
}

/** Cron: publishes posts whose time has come, and finishes reels Instagram was still processing. */
export async function publishDuePosts(limit = 4) {
  const db = createAdminClient();
  const now = new Date().toISOString();
  const { data: due } = await db.from("social_posts").select("*").eq("status", "scheduled").lte("scheduled_at", now).order("scheduled_at", { ascending: true }).limit(limit);
  const { data: processing } = await db.from("social_posts").select("*").eq("status", "publishing").lte("updated_at", new Date(Date.now() - 60_000).toISOString()).limit(limit);
  const posts = [...((due ?? []) as SocialPost[]), ...((processing ?? []) as SocialPost[])];
  const done: { id: string; status: string }[] = [];
  for (const post of posts) {
    // Claim it first so two cron runs never publish the same post twice.
    // (A single conditional UPDATE: atomic in D1, unlike read-then-write.)
    const claim = await getDb()
      .prepare("update social_posts set status = 'publishing', updated_at = ? where id = ? and status = ? and updated_at = ?")
      .bind(new Date().toISOString(), post.id, post.status, (post as SocialPost & { updated_at: string }).updated_at)
      .run();
    if (!claim.meta.changes) continue;
    const result = await publishPost(post);
    done.push({ id: post.id, status: result.status });
  }
  return done;
}

/** One-tap share links for channels without a free posting API. */
export function shareLinks(text: string, url: string) {
  const encodedText = encodeURIComponent(text.slice(0, 1500));
  const encodedUrl = encodeURIComponent(url);
  return {
    linkedin: `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(`${text}\n\n${url}`.slice(0, 2900))}`,
    x: `https://x.com/intent/post?text=${encodeURIComponent(text.slice(0, 250))}&url=${encodedUrl}`,
    whatsapp: `https://wa.me/?text=${encodeURIComponent(`${text}\n\n${url}`.slice(0, 2000))}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    telegram: `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`,
  };
}
