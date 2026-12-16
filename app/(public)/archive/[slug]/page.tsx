import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import SectionStamp from "@/components/ui/section-stamp";
import { createClient } from "@/lib/db/server";
import { BrowserFrame, KIND_LABELS, VideoPlayer } from "@/components/work/work-media";

async function load(slug: string) {
  const { data } = await createClient().from("projects").select("*").eq("slug", slug).eq("status", "published").maybeSingle();
  return data as Record<string, any> | null;
}

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const project = await load(params.slug);
  if (!project) return {};
  return {
    title: project.seo_title || project.title,
    description: project.seo_description || project.excerpt || undefined,
    alternates: { canonical: `/archive/${project.slug}` },
    openGraph: project.image_url ? { images: [project.image_url] } : undefined,
  };
}

export default async function CaseStudyPage({ params }: { params: { slug: string } }) {
  const project = await load(params.slug);
  if (!project) notFound();

  const content = project.content as Record<string, unknown> | null;
  const kind = String(project.kind ?? "website");
  const gallery = (Array.isArray(project.gallery) ? project.gallery : []) as string[];
  const isWeb = ["website", "landing_page", "app"].includes(kind);

  return (
    <div className="container-page py-20">
      <Link href="/archive" className="text-sm text-brand-700 underline-offset-4 hover:underline">
        ← All work
      </Link>
      <div className="mt-6">
        <SectionStamp label={(project.category ?? KIND_LABELS[kind] ?? "CASE STUDY").toUpperCase()} />
      </div>
      <h1 className="font-display text-3xl font-semibold text-ink-900 sm:text-4xl">{project.title}</h1>
      <p className="mt-2 text-sm text-text-primary/60">{[project.client_name, project.industry].filter(Boolean).join(" · ")}</p>
      {project.excerpt && <p className="mt-4 max-w-2xl text-lg text-text-primary/80">{project.excerpt}</p>}
      {project.live_url && (
        <a
          href={project.live_url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-flex items-center gap-2 rounded-card bg-ink-900 px-5 py-2.5 text-sm font-medium text-text-inverse hover:bg-brand-700"
        >
          {isWeb ? "Visit the live site" : "View the project"} <ExternalLink aria-hidden className="h-4 w-4" />
        </a>
      )}

      <div className="mt-10 max-w-5xl space-y-8">
        {isWeb ? (
          <BrowserFrame url={project.live_url} image={project.image_url} title={project.title} />
        ) : (
          project.image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={project.image_url} alt={project.title} className="w-full rounded-card object-cover" />
          )
        )}
        <VideoPlayer url={project.video_url} title={project.title} />
        {gallery.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {gallery.map((src, index) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={src + index} src={src} alt={`${project.title} — ${index + 1}`} loading="lazy" className={`w-full rounded-card border border-border object-cover ${index === 0 && gallery.length % 2 === 1 ? "sm:col-span-2" : ""}`} />
            ))}
          </div>
        )}
      </div>

      {content && Object.keys(content).length > 0 && (
        <div className="mt-12 max-w-2xl text-text-primary/90">
          {Object.entries(content).map(([heading, value]) => (
            <section key={heading} className="mb-8">
              <h2 className="font-display text-xl font-semibold capitalize text-ink-900">{heading.replaceAll("_", " ")}</h2>
              <p className="mt-2 whitespace-pre-line">{Array.isArray(value) ? value.join("\n") : String(value)}</p>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
