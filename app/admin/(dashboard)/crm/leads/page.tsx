import Link from "next/link";
import { Download, Filter, X } from "lucide-react";
import { createClient } from "@/lib/db/server";
import { hasRole, requirePermission } from "@/lib/auth";
import { todayIso } from "@/lib/admin/billing";
import { LEAD_SOURCES, LEAD_SOURCE_LABELS, LEAD_STATUSES, LEAD_STATUS_TONES, OPEN_STATUSES } from "@/lib/crm";
import { HAS_OPTIONS, SORTS, applyLeadFilters, filterHref, readLeadFilters, type LeadFilters } from "@/lib/lead-filters";
import PageHeader from "@/components/admin/page-header";
import CrmNav from "@/components/admin/crm-nav";
import Flash, { errorText } from "@/components/admin/flash";
import LeadForm from "@/components/admin/lead-form";
import LeadsTable, { HideLostButton, type LeadRow } from "@/components/crm/leads-table";
import LeadImport from "@/components/crm/lead-import";
import { createLead } from "../actions";

const FIELD = "min-w-0 rounded-card border border-border bg-surface px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";
const PAGE = 100;
const BASE = "/admin/crm/leads";

type Chip = { label: string; patch: Partial<Record<keyof LeadFilters, string | string[] | null>>; on: (f: LeadFilters) => boolean };

const toggleList = (list: string[] | undefined, value: string) => (list?.includes(value) ? list.filter((entry) => entry !== value) : [...(list ?? []), value]);

