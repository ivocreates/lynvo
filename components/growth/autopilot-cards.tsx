"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Clapperboard, ExternalLink, Loader2, X } from "lucide-react";
import { makeReel } from "@/components/growth/reel-maker";
import { voiceoverAction } from "@/app/admin/(dashboard)/growth/actions";
import { approveBlog, approveSocial, attachReelVideo, crossPostToDevto, markSyndicated, skipContent } from "@/app/admin/(dashboard)/growth/autopilot/actions";

const BUTTON = "inline-flex items-center gap-1.5 rounded-card px-3 py-1.5 text-sm font-medium disabled:opacity-50";
const FIELD = "w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm focus:border-brand-700 focus:outline-none";

function useTask() {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  async function run(label: string, work: () => Promise<{ ok: boolean; message: string }>) {
    setBusy(label);
    setNote(null);
    try {
      const result = await work();
      setNote({ ok: result.ok, text: result.message });
      if (result.ok) router.refresh();
    } catch (error) {
      setNote({ ok: false, text: error instanceof Error ? error.message : "Something went wrong." });
    } finally {
      setBusy("");
    }
  }
  return { busy, note, run };
}

function istNow() {
  const ist = new Date(Date.now() + 5.5 * 3_600_000 + 3_600_000);
  return ist.toISOString().slice(0, 16);
}

export type SocialCard = {
  id: string;
  title: string | null;
  caption: string;
  media_url: string | null;
  media_kind: string;
  format: string | null;
  channels: string[];
  notes: { background?: string | null; reel_lines?: string[]; linkedin?: string; x_post?: string };
};

export function SocialApproval({ post }: { post: SocialCard }) {
  const { busy, note, run } = useTask();
  const [caption, setCaption] = useState(post.caption);
  const [lines, setLines] = useState((post.notes.reel_lines ?? []).join("\n"));
  const [voice, setVoice] = useState(true);
  const [when, setWhen] = useState<"now" | "schedule">("now");
  const [at, setAt] = useState(istNow());
  const [progress, setProgress] = useState(0);
  const isReel = post.format === "reel";
  const hasVideo = post.media_kind === "video";

  const makeVideo = () =>
    run("reel", async () => {
      if (!post.notes.background) return { ok: false, message: "This reel has no background picture. Make it in the Social studio instead." };
      let voiceover: string | undefined;
      if (voice) {
        const spoken = await voiceoverAction(lines.split("\n").join(". "));
        if (!spoken.ok) return { ok: false, message: spoken.message };
        voiceover = spoken.audio;
      }
      const reel = await makeReel({ imageUrl: post.notes.background, lines: lines.split("\n"), voiceover, cta: "Message us on WhatsApp for a free consultation", onProgress: setProgress });
      const response = await fetch("/admin/growth/upload", { method: "PUT", headers: { "Content-Type": reel.type }, body: reel.blob });
      const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!response.ok || !data.url) return { ok: false, message: data.error ?? "Upload failed." };
      return attachReelVideo(post.id, data.url);
    });

  return (
    <li className="overflow-hidden rounded-card border border-border bg-surface">
      <div className="grid gap-0 sm:grid-cols-[12rem_1fr]">
        <div className="bg-canvas-warm">
          {hasVideo && post.media_url ? (
            <video src={post.media_url} controls className="h-full max-h-80 w-full object-cover" />
          ) : post.media_url || post.notes.background ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={(post.media_url || post.notes.background) as string} alt="" className="h-full max-h-80 w-full object-cover" />
          ) : (
            <div className="flex h-40 items-center justify-center text-xs text-text-primary/50">No picture</div>
          )}
        </div>
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-brand-700/10 px-2 py-0.5 text-[11px] font-medium uppercase text-brand-700">{isReel ? "Reel" : "Post"}</span>
            <p className="font-medium text-ink-900">{post.title ?? "Untitled"}</p>
            <span className="text-xs text-text-primary/50">→ {post.channels.join(", ") || "no channels"}</span>
          </div>
          <textarea value={caption} onChange={(event) => setCaption(event.target.value)} rows={6} className={FIELD} aria-label="Caption" />
          {isReel && !hasVideo && (
            <div className="rounded-card border border-dashed border-border p-3">
              <label className="text-xs text-text-primary/70">
                On-screen lines (one per line)
                <textarea value={lines} onChange={(event) => setLines(event.target.value)} rows={4} className={`${FIELD} mt-1`} />
              </label>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" checked={voice} onChange={(event) => setVoice(event.target.checked)} /> AI voice-over
                </label>
                <button type="button" onClick={makeVideo} disabled={Boolean(busy)} className={`${BUTTON} bg-ink-900 text-white hover:bg-brand-700`}>
                  {busy === "reel" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Clapperboard aria-hidden className="h-4 w-4" />}
                  {busy === "reel" ? `Making… ${Math.round(progress * 100)}%` : "Make reel video"}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-text-primary/50">The video is made in this browser (Chrome or Edge make MP4s Instagram accepts).</p>
            </div>
          )}
          {(post.notes.linkedin || post.notes.x_post) && (
            <details className="text-sm">
              <summary className="cursor-pointer text-text-primary/70">LinkedIn and X versions (copy and post by hand)</summary>
              {post.notes.linkedin && <p className="mt-2 whitespace-pre-line rounded-card bg-canvas-warm p-2 text-xs">{post.notes.linkedin}</p>}
              {post.notes.x_post && <p className="mt-2 whitespace-pre-line rounded-card bg-canvas-warm p-2 text-xs">{post.notes.x_post}</p>}
            </details>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <select value={when} onChange={(event) => setWhen(event.target.value as "now" | "schedule")} className="rounded-card border border-border bg-surface px-2 py-1.5 text-sm" aria-label="When">
              <option value="now">Post now</option>
              <option value="schedule">Schedule</option>
            </select>
            {when === "schedule" && (
              <input
                type="datetime-local"
                value={at}
                onChange={(event) => setAt(event.target.value)}
                className="rounded-card border border-border bg-surface px-2 py-1.5 text-sm"
                aria-label="Time (IST)"
              />
            )}
            <button
              type="button"
              disabled={Boolean(busy) || (isReel && !hasVideo)}
              onClick={() => run("approve", () => approveSocial(post.id, { caption, when, scheduledAt: when === "schedule" ? `${at}:00+05:30` : undefined }))}
              className={`${BUTTON} bg-success text-white hover:opacity-90`}
            >
              {busy === "approve" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Check aria-hidden className="h-4 w-4" />} Approve
            </button>
            <button type="button" disabled={Boolean(busy)} onClick={() => run("skip", () => skipContent("social", post.id))} className={`${BUTTON} border border-border hover:bg-canvas-warm`}>
              <X aria-hidden className="h-4 w-4" /> Skip
            </button>
          </div>
          {note && <p role="status" className={`text-sm ${note.ok ? "text-success" : "text-error"}`}>{note.text}</p>}
        </div>
      </div>
    </li>
  );
}

