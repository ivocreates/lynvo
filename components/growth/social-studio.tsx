"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clapperboard, Download, ImagePlus, Lightbulb, Loader2, Mic, Send, Sparkles, Upload } from "lucide-react";
import { generateIdeas, generateImageAction, generateSocialDraft, savePost, voiceoverAction } from "@/app/admin/(dashboard)/growth/actions";
import { dataUrlToBytes, makeReel, supportedReelType } from "@/components/growth/reel-maker";

const FIELD = "w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";
const BUTTON = "inline-flex items-center justify-center gap-2 rounded-card px-3 py-2 text-sm font-medium disabled:opacity-50";

type ChannelInfo = { key: "facebook" | "instagram" | "telegram"; label: string; connected: boolean };
type Idea = { topic: string; format: "post" | "reel" | "carousel"; why: string };
type Media = { url: string; kind: "image" | "video"; ai: boolean } | null;

async function upload(blob: Blob, type: string) {
  const response = await fetch("/admin/growth/upload", { method: "PUT", headers: { "Content-Type": type }, body: blob });
  const data = (await response.json().catch(() => ({}))) as { url?: string; kind?: "image" | "video"; error?: string };
  if (!response.ok || !data.url) throw new Error(data.error ?? "Upload failed.");
  return { url: data.url, kind: data.kind ?? (type.startsWith("video/") ? "video" : "image") } as const;
}

function istInputValue(date: Date) {
  const ist = new Date(date.getTime() + 5.5 * 3_600_000);
  return ist.toISOString().slice(0, 16);
}

