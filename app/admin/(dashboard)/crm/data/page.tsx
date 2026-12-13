import { Download } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { findDuplicateGroups } from "@/lib/lead-dedupe";
import PageHeader from "@/components/admin/page-header";
import CrmNav from "@/components/admin/crm-nav";
import { DeleteMatching, DuplicateGroup, ScanButton } from "@/components/crm/data-tools";

export const metadata = { title: "Lead data & duplicates" };

const ACTION_LABELS: Record<string, string> = {
  bulk_update: "changed leads in bulk",
  bulk_delete: "deleted leads",
  delete_matching: "deleted leads by filter",
  merge: "merged duplicates",
  dedupe_scan: "rebuilt the duplicate index",
  export: "exported leads",
  import: "imported leads",
};

export default async function LeadDataPage() {
  await requireAdmin();
  const db = createAdminClient();
  const [groups, { count: total }, { count: keys }, { data: logRows }, { data: people }] = await Promise.all([
    findDuplicateGroups(60),
    db.from("crm_leads").select("id", { count: "exact", head: true }),
    db.from("lead_keys").select("key", { count: "exact", head: true }),
    db.from("audit_logs").select("actor_id, action, metadata, created_at").eq("entity", "crm_leads").order("created_at", { ascending: false }).limit(25),
    db.from("profiles").select("id, display_name, email").neq("role", "client"),
  ]);
  const name = new Map(((people ?? []) as { id: string; display_name: string | null; email: string }[]).map((person) => [person.id, person.display_name ?? person.email]));
  const log = (logRows ?? []) as { actor_id: string | null; action: string; metadata: Record<string, unknown> | null; created_at: string }[];

  return (
    <div>
      <PageHeader stamp="SALES & MARKETING" title="Lead data & duplicates" description="Admins only. Every business and contact is kept once; use this page to clean up, export or delete." />
      <CrmNav active="data" />

      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        <div className="rounded-card border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-[0.08em] text-text-primary/60">Leads</p>
          <p className="font-display text-2xl font-semibold text-ink-900">{total ?? 0}</p>
        </div>
        <div className="rounded-card border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-[0.08em] text-text-primary/60">Possible duplicates</p>
          <p className={`font-display text-2xl font-semibold ${groups.length ? "text-warning" : "text-ink-900"}`}>{groups.length}</p>
        </div>
        <div className="rounded-card border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-[0.08em] text-text-primary/60">Identity keys</p>
          <p className="font-display text-2xl font-semibold text-ink-900">{keys ?? 0}</p>
          <p className="text-[11px] text-text-primary/50">Phones, emails, websites and name+town pairs that block duplicates.</p>
        </div>
      </div>

      <section className="mb-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold text-ink-900">Possible duplicates</h2>
          <ScanButton />
        </div>
        <p className="mb-3 max-w-2xl text-sm text-text-primary/70">
          New leads are matched automatically, so duplicates only show up here from older data or after someone edits a phone or email to match another lead. A business with several projects stays one lead: add each project as a deal.
        </p>
        {groups.length === 0 ? (
          <p className="rounded-card border border-dashed border-border p-6 text-center text-sm text-text-primary/60">No duplicates found.</p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {groups.map((group) => (
              <DuplicateGroup key={group.lead[0].id} leads={group.lead} reasons={group.reasons} />
            ))}
          </ul>
        )}
      </section>

      <section className="mb-10 grid gap-6 lg:grid-cols-2">
        <div className="rounded-card border border-border bg-surface p-4">
          <h2 className="mb-2 font-display text-lg font-semibold text-ink-900">Export</h2>
          <p className="mb-3 text-sm text-text-primary/70">Download every lead as a CSV that opens in Excel. To export only some, filter the Leads page and use its export button.</p>
          <a href="/admin/crm/leads/export" className="inline-flex items-center gap-1.5 rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
            <Download aria-hidden className="h-4 w-4" /> Export all leads
          </a>
        </div>
        <div className="rounded-card border border-error/40 bg-surface p-4">
          <h2 className="mb-2 font-display text-lg font-semibold text-error">Delete in bulk</h2>
          <p className="mb-3 text-sm text-text-primary/70">Deletes leads with their calls, notes and follow-ups. Export first if you might want them back.</p>
          <DeleteMatching />
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-display text-lg font-semibold text-ink-900">Recent data changes</h2>
        {log.length === 0 ? (
          <p className="text-sm text-text-primary/60">Nothing yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-card border border-border bg-surface text-sm">
            {log.map((entry, index) => (
              <li key={index} className="flex flex-wrap justify-between gap-2 px-4 py-2">
                <span>
                  <span className="font-medium text-ink-900">{entry.actor_id ? name.get(entry.actor_id) ?? "Someone" : "System"}</span> {ACTION_LABELS[entry.action] ?? entry.action}
                  {typeof entry.metadata?.count === "number" ? ` (${entry.metadata.count})` : ""}
                </span>
                <span className="text-text-primary/50">{new Date(entry.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
