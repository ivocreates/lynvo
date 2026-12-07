import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { aiConfigured } from "@/lib/ai";
import PageHeader from "@/components/admin/page-header";
import Flash from "@/components/admin/flash";
import SubmitButton from "@/components/admin/submit-button";
import SearchInput from "@/components/admin/search-input";
import { IGNORE_REASONS, classify, loadWorkSources, type WorkSource } from "@/lib/work-sources";
import { addToWork, ignoreSource, restoreSource, setProjectFlags } from "./actions";

export const metadata = { title: "Our work" };

type Tab = "portfolio" | "add" | "ignored";

type Project = {
  id: string;
  title: string;
  slug: string;
  status: string;
  category: string | null;
  client_name: string | null;
  image_url: string | null;
  site: string | null;
  featured: boolean;
  source_ref: string | null;
  created_at: string;
};

const SITE_LABEL: Record<string, string> = { studio: "lynvo.studio", tech: "lynvo.tech", both: "Both sites" };
const FIELD = "w-full rounded-card border border-border bg-canvas-warm px-2 py-1.5 text-sm focus:border-brand-700 focus:outline-none";

function tabClass(active: boolean) {
  return `inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm transition-colors ${
    active ? "border-ink-900 bg-ink-900 text-text-inverse" : "border-border bg-surface hover:border-ink-900/40"
  }`;
}

