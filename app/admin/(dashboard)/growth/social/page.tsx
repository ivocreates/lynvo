import { redirect } from "next/navigation";
import { can, getCurrentProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { getGrowthConfig, isConnected } from "@/lib/growth/config";
import { CHANNELS, type ChannelResult } from "@/lib/growth/social";
import { GrowthHeader } from "@/components/growth/growth-nav";
import SocialStudio from "@/components/growth/social-studio";
import PostActions from "@/components/growth/post-actions";

export const metadata = { title: "Social studio" };

type Post = {
  id: string;
  title: string | null;
  caption: string;
  media_url: string | null;
  media_kind: string;
  channels: string[];
  status: string;
  scheduled_at: string | null;
  published_at: string | null;
  results: Record<string, ChannelResult>;
  created_at: string;
};

const TONES: Record<string, string> = {
  draft: "bg-canvas-warm text-text-primary/70",
  scheduled: "bg-brand-700/10 text-brand-700",
  publishing: "bg-warning/10 text-warning",
  published: "bg-success/10 text-success",
  partial: "bg-warning/10 text-warning",
  failed: "bg-error/10 text-error",
};

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

export default async function SocialPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login?as=team");
  if (!((await can(profile, "website")) || (await can(profile, "crm")))) redirect("/admin?denied=1");

  const config = await getGrowthConfig();
  const { data } = await createAdminClient().from("social_posts").select("*").order("created_at", { ascending: false }).limit(60);
  const posts = (data ?? []) as Post[];
  const upcoming = posts.filter((post) => post.status === "scheduled").sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)));
  const others = posts.filter((post) => post.status !== "scheduled");
  const channels = CHANNELS.map((channel) => ({ ...channel, connected: isConnected(channel.key) }));

  return (
    <div className="mx-auto max-w-5xl">
      <GrowthHeader
        active="social"
        title="Social studio"
        description="AI writes the caption, makes the picture and a short reel with voice-over, then publishes to Facebook, Instagram and Telegram, now or on a schedule. LinkedIn and X open with the text ready. AI-made pictures are labelled on Instagram. Never post client work without their permission."
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <SocialStudio channels={channels} defaultHashtags={config.social.hashtags} />

        <aside className="space-y-6">
          <section>
            <h2 className="text-sm font-semibold text-ink-900">Scheduled ({upcoming.length})</h2>
            <ul className="mt-2 space-y-2">
              {upcoming.length === 0 && <li className="text-xs text-text-primary/60">Nothing scheduled. Aim for 3–4 posts a week.</li>}
              {upcoming.map((post) => (
                <PostCard key={post.id} post={post} />
              ))}
            </ul>
          </section>
          <section>
            <h2 className="text-sm font-semibold text-ink-900">Recent</h2>
            <ul className="mt-2 space-y-2">
              {others.length === 0 && <li className="text-xs text-text-primary/60">No posts yet.</li>}
              {others.map((post) => (
                <PostCard key={post.id} post={post} />
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

function PostCard({ post }: { post: Post }) {
  return (
    <li className="rounded-card border border-border bg-surface p-3 text-sm">
      <div className="flex items-start gap-2">
        {post.media_url && post.media_kind === "image" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.media_url} alt="" className="h-12 w-12 shrink-0 rounded object-cover" />
        )}
        {post.media_kind === "video" && <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-ink-900 text-[10px] text-text-inverse">REEL</span>}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink-900">{post.title || post.caption.slice(0, 50) || "Untitled"}</p>
          <p className="text-[11px] text-text-primary/60">
            <span className={`mr-1 rounded px-1 ${TONES[post.status] ?? ""}`}>{post.status}</span>
            {post.status === "scheduled" ? time(post.scheduled_at) : time(post.published_at ?? post.created_at)}
          </p>
          <p className="text-[11px] text-text-primary/50">{post.channels.join(", ") || "no channels"}</p>
        </div>
      </div>
      {Object.entries(post.results ?? {}).length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[11px]">
          {Object.entries(post.results).map(([channel, result]) => (
            <li key={channel} className={result.ok ? "text-success" : result.pendingContainer ? "text-warning" : "text-error"}>
              {channel}:{" "}
              {result.ok ? (
                result.url ? (
                  <a href={result.url} target="_blank" rel="noopener noreferrer" className="underline">
                    view post
                  </a>
                ) : (
                  "posted"
                )
              ) : (
                result.error
              )}
            </li>
          ))}
        </ul>
      )}
      <PostActions id={post.id} status={post.status} />
    </li>
  );
}
