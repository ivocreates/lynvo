import Link from "next/link";
import SectionStamp from "@/components/ui/section-stamp";
import { WorkCard } from "@/components/work/work-media";
import WorkPending from "@/components/work/work-pending";
import { getProjects, getWorkCategories } from "@/lib/queries";

export const metadata = { title: "Work", description: "Websites, landing pages, brand identities and design work by LYNVO.", alternates: { canonical: "/archive" } };

export default async function ArchivePage({ searchParams }: { searchParams: { category?: string } }) {
  const [projects, categories] = await Promise.all([getProjects(), getWorkCategories()]);
  // Only show filters that have work in them.
  const used = categories.filter((category) => projects.some((project) => (project.category ?? "").toLowerCase() === category.label.toLowerCase()));
  const active = used.find((category) => category.slug === searchParams.category) ?? null;
  const shown = active ? projects.filter((project) => (project.category ?? "").toLowerCase() === active.label.toLowerCase()) : projects;

  return (
    <div className="container-page py-20">
      <SectionStamp label="WORK" />
      <div className="grid gap-8 lg:grid-cols-[1fr_0.75fr] lg:items-end">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink-900 sm:text-4xl">{active ? active.label : "Case studies"}</h1>
          <p className="mt-4 max-w-2xl text-text-primary/80">
            {active?.description ?? (projects.length > 0 ? "Websites you can visit, identities and designs you can browse — work we've shipped for real businesses." : "Websites, brand identities, software and security work for real businesses.")}
          </p>
        </div>
      </div>

      {used.length > 1 && (
        <nav aria-label="Categories" className="-mx-4 mt-8 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
          <Link href="/archive" className={`shrink-0 rounded-full border px-4 py-1.5 text-sm ${!active ? "border-ink-900 bg-ink-900 text-text-inverse" : "border-border hover:border-ink-900"}`}>
            All work
          </Link>
          {used.map((category) => (
            <Link
              key={category.id}
              href={`/archive?category=${category.slug}`}
              className={`shrink-0 rounded-full border px-4 py-1.5 text-sm ${active?.id === category.id ? "border-ink-900 bg-ink-900 text-text-inverse" : "border-border hover:border-ink-900"}`}
            >
              {category.label}
            </Link>
          ))}
        </nav>
      )}

      {shown.length > 0 ? (
        <div className="mt-10 grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((project) => (
            <WorkCard key={project.id} project={project} href={`/archive/${project.slug}`} />
          ))}
        </div>
      ) : (
        <div className="mt-10">
          <WorkPending />
        </div>
      )}
    </div>
  );
}