export type BlogCard = {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string;
  cover_image_url: string | null;
  site: string | null;
  status: string;
  approval: string | null;
  syndication: { devto?: { url: string }; medium?: { url: string }; linkedin?: { url: string } } | null;
  url: string;
};

export function BlogApproval({ post, devtoReady }: { post: BlogCard; devtoReady: boolean }) {
  const { busy, note, run } = useTask();
  const [devto, setDevto] = useState(devtoReady);
  const words = post.content.split(/\s+/).filter(Boolean).length;
  return (
    <li className="overflow-hidden rounded-card border border-border bg-surface">
      {post.cover_image_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.cover_image_url} alt="" className="h-40 w-full object-cover" />
      )}
      <div className="space-y-3 p-4">
        <div>
          <span className="rounded-full bg-brand-700/10 px-2 py-0.5 text-[11px] font-medium uppercase text-brand-700">Blog · {post.site === "tech" ? "lynvo.tech" : "lynvo.studio"}</span>
          <h3 className="mt-2 font-display text-lg font-semibold text-ink-900">{post.title}</h3>
          {post.excerpt && <p className="text-sm text-text-primary/70">{post.excerpt}</p>}
          <p className="mt-1 text-xs text-text-primary/50">{words} words · about {Math.max(1, Math.round(words / 220))} min read</p>
        </div>
        <details>
          <summary className="cursor-pointer text-sm text-brand-700">Read the article</summary>
          <div className="mt-2 max-h-96 overflow-y-auto whitespace-pre-line rounded-card bg-canvas-warm p-3 text-sm leading-6">{post.content}</div>
        </details>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={devto} disabled={!devtoReady} onChange={(event) => setDevto(event.target.checked)} />
            Also post to dev.to{!devtoReady && " (add the key in Connections)"}
          </label>
          <button type="button" disabled={Boolean(busy)} onClick={() => run("approve", () => approveBlog(post.id, { devto }))} className={`${BUTTON} bg-success text-white hover:opacity-90`}>
            {busy === "approve" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Check aria-hidden className="h-4 w-4" />} Approve &amp; publish
          </button>
          <Link href={`/admin/blog/${post.id}`} className={`${BUTTON} border border-border hover:bg-canvas-warm`}>
            Edit first
          </Link>
          <button type="button" disabled={Boolean(busy)} onClick={() => run("skip", () => skipContent("blog", post.id))} className={`${BUTTON} border border-border hover:bg-canvas-warm`}>
            <X aria-hidden className="h-4 w-4" /> Skip
          </button>
        </div>
        {note && <p role="status" className={`text-sm ${note.ok ? "text-success" : "text-error"}`}>{note.text}</p>}
      </div>
    </li>
  );
}