export default function SocialStudio({ channels, defaultHashtags }: { channels: ChannelInfo[]; defaultHashtags: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string>("");
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  // Brief
  const [topic, setTopic] = useState("");
  const [goal, setGoal] = useState("");
  const [format, setFormat] = useState<"post" | "reel" | "carousel">("post");
  const [ideas, setIdeas] = useState<Idea[]>([]);

  // Post
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [linkUrl, setLinkUrl] = useState("https://lynvo.studio");
  const [imagePrompt, setImagePrompt] = useState("");
  const [reelLines, setReelLines] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [xPost, setXPost] = useState("");
  const [media, setMedia] = useState<Media>(null);
  const [backgroundImage, setBackgroundImage] = useState<string>("");
  const [backgroundAi, setBackgroundAi] = useState(false);
  const [voiceover, setVoiceover] = useState("");
  const [voiceUrl, setVoiceUrl] = useState("");
  const [reelProgress, setReelProgress] = useState(0);
  const [picked, setPicked] = useState<string[]>(channels.filter((channel) => channel.connected).map((channel) => channel.key));
  const [when, setWhen] = useState<"now" | "schedule" | "draft">("schedule");
  const [scheduledAt, setScheduledAt] = useState(() => istInputValue(new Date(Date.now() + 2 * 3_600_000)));
  const fileInput = useRef<HTMLInputElement>(null);
  const reelSupport = useMemo(() => (typeof window === "undefined" ? "" : supportedReelType()), []);

  // The voice-over is kept as a blob: URL for the <audio> preview (CSP allows blob:, not data:).
  useEffect(() => {
    if (!voiceover) return setVoiceUrl("");
    const url = URL.createObjectURL(new Blob([dataUrlToBytes(voiceover)], { type: "audio/mpeg" }));
    setVoiceUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [voiceover]);

  const say = (ok: boolean, message: string) => setNotice({ ok, message });

  async function task(label: string, work: () => Promise<void>) {
    setBusy(label);
    setNotice(null);
    try {
      await work();
    } catch (error) {
      say(false, error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusy("");
    }
  }

  const write = () =>
    task("write", async () => {
      const result = await generateSocialDraft({ topic, goal, format });
      if (!result.ok || !result.draft) return say(false, result.message);
      const draft = result.draft;
      setTitle(draft.title);
      setCaption(`${draft.caption.trim()}\n\n${draft.hashtags.map((tag) => `#${tag.replace(/^#/, "")}`).join(" ")}`);
      setImagePrompt(draft.image_prompt);
      setReelLines(draft.reel_lines.join("\n"));
      setLinkedin(draft.linkedin);
      setXPost(draft.x_post);
      say(true, result.message);
    });

  const makeImage = () =>
    task("image", async () => {
      const result = await generateImageAction(imagePrompt || topic);
      if (!result.ok) return say(false, result.message);
      setBackgroundImage(result.url);
      setBackgroundAi(true);
      setMedia({ url: result.url, kind: "image", ai: true });
      say(true, "Image ready. It's labelled as AI-made when posted to Instagram.");
    });

  const makeVoice = () =>
    task("voice", async () => {
      const result = await voiceoverAction(reelLines.split("\n").join(". "));
      if (!result.ok) return say(false, result.message);
      setVoiceover(result.audio);
      say(true, "Voice-over ready. Listen below, then make the reel.");
    });

  const makeVideo = () =>
    task("reel", async () => {
      if (!backgroundImage) return say(false, "Make or upload a background image first.");
      setReelProgress(0);
      const reel = await makeReel({
        imageUrl: backgroundImage,
        lines: reelLines.split("\n"),
        voiceover: voiceover || undefined,
        cta: "Message us on WhatsApp for a free consultation",
        onProgress: setReelProgress,
      });
      const uploaded = await upload(reel.blob, reel.type);
      // AI picture or AI voice → the reel is labelled as AI-made.
      setMedia({ url: uploaded.url, kind: "video", ai: backgroundAi || Boolean(voiceover) });
      say(true, `Reel ready (${Math.round(reel.seconds)}s, ${reel.type === "video/mp4" ? "MP4" : "WebM: Instagram needs MP4, use Chrome or Edge"}).`);
    });

  const uploadFile = (file: File) =>
    task("upload", async () => {
      const uploaded = await upload(file, file.type);
      setMedia({ url: uploaded.url, kind: uploaded.kind, ai: false });
      if (uploaded.kind === "image") {
        setBackgroundImage(uploaded.url);
        setBackgroundAi(false);
      }
      say(true, "Uploaded.");
    });

  const suggest = () =>
    task("ideas", async () => {
      const result = await generateIdeas(10);
      if (!result.ok) return say(false, result.message);
      setIdeas(result.ideas);
    });

  function submit() {
    start(async () => {
      const result = await savePost({
        title,
        caption,
        link_url: linkUrl.trim(),
        media_url: media?.url ?? "",
        media_kind: media?.kind ?? "none",
        ai_media: media?.ai ?? false,
        channels: picked as ("facebook" | "instagram" | "telegram")[],
        when,
        scheduled_at: scheduledAt,
      });
      say(result.ok, result.message);
      if (result.ok) router.refresh();
    });
  }

  const shareText = (text: string) => encodeURIComponent(text);
  const absoluteLink = linkUrl || "https://lynvo.studio";

  return (
    <div className="space-y-6">
      {/* 1. Brief */}
      <section className="rounded-card border border-border bg-surface p-4">
        <h2 className="font-medium text-ink-900">1. What's the post about?</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_140px]">
          <label className="text-xs text-text-primary/70">
            Topic
            <input value={topic} onChange={(event) => setTopic(event.target.value)} maxLength={500} placeholder="5 signs your business website is losing customers" className={`${FIELD} mt-1`} />
          </label>
          <label className="text-xs text-text-primary/70">
            Goal (optional)
            <input value={goal} onChange={(event) => setGoal(event.target.value)} maxLength={300} placeholder="Get website redesign enquiries from restaurants" className={`${FIELD} mt-1`} />
          </label>
          <label className="text-xs text-text-primary/70">
            Format
            <select value={format} onChange={(event) => setFormat(event.target.value as typeof format)} className={`${FIELD} mt-1`}>
              <option value="post">Post</option>
              <option value="reel">Reel</option>
              <option value="carousel">Carousel text</option>
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={write} disabled={Boolean(busy) || topic.trim().length < 3} className={`${BUTTON} bg-brand-700 text-text-inverse`}>
            {busy === "write" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Sparkles aria-hidden className="h-4 w-4" />} Write it with AI
          </button>
          <button type="button" onClick={suggest} disabled={Boolean(busy)} className={`${BUTTON} border border-border`}>
            {busy === "ideas" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Lightbulb aria-hidden className="h-4 w-4" />} Suggest 10 ideas
          </button>
        </div>
        {ideas.length > 0 && (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {ideas.map((idea) => (
              <li key={idea.topic}>
                <button type="button" onClick={() => { setTopic(idea.topic); setFormat(idea.format); }} className="w-full rounded-card border border-border p-2 text-left text-sm hover:border-brand-700/50">
                  <span className="font-medium text-ink-900">{idea.topic}</span> <span className="text-xs text-brand-700">{idea.format}</span>
                  <span className="block text-xs text-text-primary/60">{idea.why}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 2. Copy */}
      <section className="rounded-card border border-border bg-surface p-4">
        <h2 className="font-medium text-ink-900">2. Caption</h2>
        <div className="mt-3 grid gap-3">
          <label className="text-xs text-text-primary/70">
            Internal title
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} className={`${FIELD} mt-1`} />
          </label>
          <label className="text-xs text-text-primary/70">
            Caption (Facebook, Instagram, Telegram) · {caption.length}/2200
            <textarea value={caption} onChange={(event) => setCaption(event.target.value)} rows={8} maxLength={5000} className={`${FIELD} mt-1`} placeholder={`Write here, or use “Write it with AI”.\n\n${defaultHashtags}`} />
          </label>
          <label className="text-xs text-text-primary/70">
            Link (optional)
            <input value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} maxLength={500} className={`${FIELD} mt-1`} />
          </label>
        </div>
      </section>

      {/* 3. Media */}
      <section className="rounded-card border border-border bg-surface p-4">
        <h2 className="font-medium text-ink-900">3. Picture or reel</h2>
        <div className="mt-3 grid gap-4 lg:grid-cols-[1fr_260px]">
          <div className="space-y-3">
            <label className="block text-xs text-text-primary/70">
              Describe the picture (no text in it: the reel adds words)
              <textarea value={imagePrompt} onChange={(event) => setImagePrompt(event.target.value)} rows={2} maxLength={1800} className={`${FIELD} mt-1`} placeholder="A cosy Goan café counter at golden hour, laptop showing a clean website, warm tones" />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={makeImage} disabled={Boolean(busy) || (imagePrompt || topic).trim().length < 5} className={`${BUTTON} bg-brand-700 text-text-inverse`}>
                {busy === "image" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <ImagePlus aria-hidden className="h-4 w-4" />} Make AI image
              </button>
              <button type="button" onClick={() => fileInput.current?.click()} disabled={Boolean(busy)} className={`${BUTTON} border border-border`}>
                {busy === "upload" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Upload aria-hidden className="h-4 w-4" />} Upload image / MP4
              </button>
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,video/mp4" className="hidden" onChange={(event) => event.target.files?.[0] && uploadFile(event.target.files[0])} />
            </div>

            <div className="rounded-card border border-dashed border-border p-3">
              <p className="text-sm font-medium text-ink-900">Reel maker</p>
              <p className="text-xs text-text-primary/60">Uses the picture above with a slow zoom, these lines one by one, an optional AI voice-over, and a LYNVO end card. Keep this tab open while it records.</p>
              <label className="mt-2 block text-xs text-text-primary/70">
                On-screen lines (one per line, short)
                <textarea value={reelLines} onChange={(event) => setReelLines(event.target.value)} rows={4} maxLength={600} className={`${FIELD} mt-1`} placeholder={"Your website is your first impression\nSlow? Customers leave in 3 seconds\nNot on mobile? Half your visitors gone\nLet's fix it: message us"} />
              </label>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" onClick={makeVoice} disabled={Boolean(busy) || !reelLines.trim()} className={`${BUTTON} border border-border`}>
                  {busy === "voice" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Mic aria-hidden className="h-4 w-4" />} AI voice-over
                </button>
                {voiceUrl && (
                  <>
                    <audio controls src={voiceUrl} className="h-8" />
                    <button type="button" onClick={() => setVoiceover("")} className="text-xs text-text-primary/60 underline">
                      remove
                    </button>
                  </>
                )}
                <button type="button" onClick={makeVideo} disabled={Boolean(busy) || !backgroundImage || !reelLines.trim() || !reelSupport} className={`${BUTTON} bg-ink-900 text-text-inverse`}>
                  {busy === "reel" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Clapperboard aria-hidden className="h-4 w-4" />}
                  {busy === "reel" ? `Recording ${Math.round(reelProgress * 100)}%` : "Make reel"}
                </button>
              </div>
              {!reelSupport && <p className="mt-2 text-xs text-warning">This browser can&apos;t record video. Use a recent Chrome or Edge on a computer.</p>}
              {reelSupport && !reelSupport.startsWith("video/mp4") && <p className="mt-2 text-xs text-warning">This browser records WebM, which Instagram doesn&apos;t accept. Use a recent Chrome or Edge for MP4.</p>}
            </div>
          </div>

          <div>
            {media ? (
              <div className="space-y-2">
                {media.kind === "video" ? (
                  <video src={media.url} controls playsInline className="aspect-[9/16] w-full rounded-card bg-ink-900 object-contain" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={media.url} alt="Post preview" className="w-full rounded-card" />
                )}
                <div className="flex items-center justify-between text-xs">
                  <a href={media.url} download className="inline-flex items-center gap-1 text-brand-700 underline">
                    <Download aria-hidden className="h-3 w-3" /> Download
                  </a>
                  <label className="inline-flex items-center gap-1">
                    <input type="checkbox" checked={media.ai} onChange={(event) => setMedia({ ...media, ai: event.target.checked })} /> Made with AI
                  </label>
                  <button type="button" onClick={() => setMedia(null)} className="text-text-primary/60 underline">
                    remove
                  </button>
                </div>
                {media.kind === "video" && backgroundImage && (
                  <button type="button" onClick={() => setMedia({ url: backgroundImage, kind: "image", ai: backgroundAi })} className="text-xs text-brand-700 underline">
                    Use the picture instead of the reel
                  </button>
                )}
              </div>
            ) : (
              <div className="flex aspect-[9/16] w-full items-center justify-center rounded-card border border-dashed border-border text-center text-xs text-text-primary/50">No picture yet. Text-only posts work on Facebook and Telegram.</div>
            )}
          </div>
        </div>
      </section>

      {/* 4. Publish */}
      <section className="rounded-card border border-border bg-surface p-4">
        <h2 className="font-medium text-ink-900">4. Publish</h2>
        <div className="mt-3 flex flex-wrap gap-4 text-sm">
          {channels.map((channel) => (
            <label key={channel.key} className={`inline-flex items-center gap-2 ${channel.connected ? "" : "opacity-50"}`} title={channel.connected ? "" : "Not connected yet: see Overview → Connections"}>
              <input
                type="checkbox"
                disabled={!channel.connected}
                checked={picked.includes(channel.key)}
                onChange={(event) => setPicked((current) => (event.target.checked ? [...current, channel.key] : current.filter((key) => key !== channel.key)))}
              />
              {channel.label} {!channel.connected && "(not connected)"}
            </label>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3 text-sm">
          <label className="text-xs text-text-primary/70">
            When
            <select value={when} onChange={(event) => setWhen(event.target.value as typeof when)} className={`${FIELD} mt-1`}>
              <option value="schedule">Schedule</option>
              <option value="now">Publish now</option>
              <option value="draft">Save as draft</option>
            </select>
          </label>
          {when === "schedule" && (
            <label className="text-xs text-text-primary/70">
              Date &amp; time (India)
              <input type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} className={`${FIELD} mt-1`} />
            </label>
          )}
          <button type="button" onClick={submit} disabled={pending || Boolean(busy)} className={`${BUTTON} bg-success px-4 text-text-inverse`}>
            {pending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Send aria-hidden className="h-4 w-4" />}
            {when === "now" ? "Publish now" : when === "schedule" ? "Schedule" : "Save draft"}
          </button>
        </div>
        <p className="mt-3 text-xs text-text-primary/60">Best times for Indian audiences are usually 12–2 pm and 7–10 pm. Check Meta Business Suite → Insights for when your followers are online.</p>

        <div className="mt-4 border-t border-border pt-3">
          <p className="text-sm font-medium text-ink-900">Share by hand (no free posting API)</p>
          <p className="text-xs text-text-primary/60">Opens the app with the text filled in. Attach the downloaded picture or reel there. YouTube Shorts: download the MP4 and upload in YouTube Studio.</p>
          <div className="mt-2 flex flex-wrap gap-2 text-sm">
            <a target="_blank" rel="noopener noreferrer" className={`${BUTTON} border border-border`} href={`https://www.linkedin.com/feed/?shareActive=true&text=${shareText(`${linkedin || caption}\n\n${absoluteLink}`.slice(0, 2900))}`}>
              LinkedIn
            </a>
            <a target="_blank" rel="noopener noreferrer" className={`${BUTTON} border border-border`} href={`https://x.com/intent/post?text=${shareText((xPost || caption).slice(0, 250))}&url=${shareText(absoluteLink)}`}>
              X / Twitter
            </a>
            <a target="_blank" rel="noopener noreferrer" className={`${BUTTON} border border-border`} href={`https://wa.me/?text=${shareText(`${caption}\n\n${absoluteLink}`.slice(0, 2000))}`}>
              WhatsApp status / groups
            </a>
            <button type="button" className={`${BUTTON} border border-border`} onClick={() => navigator.clipboard.writeText(caption).then(() => say(true, "Caption copied."))}>
              Copy caption
            </button>
          </div>
        </div>
      </section>

      {notice && (
        <p role="status" className={`sticky bottom-2 rounded-card px-3 py-2 text-sm shadow ${notice.ok ? "bg-success text-text-inverse" : "bg-error text-text-inverse"}`}>
          {notice.message}
        </p>
      )}
    </div>
  );
}
