import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { isConnected } from "@/lib/growth/config";
import { GrowthHeader } from "@/components/growth/growth-nav";
import ProspectsTable, { type ProspectRow } from "@/components/growth/prospects-table";
import { SequenceCard, SequenceEditor, StopButton, type SequenceData } from "@/components/growth/sequence-editor";

export const metadata = { title: "Prospects & sequences" };

type SequenceRow = SequenceData & { id: string; active: boolean };
type EnrollmentRow = { id: string; sequence_id: string; lead_id: string | null; email: string; step: number; status: string; next_send_at: string | null; last_sent_at: string | null; error: string | null };

export default async function ProspectsPage({ searchParams }: { searchParams: { q?: string; view?: string } }) {
  await requirePermission("prospecting");
  const db = createAdminClient();
  const q = (searchParams.q ?? "").trim().slice(0, 80);
  const view = searchParams.view === "researched" ? "researched" : searchParams.view === "ready" ? "ready" : "all";

  let leadQuery = db
    .from("crm_leads")
    .select("id, company, contact_name, website, city, email, email_status, status, signals, researched_at")
    .in("status", ["new", "researching", "contacted", "follow_up"])
    .is("archived_at", null)
    .or("website.not.is.null,email.not.is.null")
    .order("created_at", { ascending: false })
    .limit(150);
  if (q) leadQuery = leadQuery.ilike("company", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  if (view === "researched") leadQuery = leadQuery.not("researched_at", "is", null);
  if (view === "ready") leadQuery = leadQuery.in("email_status", ["valid", "manual"]);

  const [{ data: leads }, { data: sequences }, { data: boxes }, { data: enrollments }, hunter, reoon] = await Promise.all([
    leadQuery,
    db.from("email_sequences").select("*").order("created_at", { ascending: false }),
    db.from("mailboxes").select("id, address").eq("active", true).eq("outreach", true).order("address", { ascending: true }),
    db.from("sequence_enrollments").select("id, sequence_id, lead_id, email, step, status, next_send_at, last_sent_at, error").order("updated_at", { ascending: false }).limit(500),
    isConnected("hunter"),
    isConnected("reoon"),
  ]);

  const sequenceList = (sequences ?? []) as SequenceRow[];
  const enrollmentList = (enrollments ?? []) as EnrollmentRow[];
  const mailboxes = (boxes ?? []) as { id: string; address: string }[];
  const nameOf = new Map(sequenceList.map((sequence) => [sequence.id, sequence.name]));
  const activeFor = new Map(enrollmentList.filter((entry) => entry.status === "active" && entry.lead_id).map((entry) => [entry.lead_id!, nameOf.get(entry.sequence_id) ?? "a sequence"]));
  const stats = new Map<string, Record<string, number>>();
  for (const entry of enrollmentList) {
    const bucket = stats.get(entry.sequence_id) ?? {};
    bucket[entry.status] = (bucket[entry.status] ?? 0) + 1;
    stats.set(entry.sequence_id, bucket);
  }
  const rows: ProspectRow[] = ((leads ?? []) as Omit<ProspectRow, "enrolled">[]).map((lead) => ({ ...lead, signals: Array.isArray(lead.signals) ? lead.signals : [], enrolled: activeFor.get(lead.id) ?? null }));
  const companyOf = new Map(rows.map((row) => [row.id, row.company]));
  const upcoming = enrollmentList.filter((entry) => entry.status === "active").slice(0, 30);

  const tab = (key: string, label: string) => (
    <Link
      href={key === "all" ? "/admin/growth/prospects" : `/admin/growth/prospects?view=${key}`}
      aria-current={view === key ? "page" : undefined}
      className={`rounded-full border px-3 py-1 text-sm ${view === key ? "border-ink-900 bg-ink-900 text-white" : "border-border bg-surface hover:border-ink-900"}`}
    >
      {label}
    </Link>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <GrowthHeader
        active="prospects"
        title="Prospects & sequences"
        description="Research a lead’s website for problems we can fix, find the right person and email, then send a short series of personal emails that stops the moment they reply."
      />

      <ol className="mb-6 grid gap-2 text-sm sm:grid-cols-3">
        <li className="rounded-card border border-border bg-surface p-3"><strong className="text-ink-900">1. Research</strong><br /><span className="text-text-primary/70">We read their site: missing HTTPS, slow, no booking, no WhatsApp and more. Each becomes a talking point.</span></li>
        <li className="rounded-card border border-border bg-surface p-3"><strong className="text-ink-900">2. Confirm the email</strong><br /><span className="text-text-primary/70">Only verified or confirmed addresses get emails, so we don&apos;t bounce and hurt the domain.</span></li>
        <li className="rounded-card border border-border bg-surface p-3"><strong className="text-ink-900">3. Add to a sequence</strong><br /><span className="text-text-primary/70">Sent in business hours, a few minutes apart, from an outreach mailbox with an opt-out link.</span></li>
      </ol>

      {!hunter && !reoon && (
        <p className="mb-4 rounded-card bg-canvas-warm p-3 text-xs text-text-primary/70">
          Research works without keys (it reads the website and guesses addresses). For verified emails add a free Reoon or Hunter key in{" "}
          <Link href="/admin/growth/connections#prospecting" className="text-brand-700 underline">Connections</Link>.
        </p>
      )}

      <section aria-labelledby="sequences" className="mb-10">
        <h2 id="sequences" className="mb-3 font-display text-xl font-semibold text-ink-900">Sequences</h2>
        <div className="space-y-3">
          {sequenceList.map((sequence) => (
            <SequenceCard key={sequence.id} sequence={sequence} mailboxes={mailboxes} stats={stats.get(sequence.id) ?? {}} active={Boolean(sequence.active)} />
          ))}
          <details className="rounded-card border border-dashed border-border bg-surface p-4" open={!sequenceList.length}>
            <summary className="cursor-pointer font-medium text-ink-900">New sequence</summary>
            <div className="mt-4"><SequenceEditor mailboxes={mailboxes} /></div>
          </details>
        </div>
      </section>

      <section aria-labelledby="leads" className="mb-10">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 id="leads" className="mr-2 font-display text-xl font-semibold text-ink-900">Leads</h2>
          {tab("all", "All open")}
          {tab("researched", "Researched")}
          {tab("ready", "Email ready")}
          <form className="ml-auto">
            {view !== "all" && <input type="hidden" name="view" value={view} />}
            <input name="q" defaultValue={q} placeholder="Search company" className="rounded-card border border-border bg-canvas-warm px-3 py-1.5 text-sm" />
          </form>
        </div>
        <ProspectsTable rows={rows} sequences={sequenceList.filter((sequence) => sequence.active).map(({ id, name }) => ({ id, name }))} />
      </section>

      {upcoming.length > 0 && (
        <section aria-labelledby="queue">
          <h2 id="queue" className="mb-3 font-display text-xl font-semibold text-ink-900">Sending next</h2>
          <ul className="divide-y divide-border rounded-card border border-border bg-surface text-sm">
            {upcoming.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
                <span className="font-medium text-ink-900">{(entry.lead_id && companyOf.get(entry.lead_id)) || entry.email}</span>
                <span className="text-xs text-text-primary/60">{entry.email}</span>
                <span className="text-xs text-text-primary/60">{nameOf.get(entry.sequence_id)} · email {entry.step + 1}</span>
                <span className="ml-auto text-xs text-text-primary/70">
                  {entry.next_send_at ? new Date(entry.next_send_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—"}
                </span>
                <StopButton id={entry.id} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
