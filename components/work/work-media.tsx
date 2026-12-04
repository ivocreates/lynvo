import Link from "next/link";
import { ExternalLink, Play } from "lucide-react";
import type { Project } from "@/lib/queries";

/** YouTube / Vimeo links become privacy-friendly embeds; .mp4 / .webm play natively; anything else is not embedded. */
export function videoEmbed(url: string | null | undefined): { type: "iframe" | "video"; src: string } | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return { type: "iframe", src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(parsed.pathname.slice(1))}` };
    if (host.endsWith("youtube.com")) {
      const id = parsed.searchParams.get("v") ?? parsed.pathname.match(/\/(embed|shorts)\/([\w-]+)/)?.[2];
      return id ? { type: "iframe", src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` } : null;
    }
    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const id = parsed.pathname.match(/(\d{6,})/)?.[1];
      return id ? { type: "iframe", src: `https://player.vimeo.com/video/${id}?dnt=1` } : null;
    }
    if (/\.(mp4|webm)$/i.test(parsed.pathname)) return { type: "video", src: url };
  } catch {
    return null;
  }
  return null;
}

export function VideoPlayer({ url, title }: { url: string | null | undefined; title: string }) {
  const embed = videoEmbed(url);
  if (!embed) return null;
  return (
    <div className="aspect-video w-full overflow-hidden rounded-card border border-border bg-ink-900">
      {embed.type === "iframe" ? (
        <iframe
          src={embed.src}
          title={`${title} — video`}
          loading="lazy"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          className="h-full w-full"
        />
      ) : (
        <video src={embed.src} controls preload="metadata" className="h-full w-full" />
      )}
    </div>
  );
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** A browser window around a website screenshot. */
export function BrowserFrame({ url, image, title }: { url: string | null | undefined; image: string | null; title: string }) {
  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface shadow-sm">
      <div className="flex items-center gap-2 border-b border-border bg-canvas-warm px-3 py-2">
        <span className="flex gap-1" aria-hidden>
          <span className="h-2.5 w-2.5 rounded-full bg-error/60" />
          <span className="h-2.5 w-2.5 rounded-full bg-warning/60" />
          <span className="h-2.5 w-2.5 rounded-full bg-success/60" />
        </span>
        <span className="min-w-0 flex-1 truncate rounded bg-surface px-2 py-0.5 font-mono text-[11px] text-text-primary/60">{url ? hostOf(url) : title}</span>
      </div>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt={`${title} website`} loading="lazy" className="aspect-[16/10] w-full object-cover object-top" />
      ) : (
        <div className="flex aspect-[16/10] items-center justify-center text-sm text-text-primary/50">{title}</div>
      )}
    </div>
  );
}

function Mosaic({ images, title }: { images: string[]; title: string }) {
  const shown = images.slice(0, 4);
  if (shown.length === 1)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={shown[0]} alt={title} loading="lazy" className="aspect-[4/3] w-full rounded-card object-cover" />;
  return (
    <div className="grid aspect-[4/3] grid-cols-2 grid-rows-2 gap-1 overflow-hidden rounded-card">
      {shown.map((src, index) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={src + index} src={src} alt="" loading="lazy" className={`h-full w-full object-cover ${shown.length === 3 && index === 0 ? "row-span-2" : ""}`} />
      ))}
    </div>
  );
}

export const KIND_LABELS: Record<string, string> = {
  website: "Website",
  landing_page: "Landing page",
  brand_identity: "Brand identity",
  graphic_design: "Graphic design",
  app: "App / software",
  product: "Product",
};

export function WorkCard({ project, href }: { project: Project; href: string }) {
  const kind = project.kind ?? "website";
  const gallery = (project.gallery ?? []).filter(Boolean);
  const images = project.image_url ? [project.image_url, ...gallery] : gallery;
  const isWeb = kind === "website" || kind === "landing_page" || kind === "app";

  return (
    <article className="group flex flex-col">
      <Link href={href} className="block transition-transform group-hover:-translate-y-0.5">
        {isWeb ? (
          <BrowserFrame url={project.live_url} image={project.image_url} title={project.title} />
        ) : images.length ? (
          <div className="relative">
            <Mosaic images={images} title={project.title} />
            {project.video_url && (
              <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-ink-900/80 px-2 py-1 text-xs text-text-inverse">
                <Play aria-hidden className="h-3 w-3" /> Video
              </span>
            )}
          </div>
        ) : (
          <div className="flex aspect-[4/3] items-center justify-center rounded-card border border-border bg-canvas-warm text-sm text-text-primary/60">{project.title}</div>
        )}
      </Link>
      <p className="section-stamp mt-4">
        {project.category ?? KIND_LABELS[kind] ?? "PROJECT"}
        {project.client_name ? ` · ${project.client_name}` : project.industry ? ` · ${project.industry}` : ""}
      </p>
      <h3 className="mt-1 font-display text-lg font-semibold text-ink-900">
        <Link href={href} className="underline-offset-4 hover:underline">
          {project.title}
        </Link>
      </h3>
      {project.excerpt && <p className="mt-1 line-clamp-3 text-sm text-text-primary/75">{project.excerpt}</p>}
      {project.live_url && (
        <a href={project.live_url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand-700 underline-offset-4 hover:underline">
          {isWeb ? "Visit live site" : "View project"} <ExternalLink aria-hidden className="h-3.5 w-3.5" />
        </a>
      )}
    </article>
  );
}
