import { redirect } from "next/navigation";
import { can, getCurrentProfile, hasRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { getSecrets } from "@/lib/secrets";
import { CHANNELS } from "@/lib/growth/social";
import { blogUrl, getAutopilotConfig, weekOf } from "@/lib/growth/autopilot";
import { GrowthHeader } from "@/components/growth/growth-nav";
import Flash from "@/components/admin/flash";
import SubmitButton from "@/components/admin/submit-button";
import { BlogApproval, BlogSyndication, DraftNextButton, SocialApproval, type BlogCard, type SocialCard } from "@/components/growth/autopilot-cards";
import { draftNextNow, saveAutopilotSettings } from "./actions";

export const metadata = { title: "AI autopilot" };

function notesOf(value: unknown): SocialCard["notes"] {
  if (typeof value !== "string") return {};
  try {
    return JSON.parse(value) as SocialCard["notes"];
  } catch {
    return {};
  }
}

export default async function AutopilotPage({ searchParams }: { searchParams: { saved?: string } }) {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login?as=team");
  const [social, website] = await Promise.all([can(profile, "social"), can(profile, "website")]);
  if (!social && !website) redirect("/admin?denied=1");
  const isAdmin = hasRole(profile, "admin");

  const db = createAdminClient();
  const week = weekOf();
  const [config, { DEVTO_API_KEY: devtoKey }, { data: postRows }, { data: blogRows }, { data: publishedRows }] = await Promise.all([
    getAutopilotConfig(),
    getSecrets(["DEVTO_API_KEY"]),
    db.from("social_posts").select("id, title, caption, media_url, media_kind, format, channels, notes").eq("approval", "pending").order("created_at", { ascending: false }).limit(20),
    db.from("blog_posts").select("id, title, slug, excerpt, content, cover_image_url, site, status, approval, syndication").eq("approval", "pending").order("created_at", { ascending: false }).limit(10),
    db.from("blog_posts").select("id, title, slug, excerpt, content, cover_image_url, site, status, approval, syndication").eq("status", "published").order("published_at", { ascending: false }).limit(8),
  ]);
  const devtoReady = Boolean(devtoKey);
  const posts = ((postRows ?? []) as (Omit<SocialCard, "notes"> & { notes: unknown })[]).map((post) => ({ ...post, channels: post.channels ?? [], notes: notesOf(post.notes) }));
  const toBlogCard = (row: Omit<BlogCard, "url">): BlogCard => ({ ...row, url: blogUrl(row) });
  const blogs = ((blogRows ?? []) as Omit<BlogCard, "url">[]).map(toBlogCard);
  const published = ((publishedRows ?? []) as Omit<BlogCard, "url">[]).map(toBlogCard);
  const pending = posts.length + blogs.length;

  return (
    <div className="mx-auto max-w-5xl">
      <GrowthHeader
        active="autopilot"
        title="AI autopilot & approvals"
        description={`Every Monday the AI drafts ${config.blogs} blog article${config.blogs === 1 ? "" : "s"}, ${config.posts} post${config.posts === 1 ? "" : "s"} and ${config.reels} reel${config.reels === 1 ? "" : "s"} about our real services, and emails the partners. Nothing goes out until someone approves it here. The AI never invents clients, results or numbers; still read before approving.`}
      />
      <Flash success={searchParams.saved ? "Autopilot settings saved." : null} />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3 text-sm">
        <span>
          <span className="font-medium text-ink-900">Week {week.label.split("-W")[1]}</span>:{" "}
          {config.enabled ? (pending ? `${pending} draft${pending === 1 ? "" : "s"} waiting for approval.` : "Nothing waiting.") : "The autopilot is off."}
        </span>
        {isAdmin && <DraftNextButton action={draftNextNow} />}
      </div>

      {website && (
        <section className="mb-10">
          <h2 className="mb-3 font-display text-lg font-semibold text-ink-900">Blog articles to approve</h2>
          {blogs.length === 0 ? (
            <p className="rounded-card border border-dashed border-border p-6 text-center text-sm text-text-primary/60">No articles waiting.</p>
          ) : (
            <ul className="grid gap-4 lg:grid-cols-2">
              {blogs.map((post) => (
                <BlogApproval key={post.id} post={post} devtoReady={devtoReady} />
              ))}
            </ul>
          )}
        </section>
      )}

      {social && (
        <section className="mb-10">
          <h2 className="mb-3 font-display text-lg font-semibold text-ink-900">Posts and reels to approve</h2>
          {posts.length === 0 ? (
            <p className="rounded-card border border-dashed border-border p-6 text-center text-sm text-text-primary/60">No posts waiting.</p>
          ) : (
            <ul className="space-y-4">
              {posts.map((post) => (
                <SocialApproval key={post.id} post={post} />
              ))}
            </ul>
          )}
        </section>
      )}

      {website && published.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-1 font-display text-lg font-semibold text-ink-900">Published articles: other platforms</h2>
          <p className="mb-3 text-sm text-text-primary/70">
            dev.to is posted automatically when its key is in Connections. Medium no longer gives out publishing keys, so use its importer: open it, paste the article link, and it copies the article with a link back to us.
          </p>
          <ul className="space-y-3">
            {published.map((post) => (
              <BlogSyndication key={post.id} post={post} devtoReady={devtoReady} />
            ))}
          </ul>
        </section>
      )}

      {isAdmin && (
        <section className="rounded-card border border-border bg-surface p-5">
          <h2 className="font-display text-lg font-semibold text-ink-900">Autopilot settings</h2>
          <form action={saveAutopilotSettings} className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex items-center gap-2 sm:col-span-2 lg:col-span-4">
              <input type="checkbox" name="enabled" defaultChecked={config.enabled} className="h-4 w-4 accent-brand-700" />
              Draft content every week
            </label>
            <label className="text-xs text-text-primary/70">
              Blog articles a week
              <input type="number" name="blogs" min={0} max={2} defaultValue={config.blogs} className="mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm" />
            </label>
            <label className="text-xs text-text-primary/70">
              Image posts a week
              <input type="number" name="posts" min={0} max={7} defaultValue={config.posts} className="mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm" />
            </label>
            <label className="text-xs text-text-primary/70">
              Reels a week
              <input type="number" name="reels" min={0} max={3} defaultValue={config.reels} className="mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm" />
            </label>
            <label className="text-xs text-text-primary/70">
              Blog on
              <select name="site" defaultValue={config.site} className="mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm">
                <option value="studio">lynvo.studio</option>
                <option value="tech">lynvo.tech</option>
              </select>
            </label>
            <fieldset className="sm:col-span-2">
              <legend className="text-xs text-text-primary/70">Post to</legend>
              <div className="mt-1 flex flex-wrap gap-3">
                {CHANNELS.map((channel) => (
                  <label key={channel.key} className="flex items-center gap-1.5">
                    <input type="checkbox" name="channels" value={channel.key} defaultChecked={config.channels.includes(channel.key)} className="accent-brand-700" />
                    {channel.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex items-center gap-2 sm:col-span-2">
              <input type="checkbox" name="digest" defaultChecked={config.digest} className="h-4 w-4 accent-brand-700" />
              Email partners a Monday digest (leads, money owed, renewals, overdue tasks)
            </label>
            <div className="sm:col-span-2 lg:col-span-4">
              <SubmitButton>Save settings</SubmitButton>
            </div>
          </form>
          <p className="mt-3 text-xs text-text-primary/50">The free AI allowance covers this comfortably: a week&apos;s drafts use roughly a third of one day&apos;s allowance.</p>
        </section>
      )}
    </div>
  );
}