function SourceCard({ source, ai }: { source: WorkSource; ai: boolean }) {
  const rule = classify([source.title, ...source.items]);
  const reasonLabel = source.ignored ? IGNORE_REASONS.find((reason) => reason.value === source.ignored!.reason)?.label : null;
  return (
    <li className="flex flex-col rounded-card border border-border bg-surface p-5">
      <p className="section-stamp">
        {source.sourceLabel} · {source.status}
        {source.date && ` · ${source.date}`}
      </p>
      <p className="mt-2 font-display text-lg font-semibold text-ink-900">{source.clientName}</p>
      <p className="text-sm text-text-primary/70">
        Would be filed as <strong>{rule.category}</strong> on {rule.site === "tech" ? "lynvo.tech" : "lynvo.studio"}
        {source.industry && ` · ${source.industry}`}
      </p>
      {source.partHint && (
        <p className="mt-2 rounded-card border border-warning/40 bg-warning/10 px-3 py-1.5 text-xs text-warning">
          {source.partHint}. Check before adding, or choose &ldquo;Don&apos;t add&rdquo;.
        </p>
      )}
      {source.items.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {source.items.slice(0, 6).map((item) => (
            <li key={item} className="max-w-full truncate rounded-full border border-border bg-canvas-warm px-2.5 py-0.5 text-xs text-ink-900">
              {item}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-auto pt-4">
        {source.ignored ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-text-primary/65">
              Not added: {reasonLabel}
              {source.ignored.note && ` · ${source.ignored.note}`}
            </p>
            <form action={restoreSource}>
              <input type="hidden" name="ref" value={source.ref} />
              <SubmitButton variant="ghost" pendingLabel="Restoring…">Restore</SubmitButton>
            </form>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {ai && (
                <form action={addToWork}>
                  <input type="hidden" name="ref" value={source.ref} />
                  <input type="hidden" name="use_ai" value="1" />
                  <SubmitButton pendingLabel="Writing…">Add with AI</SubmitButton>
                </form>
              )}
              <form action={addToWork}>
                <input type="hidden" name="ref" value={source.ref} />
                <button type="submit" className="rounded-card border border-border px-4 py-2 text-sm hover:bg-canvas-warm">
                  {ai ? "Plain draft" : "Add to our work"}
                </button>
              </form>
            </div>
            <details className="group rounded-card border border-border/70 bg-canvas-warm/50 px-3 py-2">
              <summary className="cursor-pointer text-sm text-text-primary/75 marker:text-text-primary/40">Don&apos;t add this</summary>
              <form action={ignoreSource} className="mt-2 space-y-2">
                <input type="hidden" name="ref" value={source.ref} />
                <select name="reason" defaultValue={source.partHint?.includes("part") ? "part_payment" : "irrelevant"} aria-label="Reason" className={FIELD}>
                  {IGNORE_REASONS.map((reason) => (
                    <option key={reason.value} value={reason.value}>
                      {reason.label}
                    </option>
                  ))}
                </select>
                <input name="note" placeholder="Note (optional), e.g. balance of the Sunrise website" aria-label="Note" className={FIELD} />
                <button type="submit" className="rounded-card border border-border bg-surface px-3 py-1.5 text-sm hover:border-ink-900/40">
                  Hide from this list
                </button>
              </form>
            </details>
          </div>
        )}
      </div>
    </li>
  );
}

export default async function WorkPage({
  searchParams,
}: {
  searchParams: { tab?: string; q?: string; error?: string; saved?: string; deleted?: string; ignored?: string; restored?: string };
}) {
  await requirePermission("website");
  const tab: Tab = searchParams.tab === "add" || searchParams.tab === "ignored" ? searchParams.tab : "portfolio";

  const db = createAdminClient();
  const [sources, { data: projectRows }] = await Promise.all([
    loadWorkSources(),
    db
      .from("projects")
      .select("id, title, slug, status, category, client_name, image_url, site, featured, source_ref, created_at")
      .order("created_at", { ascending: false })
      .limit(300),
  ]);

  const toAdd = sources.filter((source) => !source.projectId && !source.ignored);
  const ignored = sources.filter((source) => source.ignored && !source.projectId);
  const term = (searchParams.q ?? "").trim().toLowerCase();
  const projects = ((projectRows ?? []) as Project[]).filter(
    (project) => !term || [project.title, project.client_name, project.category, project.slug].some((value) => value?.toLowerCase().includes(term))
  );
  const published = projects.filter((project) => project.status === "published").length;
  const ai = aiConfigured();

  const success =
    searchParams.saved ? "Saved." : searchParams.deleted === "1" ? "Deleted." : searchParams.ignored ? "Hidden from the list. Find it under Not added." : searchParams.restored ? "Restored to the to-add list." : null;
  const error = searchParams.error || searchParams.deleted === "0" ? "That didn't work. Refresh and try again." : null;

  return (
    <div>
      <PageHeader
        stamp="WORK"
        title="Our work"
        description="The portfolio on lynvo.studio and lynvo.tech, and every job from quotes, invoices, engagements and won deals that could join it."
        action={{ href: "/admin/projects/new", label: "New project" }}
      />
      <Flash success={success} error={error} />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Link href="/admin/work" className={tabClass(tab === "portfolio")}>
          Portfolio <span className="opacity-70">{projectRows?.length ?? 0}</span>
        </Link>
        <Link href="/admin/work?tab=add" className={tabClass(tab === "add")}>
          Jobs to add <span className="opacity-70">{toAdd.length}</span>
        </Link>
        <Link href="/admin/work?tab=ignored" className={tabClass(tab === "ignored")}>
          Not added <span className="opacity-70">{ignored.length}</span>
        </Link>
        <Link href="/admin/work-categories" className="ml-auto text-sm text-brand-700 underline">
          Categories
        </Link>
      </div>

      {tab === "portfolio" && (
        <>
          <p className="mb-4 text-sm text-text-primary/70">
            {published} published · {(projectRows?.length ?? 0) - published} draft. Publish only once the client is happy for the work to be shown; until then the
            website says the work exists but isn&apos;t public yet.
          </p>
          <SearchInput placeholder="Search projects..." />
          {projects.length === 0 ? (
            <p className="rounded-card border border-dashed border-border p-10 text-center text-sm text-text-primary/70">
              {term ? "No projects match that search." : "No portfolio entries yet. Add one from Jobs to add."}
            </p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {projects.map((project) => (
                <li key={project.id} className="flex flex-col overflow-hidden rounded-card border border-border bg-surface">
                  <Link href={`/admin/projects/${project.id}`} className="block aspect-[16/9] bg-canvas-warm">
                    {project.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={project.image_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full items-center justify-center text-xs text-text-primary/50">No cover yet</span>
                    )}
                  </Link>
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`rounded-full px-2 py-0.5 font-medium ${
                          project.status === "published" ? "bg-success/10 text-success" : "bg-sand-400/25 text-clay-500"
                        }`}
                      >
                        {project.status === "published" ? "Published" : "Draft"}
                      </span>
                      {project.featured && <span className="rounded-full bg-brand-700/10 px-2 py-0.5 font-medium text-brand-700">Featured</span>}
                      <span className="text-text-primary/60">{SITE_LABEL[project.site ?? "studio"] ?? project.site}</span>
                    </div>
                    <Link href={`/admin/projects/${project.id}`} className="mt-2 font-display text-base font-semibold text-ink-900 hover:underline">
                      {project.title}
                    </Link>
                    <p className="text-sm text-text-primary/65">{[project.client_name, project.category].filter(Boolean).join(" · ") || "—"}</p>
                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                      <Link href={`/admin/projects/${project.id}`} className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
                        Edit
                      </Link>
                      <form action={setProjectFlags}>
                        <input type="hidden" name="id" value={project.id} />
                        <input type="hidden" name="status" value={project.status === "published" ? "draft" : "published"} />
                        <button type="submit" className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
                          {project.status === "published" ? "Unpublish" : "Publish"}
                        </button>
                      </form>
                      <form action={setProjectFlags}>
                        <input type="hidden" name="id" value={project.id} />
                        <input type="hidden" name="featured" value={project.featured ? "0" : "1"} />
                        <button type="submit" className="px-2 py-1.5 text-sm text-brand-700 underline">
                          {project.featured ? "Unfeature" : "Feature"}
                        </button>
                      </form>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === "add" && (
        <>
          <p className="mb-6 rounded-card border border-border bg-surface px-4 py-3 text-sm text-text-primary/80">
            <strong>Added jobs start as drafts</strong>, written only from what the quote, invoice or deal says.{" "}
            {ai
              ? "“Add with AI” also writes the card text, a short overview, tags and SEO from those facts, without inventing results. Check it, add screenshots, then publish."
              : "Add screenshots or a gallery, then publish."}{" "}
            Advance or balance invoices, renewals and confidential work can be hidden with &ldquo;Don&apos;t add this&rdquo;.
          </p>
          {toAdd.length === 0 ? (
            <p className="rounded-card border border-dashed border-border p-10 text-center text-sm text-text-primary/70">
              {sources.length === 0
                ? "No accepted quotes, invoices, engagements or won deals yet. Jobs appear here as soon as they exist."
                : "Nothing left to add. Every job is in the portfolio or hidden."}
            </p>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2">
              {toAdd.map((source) => (
                <SourceCard key={source.ref} source={source} ai={ai} />
              ))}
            </ul>
          )}
        </>
      )}

      {tab === "ignored" &&
        (ignored.length === 0 ? (
          <p className="rounded-card border border-dashed border-border p-10 text-center text-sm text-text-primary/70">Nothing hidden.</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {ignored.map((source) => (
              <SourceCard key={source.ref} source={source} ai={ai} />
            ))}
          </ul>
        ))}
    </div>
  );
}
