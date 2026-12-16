import { getProjects } from "@/lib/queries";
import { techHref } from "@/lib/tech-site";
import WorkPending from "@/components/work/work-pending";

export const metadata = { title: "Work", description: "Software and security projects delivered by LYNVO Tech.", alternates: { canonical: "/work" } };

export default async function TechWorkPage() {
  const projects = await getProjects("tech");

  return (
    <div>
      <section className="bg-ink-900 text-text-inverse">
        <div className="container-page py-20">
          <p className="font-mono text-xs uppercase tracking-[0.22em] text-sage-500">WORK</p>
          <h1 className="mt-4 max-w-3xl font-display text-4xl font-semibold sm:text-5xl">Systems we have shipped</h1>
        </div>
      </section>
      <section className="container-page py-16">
        {projects.length === 0 ? (
          <WorkPending contactHref={techHref("/contact")} />
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {projects.map((project) => {
              const content = (project.content ?? {}) as { challenge?: string; outcome?: string; stack?: string[] };
              return (
                <article key={project.id} className="archive-card p-6">
                  <p className="section-stamp">{[project.category, project.industry].filter(Boolean).join(" · ")}</p>
                  <h2 className="mt-2 font-display text-xl font-semibold text-ink-900">{project.title}</h2>
                  {project.excerpt && <p className="mt-2 text-sm text-text-primary/75">{project.excerpt}</p>}
                  {content.outcome && <p className="mt-4 text-sm font-medium text-success">{content.outcome}</p>}
                  {content.stack && (
                    <p className="mt-3 font-mono text-xs text-text-primary/60">{content.stack.join(" · ")}</p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
