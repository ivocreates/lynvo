import Link from "next/link";
import { createClient } from "@/lib/db/server";
import { requirePermission } from "@/lib/auth";
import { todayIso } from "@/lib/admin/billing";
import CrmNav from "@/components/admin/crm-nav";
import CallList, { type ListLead } from "@/components/crm/call-list";

/**
 * The sales call list: every lead to call or mail in one list, with one-tap
 * markers (no answer, called, follow up, interested, on hold, deal done, not
 * interested). Closed leads (deal done / not interested) and archived ones
 * leave the list; they're one tap away under "Closed".
 */
export default async function CallListPage({ searchParams }: { searchParams: { all?: string; tab?: string } }) {
  const profile = await requirePermission("crm");
  const everyone = searchParams.all === "1";
  const db = createClient();

  let query = db
    .from("crm_leads")
    .select("id, company, contact_name, designation, phone, email, city, industry, status, priority, next_follow_up, last_contacted_at, notes, owner_id, updated_at")
    .is("archived_at", null)
    .order("updated_at", { ascending: false })
    .limit(2000);
  if (!everyone) query = query.or(`owner_id.eq.${profile.id},owner_id.is.null`);

  const [{ data, error }, { data: ownerRows }] = await Promise.all([
    query,
    db.from("profiles").select("id, display_name, email").neq("role", "client").eq("is_active", true),
  ]);
  const owners = Object.fromEntries(
    ((ownerRows ?? []) as { id: string; display_name: string | null; email: string }[]).map((owner) => [owner.id, (owner.display_name || owner.email).split(" ")[0]]),
  );

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="section-stamp mb-1">SALES & MARKETING</p>
          <h1 className="font-display text-2xl font-semibold text-ink-900">My call list</h1>
          <p className="mt-1 text-sm text-text-primary/70">Call or mail, then tap what happened. Deals done and &ldquo;not interested&rdquo; leave the list.</p>
        </div>
        <div className="flex rounded-card border border-border text-xs">
          <Link href="/admin/crm/list" className={`rounded-l-card px-3 py-2 ${!everyone ? "bg-ink-900 text-text-inverse" : ""}`}>
            Mine
          </Link>
          <Link href="/admin/crm/list?all=1" className={`rounded-r-card px-3 py-2 ${everyone ? "bg-ink-900 text-text-inverse" : ""}`}>
            Everyone
          </Link>
        </div>
      </div>
      <CrmNav active="list" />
      {error ? (
        <p className="rounded-card border border-error/40 bg-error/10 px-4 py-3 text-sm text-error">Couldn&apos;t load leads: {error.message}</p>
      ) : (
        <CallList leads={(data ?? []) as ListLead[]} today={todayIso()} me={profile.id} owners={everyone ? owners : {}} initialTab={searchParams.tab} />
      )}
    </div>
  );
}

export const dynamic = "force-dynamic";