export default async function LeadsPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const profile = await requirePermission("crm");
  const today = todayIso();
  const filters = readLeadFilters(searchParams);
  const page = Math.max(1, Number(searchParams.page) || 1);
  const one = (key: string) => (Array.isArray(searchParams[key]) ? searchParams[key]?.[0] : (searchParams[key] as string | undefined));

  const db = createClient();
  const ctx = { me: profile.id, today, openStatuses: OPEN_STATUSES };
  const listQuery = applyLeadFilters(
    db
      .from("crm_leads")
      .select("id, company, contact_name, phone, email, website, city, country, industry, status, priority, source, site, next_follow_up, last_contacted_at, owner_id, archive_reason", { count: "exact" }),
    filters,
    ctx,
  ).range((page - 1) * PAGE, page * PAGE - 1);

  const [{ data, count, error }, { data: ownerRows }, { data: countryRows }, totals] = await Promise.all([
    listQuery,
    db.from("profiles").select("id, display_name, email").neq("role", "client").eq("is_active", true).order("display_name"),
    db.from("crm_leads").select("country").limit(5000),
    Promise.all([
      db.from("crm_leads").select("id", { count: "exact", head: true }).is("archived_at", null),
      db.from("crm_leads").select("id", { count: "exact", head: true }).is("archived_at", null).neq("country", "India"),
      db.from("crm_leads").select("id", { count: "exact", head: true }).is("archived_at", null).lte("next_follow_up", today).in("status", OPEN_STATUSES),
      db.from("crm_leads").select("id", { count: "exact", head: true }).is("archived_at", null).is("last_contacted_at", null),
      db.from("crm_leads").select("id", { count: "exact", head: true }).not("archived_at", "is", null),
      db.from("crm_leads").select("id", { count: "exact", head: true }).is("archived_at", null).eq("status", "lost"),
    ]),
  ]);

  const leads = (data ?? []) as LeadRow[];
  const matching = count ?? leads.length;
  const owners = ((ownerRows ?? []) as { id: string; display_name: string | null; email: string }[]).map((owner) => ({ id: owner.id, label: owner.display_name ?? owner.email }));
  const countries = Array.from(
    ((countryRows ?? []) as { country: string | null }[]).reduce((map, row) => map.set(row.country || "India", (map.get(row.country || "India") ?? 0) + 1), new Map<string, number>()),
  ).sort((a, b) => b[1] - a[1]);
  const [all, intl, due, never, archivedCount, lostCount] = totals.map((result) => result.count ?? 0);
  const isAdmin = hasRole(profile, "admin");
  const active = Object.entries(filters).filter(([key, value]) => key !== "sort" && (Array.isArray(value) ? value.length : value)).length;

  const chips: Chip[] = [
    { label: `International${intl ? ` · ${intl}` : ""}`, patch: { region: filters.region === "intl" ? null : "intl", country: null }, on: (f) => f.region === "intl" },
    { label: "India", patch: { region: filters.region === "india" ? null : "india", country: null }, on: (f) => f.region === "india" },
    { label: "Has phone", patch: { has: toggleList(filters.has, "phone") }, on: (f) => !!f.has?.includes("phone") },
    { label: "Has email", patch: { has: toggleList(filters.has, "email") }, on: (f) => !!f.has?.includes("email") },
    { label: "No website", patch: { missing: toggleList(filters.missing, "website") }, on: (f) => !!f.missing?.includes("website") },
    { label: `Due today${due ? ` · ${due}` : ""}`, patch: { view: filters.view === "due" ? null : "due" }, on: (f) => f.view === "due" },
    { label: `Never contacted${never ? ` · ${never}` : ""}`, patch: { contacted: filters.contacted === "never" ? null : "never" }, on: (f) => f.contacted === "never" },
    { label: "High priority", patch: { priority: filters.priority === "high" ? null : "high" }, on: (f) => f.priority === "high" },
    { label: "Open only", patch: { status: filters.status === "open" ? null : "open" }, on: (f) => f.status === "open" },
    { label: "Mine", patch: { owner: filters.owner === "me" ? null : "me" }, on: (f) => f.owner === "me" },
    { label: `Archived${archivedCount ? ` · ${archivedCount}` : ""}`, patch: { archived: filters.archived === "only" ? null : "only" }, on: (f) => f.archived === "only" },
  ];

  const success = one("imported")
    ? `Imported ${one("imported")} lead${one("imported") === "1" ? "" : "s"}${Number(one("skipped")) > 0 ? `, ${one("skipped")} matched existing records` : ""}.`
    : one("deleted")
      ? "Lead deleted."
      : null;
  const exportHref = filterHref(`${BASE}/export`, filters);
  const pages = Math.max(1, Math.ceil(matching / PAGE));

  return (
    <div>
      <PageHeader
        stamp="SALES & MARKETING"
        title="Leads & calls"
        description={`${all} active business${all === 1 ? "" : "es"} in the CRM, each one only once${archivedCount ? ` (${archivedCount} archived)` : ""}. ${active ? `${matching} match your filters.` : ""}`}
      />
      <CrmNav active="leads" />
      <Flash success={success} error={errorText(one("error"))} />

      {error && (
        <p className="mb-6 rounded-card border border-error/40 bg-error/10 px-4 py-3 text-sm text-error">Couldn&apos;t load leads: {error.message}</p>
      )}

      {/* Quick filters */}
      <div className="mb-3 flex flex-wrap gap-1.5">
        {chips.map((chip) => {
          const on = chip.on(filters);
          return (
            <Link
              key={chip.label}
              href={filterHref(BASE, filters, chip.patch)}
              aria-pressed={on}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${on ? "border-ink-900 bg-ink-900 text-white" : "border-border bg-surface text-text-primary/80 hover:border-ink-900"}`}
            >
              {chip.label}
            </Link>
          );
        })}
        {active > 0 && (
          <Link href={filters.sort ? filterHref(BASE, {}, { sort: filters.sort }) : BASE} className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs text-error hover:underline">
            <X aria-hidden className="h-3 w-3" /> Clear all
          </Link>
        )}
      </div>

      {/* Every filter */}
      <details className="mb-4 rounded-card border border-border bg-surface" open={active > 2}>
        <summary className="flex cursor-pointer items-center gap-2 px-4 py-2.5 text-sm font-medium text-ink-900">
          <Filter aria-hidden className="h-4 w-4" /> All filters{active ? ` (${active} on)` : ""}
        </summary>
        <form method="get" className="grid gap-3 border-t border-border p-4 sm:grid-cols-2 lg:grid-cols-4">
          <input name="q" defaultValue={filters.q ?? ""} placeholder="Search name, phone, email, city…" className={`${FIELD} sm:col-span-2`} />
          <select name="status" defaultValue={filters.status ?? ""} className={FIELD} aria-label="Stage">
            <option value="">All stages</option>
            <option value="open">Open (not won or lost)</option>
            {LEAD_STATUSES.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
          </select>
          <select name="priority" defaultValue={filters.priority ?? ""} className={FIELD} aria-label="Priority">
            <option value="">Any priority</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select name="region" defaultValue={filters.region ?? ""} className={FIELD} aria-label="Region">
            <option value="">India + international</option>
            <option value="india">India only</option>
            <option value="intl">International only</option>
          </select>
          <select name="country" defaultValue={filters.country ?? ""} className={FIELD} aria-label="Country">
            <option value="">Any country</option>
            {countries.map(([name, total]) => <option key={name} value={name}>{name} ({total})</option>)}
          </select>
          <select name="source" defaultValue={filters.source ?? ""} className={FIELD} aria-label="Source">
            <option value="">All sources</option>
            {LEAD_SOURCES.map((source) => <option key={source.value} value={source.value}>{source.label}</option>)}
          </select>
          <select name="owner" defaultValue={filters.owner ?? ""} className={FIELD} aria-label="Owner">
            <option value="">Anyone</option>
            <option value="me">Mine</option>
            <option value="none">Nobody yet</option>
            {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.label}</option>)}
          </select>
          <select name="site" defaultValue={filters.site ?? ""} className={FIELD} aria-label="Brand">
            <option value="">Both brands</option>
            <option value="studio">lynvo.studio</option>
            <option value="tech">lynvo.tech</option>
          </select>
          <select name="contacted" defaultValue={filters.contacted ?? ""} className={FIELD} aria-label="Contacted">
            <option value="">Contacted or not</option>
            <option value="never">Never contacted</option>
            <option value="yes">Contacted at least once</option>
          </select>
          <select name="researched" defaultValue={filters.researched ?? ""} className={FIELD} aria-label="Researched">
            <option value="">Researched or not</option>
            <option value="yes">AI-researched</option>
            <option value="no">Not researched yet</option>
          </select>
          <select name="added" defaultValue={filters.added ?? ""} className={FIELD} aria-label="Added">
            <option value="">Added any time</option>
            <option value="7d">Added in the last 7 days</option>
            <option value="30d">Added in the last 30 days</option>
          </select>
          <select name="archived" defaultValue={filters.archived ?? ""} className={FIELD} aria-label="Archived">
            <option value="">Active leads</option>
            <option value="only">Archived only</option>
            <option value="all">Active and archived</option>
          </select>
          <select name="sort" defaultValue={filters.sort ?? ""} className={FIELD} aria-label="Sort">
            {SORTS.map((sort) => <option key={sort.value} value={sort.value === "followup" ? "" : sort.value}>Sort: {sort.label}</option>)}
          </select>
          <fieldset className="sm:col-span-2">
            <legend className="text-xs text-text-primary/70">Must have</legend>
            <div className="mt-1 flex flex-wrap gap-3 text-sm">
              {HAS_OPTIONS.map((option) => (
                <label key={option.value} className="flex items-center gap-1.5">
                  <input type="checkbox" name="has" value={option.value} defaultChecked={filters.has?.includes(option.value)} /> {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="sm:col-span-2">
            <legend className="text-xs text-text-primary/70">Is missing</legend>
            <div className="mt-1 flex flex-wrap gap-3 text-sm">
              {HAS_OPTIONS.map((option) => (
                <label key={option.value} className="flex items-center gap-1.5">
                  <input type="checkbox" name="missing" value={option.value} defaultChecked={filters.missing?.includes(option.value)} /> {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
            <button type="submit" className="rounded-card bg-ink-900 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Apply filters</button>
            <Link href={BASE} className="rounded-card border border-border px-4 py-2 text-sm hover:bg-canvas-warm">Reset</Link>
          </div>
        </form>
      </details>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-text-primary/70">
          {matching === 0 ? "No leads match." : `Showing ${(page - 1) * PAGE + 1}–${Math.min(page * PAGE, matching)} of ${matching}`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <a href={exportHref} className="inline-flex items-center gap-1.5 rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
            <Download aria-hidden className="h-4 w-4" /> Export these (CSV)
          </a>
          <a href="#import" className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">Import Excel</a>
          <a href="#add" className="rounded-card bg-brand-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-ink-900">Add a lead</a>
          {lostCount > 0 && filters.archived !== "only" && <HideLostButton count={lostCount} />}
          {isAdmin && <Link href="/admin/crm/data" className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">Data & duplicates</Link>}
        </div>
      </div>

      {leads.length === 0 ? (
        <div className="mb-10 rounded-card border border-dashed border-border p-10 text-center text-sm text-text-primary/70">
          {all === 0 ? "The CRM is empty. Import an Excel file below, or add a lead." : "No leads match these filters."}
        </div>
      ) : (
        <div className="mb-4">
          <LeadsTable
            rows={leads}
            today={today}
            statuses={LEAD_STATUSES.map((status) => ({ value: status.value, label: status.label }))}
            statusTones={LEAD_STATUS_TONES}
            sourceLabels={LEAD_SOURCE_LABELS}
            owners={owners}
            isAdmin={isAdmin}
            archivedView={filters.archived === "only"}
          />
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="mb-10 flex items-center justify-center gap-2 text-sm">
          {page > 1 && <Link href={`${filterHref(BASE, filters)}${filterHref(BASE, filters).includes("?") ? "&" : "?"}page=${page - 1}`} className="rounded-card border border-border px-3 py-1.5 hover:bg-canvas-warm">← Previous</Link>}
          <span className="text-text-primary/60">Page {page} of {pages}</span>
          {page < pages && <Link href={`${filterHref(BASE, filters)}${filterHref(BASE, filters).includes("?") ? "&" : "?"}page=${page + 1}`} className="rounded-card border border-border px-3 py-1.5 hover:bg-canvas-warm">Next →</Link>}
        </nav>
      )}

      <section id="import" className="mb-8 mt-10 scroll-mt-20">
        <h2 className="mb-3 font-display text-lg font-semibold text-ink-900">Import from Excel or CSV</h2>
        <LeadImport sources={LEAD_SOURCES.map((source) => ({ value: source.value, label: source.label }))} owners={owners} me={profile.id} />
      </section>

      <section id="add" className="mb-8 scroll-mt-20 rounded-card border border-border bg-surface p-4 sm:p-5">
        <h2 className="mb-4 font-display text-lg font-semibold text-ink-900">Add a lead</h2>
        <LeadForm owners={owners} action={createLead} submitLabel="Add lead" defaultOwnerId={profile.id} compact />
      </section>
    </div>
  );
}
