import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import PageHeader from "@/components/admin/page-header";
import Flash from "@/components/admin/flash";
import SubmitButton from "@/components/admin/submit-button";
import { classify, loadWorkSources } from "@/lib/work-sources";
import { addToWork } from "./actions";

export const metadata = { title: "Projects we've done" };

export default async function WorkSourcesPage({ searchParams }: { searchParams: { error?: string; show?: string } }) {
  await requirePermission("website");
  const sources = await loadWorkSources();
  const pending = sources.filter((source) => !source.projectId);
  const shown = searchParams.show === "all" ? sources : pending;

  return (
    <div>
      <PageHeader
        stamp="WORK"
        title="Projects we've done"
        description="Every job found in quotes, invoices, client engagements and won deals. Add one to the portfolio and its details are filled in for you."
      />
      <Flash success={null} error={searchParams.error ? "That item could not be added. Refresh and try again." : null} />

      <p className="mb-6 rounded-card border border-border bg-surface px-4 py-3 text-sm text-text-primary/80">
        <strong>Added projects start as drafts</strong>, filled in only from what the quote, invoice or deal says (client, scope, industry,
        website). Add screenshots or a gallery, and publish only once the client is happy for the work to be shown. Until then the website says
        the work exists but isn&apos;t public yet.
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <Link href="/admin/work-sources" className={`rounded-full border px-3 py-1 ${searchParams.show !== "all" ? "border-ink-900 bg-ink-900 text-text-inverse" : "border-border"}`}>
          Not in portfolio yet · {pending.length}
        </Link>
        <Link href="/admin/work-sources?show=all" className={`rounded-full border px-3 py-1 ${searchParams.show === "all" ? "border-ink-900 bg-ink-900 text-text-inverse" : "border-border"}`}>
          Everything · {sources.length}
        </Link>
        <Link href="/admin/projects" className="ml-auto text-brand-700 underline">
          Open Work / portfolio
        </Link>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-card border border-dashed border-border p-10 text-center text-sm text-text-primary/70">
          {sources.length === 0
            ? "No accepted quotes, invoices, engagements or won deals yet. Jobs appear here as soon as they exist."
            : "Every job is already in the portfolio."}
        </p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {shown.map((source) => {
            const rule = classify([source.title, ...source.items]);
            return (
              <li key={source.ref} className="flex flex-col rounded-card border border-border bg-surface p-5">
                <p className="section-stamp">
                  {source.sourceLabel} · {source.status}
                  {source.date && ` · ${source.date}`}
                </p>
                <p className="mt-2 font-display text-lg font-semibold text-ink-900">{source.clientName}</p>
                <p className="text-sm text-text-primary/70">
                  Will be filed as <strong>{rule.category}</strong> on {rule.site === "tech" ? "lynvo.tech" : "lynvo.studio"}
                  {source.industry && ` · ${source.industry}`}
                </p>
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
                  {source.projectId ? (
                    <Link href={`/admin/projects/${source.projectId}`} className="text-sm text-brand-700 underline">
                      In portfolio, open it
                    </Link>
                  ) : (
                    <form action={addToWork}>
                      <input type="hidden" name="ref" value={source.ref} />
                      <SubmitButton pendingLabel="Adding…">Add to our work</SubmitButton>
                    </form>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
