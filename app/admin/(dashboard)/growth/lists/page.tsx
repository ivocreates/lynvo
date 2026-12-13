import Link from "next/link";
import { hasRole, requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { getDb } from "@/lib/db/cloudflare";
import { GrowthHeader } from "@/components/growth/growth-nav";
import CallListImport from "@/components/growth/call-list-import";

export const metadata = { title: "Call lists" };

type ListRow = { id: string; name: string; source_file: string | null; assigned_to: string | null; created_by: string | null; archived: boolean; created_at: string; updated_at: string };

export default async function CallListsPage({ searchParams }: { searchParams: { archived?: string } }) {
  const profile = await requirePermission("call_lists");
  const manager = hasRole(profile, "junior_partner");
  const showArchived = searchParams.archived === "1";
  const db = createAdminClient();

  let query = db.from("call_lists").select("*").eq("archived", showArchived).order("updated_at", { ascending: false }).limit(200);
  if (!manager) query = query.or(`assigned_to.eq.${profile.id},created_by.eq.${profile.id}`);
  const [{ data: lists }, { data: people }] = await Promise.all([
    query,
    db.from("profiles").select("id, display_name, email, role").eq("is_active", true).neq("role", "client").order("display_name", { ascending: true }),
  ]);
  const listRows = (lists ?? []) as ListRow[];
  const team = ((people ?? []) as { id: string; display_name: string | null; email: string }[]).map((person) => ({ id: person.id, name: person.display_name || person.email }));
  const nameOf = new Map(team.map((person) => [person.id, person.name]));

  // Progress per list in one query.
  const progress = new Map<string, { total: number; done: number; interested: number; followUps: number }>();
  if (listRows.length) {
    const ids = listRows.map((list) => list.id);
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    const { results } = await getDb()
      .prepare(
        `select list_id, count(*) as total,
           sum(case when status not in ('new', 'no_answer') then 1 else 0 end) as done,
           sum(case when status in ('interested', 'converted') then 1 else 0 end) as interested,
           sum(case when status = 'follow_up' and (follow_up_on is null or follow_up_on <= ?) then 1 else 0 end) as follow_ups
         from call_list_rows where list_id in (${ids.map(() => "?").join(",")}) group by list_id`,
      )
      .bind(today, ...ids)
      .all<{ list_id: string; total: number; done: number; interested: number; follow_ups: number }>();
    for (const row of results) progress.set(row.list_id, { total: row.total, done: row.done, interested: row.interested, followUps: row.follow_ups });
  }

  return (
    <div className="mx-auto max-w-5xl">
      <GrowthHeader
        active="lists"
        title="Call lists"
        description="Upload an Excel sheet of numbers and give it to someone. They work down the list, mark each row (no answer, interested, call back…), add notes, and turn good ones into CRM leads."
      />

      <section aria-label="Import" className="mb-8">
        <CallListImport team={team} me={profile.id} />
      </section>

      <div className="mb-3 flex items-center gap-3">
        <h2 className="font-display text-xl font-semibold text-ink-900">{showArchived ? "Archived lists" : manager ? "All lists" : "My lists"}</h2>
        <Link href={showArchived ? "/admin/growth/lists" : "/admin/growth/lists?archived=1"} className="ml-auto text-sm text-brand-700 hover:underline">
          {showArchived ? "Back to active lists" : "Archived"}
        </Link>
      </div>

      {listRows.length === 0 ? (
        <p className="rounded-card border border-dashed border-border bg-surface p-6 text-sm text-text-primary/70">
          {showArchived ? "Nothing archived." : manager ? "No lists yet. Import one above." : "No lists given to you yet. Lists you import, or that a manager gives you, show up here."}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {listRows.map((list) => {
            const stats = progress.get(list.id) ?? { total: 0, done: 0, interested: 0, followUps: 0 };
            const percent = stats.total ? Math.round((stats.done / stats.total) * 100) : 0;
            return (
              <li key={list.id}>
                <Link href={`/admin/growth/lists/${list.id}`} className="block rounded-card border border-border bg-surface p-4 hover:border-ink-900">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-medium text-ink-900">{list.name}</h3>
                    <span className="shrink-0 text-xs text-text-primary/60">{stats.total.toLocaleString("en-IN")} rows</span>
                  </div>
                  <p className="mt-1 text-xs text-text-primary/60">
                    {list.assigned_to ? `With ${nameOf.get(list.assigned_to) ?? "someone"}` : "Not assigned"} · updated{" "}
                    {new Date(list.updated_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                  </p>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-canvas-warm" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Called">
                    <div className="h-full bg-brand-700" style={{ width: `${percent}%` }} />
                  </div>
                  <p className="mt-2 flex flex-wrap gap-x-3 text-xs text-text-primary/70">
                    <span>{percent}% worked</span>
                    <span className="text-success">{stats.interested} interested</span>
                    {stats.followUps > 0 && <span className="text-warning">{stats.followUps} to call back today</span>}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
