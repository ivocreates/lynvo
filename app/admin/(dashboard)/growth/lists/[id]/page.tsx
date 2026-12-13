import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { can, hasRole, requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { getDb } from "@/lib/db/cloudflare";
import { MARKERS, MARKER_VALUES } from "@/lib/call-lists";
import CallListWorker, { ListSettings, type CallRow } from "@/components/growth/call-list-worker";

export const metadata = { title: "Call list" };

const PAGE = 100;

export default async function CallListPage({ params, searchParams }: { params: { id: string }; searchParams: { status?: string; q?: string; page?: string } }) {
  const profile = await requirePermission("call_lists");
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  const db = createAdminClient();
  const { data } = await db.from("call_lists").select("*").eq("id", params.id).maybeSingle();
  const list = data as { id: string; name: string; columns: string[]; assigned_to: string | null; created_by: string | null; archived: boolean; source_file: string | null } | null;
  const manager = hasRole(profile, "junior_partner");
  if (!list || !(manager || list.assigned_to === profile.id || list.created_by === profile.id)) notFound();

  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const status = searchParams.status === "due" || MARKER_VALUES.includes(searchParams.status as never) ? searchParams.status! : "";
  const q = (searchParams.q ?? "").trim().slice(0, 80);
  const page = Math.max(1, Number(searchParams.page) || 1);

  let query = db.from("call_list_rows").select("*", { count: "exact" }).eq("list_id", list.id).order("position", { ascending: true }).range((page - 1) * PAGE, page * PAGE - 1);
  if (status === "due") query = query.eq("status", "follow_up").or(`follow_up_on.is.null,follow_up_on.lte.${today}`);
  else if (status) query = query.eq("status", status);
  if (q) {
    const safe = q.replace(/[,()\\%_]/g, " ").trim();
    if (safe) query = query.or(`name.ilike.%${safe}%,company.ilike.%${safe}%,phone.ilike.%${safe}%,city.ilike.%${safe}%`);
  }

  const [{ data: rows, count }, { results: counts }, { data: people }, canWhatsApp] = await Promise.all([
    query,
    getDb().prepare("select status, count(*) as n from call_list_rows where list_id = ? group by status").bind(list.id).all<{ status: string; n: number }>(),
    db.from("profiles").select("id, display_name, email").eq("is_active", true).neq("role", "client").order("display_name", { ascending: true }),
    can(profile, "whatsapp"),
  ]);
  const byStatus = Object.fromEntries(counts.map((row) => [row.status, row.n])) as Record<string, number>;
  const total = counts.reduce((sum, row) => sum + row.n, 0);
  const { results: dueRows } = await getDb()
    .prepare("select count(*) as n from call_list_rows where list_id = ? and status = 'follow_up' and (follow_up_on is null or follow_up_on <= ?)")
    .bind(list.id, today)
    .all<{ n: number }>();
  const due = dueRows[0]?.n ?? 0;
  const team = ((people ?? []) as { id: string; display_name: string | null; email: string }[]).map((person) => ({ id: person.id, name: person.display_name || person.email }));
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));

  const href = (patch: Record<string, string | number | null>) => {
    const next = new URLSearchParams();
    const merged = { status, q, page: 1, ...patch } as Record<string, string | number | null>;
    for (const [key, value] of Object.entries(merged)) if (value && !(key === "page" && value === 1)) next.set(key, String(value));
    const text = next.toString();
    return `/admin/growth/lists/${list.id}${text ? `?${text}` : ""}`;
  };
  const chip = (value: string, label: string, n: number, tone = "") => (
    <Link
      key={value || "all"}
      href={href({ status: value || null })}
      aria-current={status === value ? "page" : undefined}
      className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs ${status === value ? "border-ink-900 bg-ink-900 text-white" : `${tone || "border-border bg-surface"} hover:border-ink-900`}`}
    >
      {label} <span className="opacity-70">{n}</span>
    </Link>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/admin/growth/lists" className="inline-flex items-center gap-1 text-sm text-text-primary/70 hover:text-ink-900">
        <ArrowLeft aria-hidden className="h-4 w-4" /> Call lists
      </Link>
      <div className="mt-2 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="section-stamp">CALL LIST</p>
          <h1 className="mt-1 font-display text-2xl font-semibold text-ink-900">{list.name}</h1>
          <p className="mt-1 text-sm text-text-primary/70">
            {total.toLocaleString("en-IN")} rows · {total ? Math.round(((total - (byStatus.new ?? 0) - (byStatus.no_answer ?? 0)) / total) * 100) : 0}% worked
            {list.source_file ? ` · from ${list.source_file}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/admin/growth/lists/${list.id}/export`} className="inline-flex items-center gap-1.5 rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
            <Download aria-hidden className="h-4 w-4" /> Export CSV
          </a>
          {canWhatsApp && (
            <Link href={`/admin/growth/whatsapp/broadcasts?list=${list.id}`} className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
              WhatsApp this list
            </Link>
          )}
        </div>
      </div>

      <ListSettings
        list={{ id: list.id, name: list.name, assigned_to: list.assigned_to, archived: Boolean(list.archived) }}
        team={team}
        canAssign={manager || list.created_by === profile.id}
        canDelete={manager || list.created_by === profile.id}
      />

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {chip("", "All", total)}
        {due > 0 && chip("due", "Call back today", due, "border-warning/40 bg-warning/10 text-warning")}
        {MARKERS.filter((marker) => byStatus[marker.value]).map((marker) => chip(marker.value, marker.short, byStatus[marker.value], marker.tone))}
        <form className="ml-auto" action={`/admin/growth/lists/${list.id}`}>
          {status && <input type="hidden" name="status" value={status} />}
          <input name="q" defaultValue={q} placeholder="Search name, phone, city" className="rounded-card border border-border bg-canvas-warm px-3 py-1.5 text-sm" />
        </form>
      </div>

      <CallListWorker rows={(rows ?? []) as CallRow[]} columns={Array.isArray(list.columns) ? list.columns : []} today={today} />

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-center gap-3 text-sm">
          {page > 1 && <Link href={href({ page: page - 1 })} className="rounded-card border border-border px-3 py-1.5 hover:bg-canvas-warm">Previous</Link>}
          <span className="text-text-primary/70">Page {page} of {pages}</span>
          {page < pages && <Link href={href({ page: page + 1 })} className="rounded-card border border-border px-3 py-1.5 hover:bg-canvas-warm">Next</Link>}
        </nav>
      )}
    </div>
  );
}