/** A published article: where it is, and one-click ways to put it on other platforms. */
export function BlogSyndication({ post, devtoReady }: { post: BlogCard; devtoReady: boolean }) {
  const { busy, note, run } = useTask();
  const [medium, setMedium] = useState("");
  const share = encodeURIComponent(post.url);
  return (
    <li className="rounded-card border border-border bg-surface p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <a href={post.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-ink-900 hover:underline">
          {post.title} <ExternalLink aria-hidden className="h-3.5 w-3.5" />
        </a>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-success/10 px-2 py-0.5 text-xs text-success">Our blog</span>
        {post.syndication?.devto ? (
          <a href={post.syndication.devto.url} target="_blank" rel="noreferrer" className="rounded-full bg-success/10 px-2 py-0.5 text-xs text-success hover:underline">
            dev.to ✓
          </a>
        ) : (
          <button type="button" disabled={!devtoReady || Boolean(busy)} onClick={() => run("devto", () => crossPostToDevto(post.id))} className="rounded-full border border-border px-2 py-0.5 text-xs hover:bg-canvas-warm disabled:opacity-50">
            {busy === "devto" ? "Posting…" : "Post to dev.to"}
          </button>
        )}
        {post.syndication?.medium ? (
          <a href={post.syndication.medium.url} target="_blank" rel="noreferrer" className="rounded-full bg-success/10 px-2 py-0.5 text-xs text-success hover:underline">
            Medium ✓
          </a>
        ) : (
          <a href="https://medium.com/p/import" target="_blank" rel="noreferrer" className="rounded-full border border-border px-2 py-0.5 text-xs hover:bg-canvas-warm" title={`Paste ${post.url} into Medium's importer`}>
            Import to Medium
          </a>
        )}
        <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${share}`} target="_blank" rel="noreferrer" className="rounded-full border border-border px-2 py-0.5 text-xs hover:bg-canvas-warm">
          Share on LinkedIn
        </a>
        <a href={`https://x.com/intent/post?url=${share}&text=${encodeURIComponent(post.title)}`} target="_blank" rel="noreferrer" className="rounded-full border border-border px-2 py-0.5 text-xs hover:bg-canvas-warm">
          Share on X
        </a>
      </div>
      {!post.syndication?.medium && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input value={medium} onChange={(event) => setMedium(event.target.value)} placeholder="Medium link after importing (optional)" className="min-w-[14rem] flex-1 rounded-card border border-border bg-canvas-warm px-2 py-1 text-xs" />
          <button type="button" disabled={!medium || Boolean(busy)} onClick={() => run("medium", () => markSyndicated(post.id, "medium", medium.trim()))} className="rounded-card border border-border px-2 py-1 text-xs hover:bg-canvas-warm disabled:opacity-50">
            Save
          </button>
        </div>
      )}
      {note && <p role="status" className={`mt-1 text-xs ${note.ok ? "text-success" : "text-error"}`}>{note.text}</p>}
    </li>
  );
}

export function DraftNextButton({ action }: { action: () => Promise<{ ok: boolean; message: string }> }) {
  const { busy, note, run } = useTask();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={Boolean(busy)} onClick={() => run("next", action)} className={`${BUTTON} border border-border hover:bg-canvas-warm`}>
        {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Draft the next one now
      </button>
      {note && <span role="status" className={`text-sm ${note.ok ? "text-success" : "text-error"}`}>{note.text}</span>}
    </div>
  );
}
