import Link from "next/link";
import type { ReactNode } from "react";
import { createClient } from "@/lib/db/server";
import { requireConsoleAccess, hasRole } from "@/lib/auth";
import { RECEIVABLE_STATUSES, formatMoney, todayIso } from "@/lib/admin/billing";
import { LEAD_STATUS_LABELS, OPEN_STATUSES } from "@/lib/crm";
import PageHeader from "@/components/admin/page-header";

type Metric = { label: string; value: string | number; detail: string; href: string; tone?: string };
type Row = { key: string; title: ReactNode; meta?: ReactNode; aside?: ReactNode; href: string; tone?: string };
type TabKey = "overview" | "hr" | "leads" | "clients" | "money" | "cms";

async function count(table: string, filter?: (query: any) => any) {
  const db = createClient();
  let query = db.from(table).select("id", { count: "exact", head: true });
  if (filter) query = filter(query);
  const { count: total } = await query;
  return total ?? 0;
}

function sumByCurrency(rows: { currency: string; amount: number }[]) {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.currency, (totals.get(row.currency) ?? 0) + row.amount);
  if (totals.size === 0) return formatMoney(0, "INR");
  return [...totals.entries()].map(([currency, amount]) => formatMoney(amount, currency)).join(" + ");
}

const shortDate = (value: string | null | undefined) =>
  value ? new Date(value.length === 10 ? `${value}T00:00:00` : value).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "";

function Metrics({ metrics }: { metrics: Metric[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {metrics.map((metric) => (
        <Link key={metric.label} href={metric.href} className="archive-card block p-4 sm:p-5">
          <p className="section-stamp">{metric.label.toUpperCase()}</p>
          <p className={`mt-2 font-display text-2xl font-semibold ${metric.tone ?? "text-ink-900"}`}>{metric.value}</p>
          <p className="mt-1 text-xs text-text-primary/60">{metric.detail}</p>
        </Link>
      ))}
    </div>
  );
}

function List({ title, rows, empty, more }: { title: string; rows: Row[]; empty: string; more?: { href: string; label: string } }) {
  return (
    <section className="flex flex-col rounded-card border border-border bg-surface">
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h3 className="font-display text-base font-semibold text-ink-900">{title}</h3>
        {more && (
          <Link href={more.href} className="text-xs font-medium text-brand-700 hover:underline">
            {more.label} →
          </Link>
        )}
      </header>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-text-primary/55">{empty}</p>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((row) => (
            <li key={row.key}>
              <Link href={row.href} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-canvas-warm/60">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-ink-900">{row.title}</span>
                  {row.meta && <span className="block truncate text-xs text-text-primary/55">{row.meta}</span>}
                </span>
                {row.aside && <span className={`shrink-0 text-xs ${row.tone ?? "text-text-primary/60"}`}>{row.aside}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: { denied?: string; tab?: string } }) {
  const { profile, permissions } = await requireConsoleAccess();
  const has = (permission: (typeof permissions)[number]) => permissions.includes(permission);
  const isManager = hasRole(profile, "junior_partner");
  const isAdmin = hasRole(profile, "admin");
  const today = todayIso();
  const monthStart = `${today.slice(0, 7)}-01`;
  const db = createClient();

  const tabs: { key: TabKey; label: string; show: boolean }[] = [
    { key: "overview", label: "Overview", show: true },
    { key: "hr", label: "HR & team", show: isManager },
    { key: "leads", label: "Leads", show: has("crm") },
    { key: "clients", label: "Clients", show: has("clients.manage") },
    { key: "money", label: "Billing & accounts", show: has("billing.manage") || has("accounts") },
    { key: "cms", label: "CMS", show: has("website") },
  ];
  const visible = tabs.filter((tab) => tab.show);
  const active: TabKey = visible.some((tab) => tab.key === searchParams.tab) ? (searchParams.tab as TabKey) : "overview";

  let content: ReactNode = null;

  if (active === "overview") {
    const sections: { title: string; tab: TabKey; metrics: Metric[] }[] = [];

    if (has("crm")) {
      const [due, open, newEnquiries, callsToday] = await Promise.all([
        count("crm_leads", (q) => q.lte("next_follow_up", today).in("status", OPEN_STATUSES)),
        count("crm_leads", (q) => q.in("status", OPEN_STATUSES)),
        count("contacts", (q) => q.eq("status", "new")),
        count("crm_activities", (q) => q.eq("kind", "call").gte("occurred_at", `${today}T00:00:00`)),
      ]);
      sections.push({
        title: "Sales & marketing",
        tab: "leads",
        metrics: [
          { label: "Follow-ups due", value: due, detail: "calls to make today", href: "/admin/crm/leads?view=due", tone: due ? "text-error" : undefined },
          { label: "Calls today", value: callsToday, detail: "logged by the team", href: "/admin/crm" },
          { label: "Open leads", value: open, detail: "in the pipeline", href: "/admin/crm" },
          { label: "New enquiries", value: newEnquiries, detail: "from the websites", href: "/admin/contacts?status=new" },
        ],
      });
    }

    if (has("billing.manage")) {
      const [{ data: receivables }, { data: payments }] = await Promise.all([
        db.from("billing_documents").select("currency, balance_due, due_date").eq("doc_type", "invoice").in("status", RECEIVABLE_STATUSES),
        db.from("billing_payments").select("currency, amount").gte("paid_on", monthStart),
      ]);
      const open = (receivables ?? []) as { currency: string; balance_due: number; due_date: string | null }[];
      const overdue = open.filter((row) => row.due_date && row.due_date < today);
      sections.push({
        title: "Billing",
        tab: "money",
        metrics: [
          { label: "Outstanding", value: sumByCurrency(open.map((row) => ({ currency: row.currency, amount: Number(row.balance_due) }))), detail: `${open.length} unpaid invoices`, href: "/admin/billing?type=unpaid" },
          { label: "Overdue", value: overdue.length, detail: sumByCurrency(overdue.map((row) => ({ currency: row.currency, amount: Number(row.balance_due) }))), href: "/admin/billing?type=overdue", tone: overdue.length ? "text-error" : undefined },
          { label: "Received this month", value: sumByCurrency(((payments ?? []) as { currency: string; amount: number }[]).map((row) => ({ currency: row.currency, amount: Number(row.amount) }))), detail: "payments recorded", href: "/admin/billing/payments", tone: "text-success" },
        ],
      });
    }

    if (has("clients.manage")) {
      const [activeClients, awaitingSignature, inReview] = await Promise.all([
        count("clients", (q) => q.eq("status", "active")),
        count("client_agreements", (q) => q.eq("status", "sent")),
        count("client_deliverables", (q) => q.eq("status", "revision_requested")),
      ]);
      sections.push({
        title: "Clients",
        tab: "clients",
        metrics: [
          { label: "Active clients", value: activeClients, detail: "accounts", href: "/admin/clients" },
          { label: "Awaiting signature", value: awaitingSignature, detail: "agreements sent", href: "/admin/legal?status=sent" },
          { label: "Changes requested", value: inReview, detail: "deliverables to revise", href: "/admin/clients" },
        ],
      });
    }

    if (isManager) {
      const [openTasks, overdueTasks, unsigned, people] = await Promise.all([
        count("staff_tasks", (q) => q.in("status", ["todo", "working", "blocked"])),
        count("staff_tasks", (q) => q.in("status", ["todo", "working", "blocked"]).lt("due_date", today)),
        count("staff_documents", (q) => q.eq("status", "issued").eq("signature_required", true).is("recipient_signed_at", null)),
        count("profiles", (q) => q.eq("is_active", true).neq("role", "client")),
      ]);
      sections.push({
        title: "Team & HR",
        tab: "hr",
        metrics: [
          { label: "Open tasks", value: openTasks, detail: "across the team", href: "/admin/tasks" },
          { label: "Overdue tasks", value: overdueTasks, detail: "past their due date", href: "/admin/tasks", tone: overdueTasks ? "text-error" : undefined },
          { label: "Unsigned documents", value: unsigned, detail: "waiting for a signature", href: "/admin/documents?signature=pending", tone: unsigned ? "text-warning" : undefined },
          { label: "Team members", value: people, detail: "active", href: "/admin/admins" },
        ],
      });
    }

    const { data: recent } = await db.from("audit_logs").select("action, entity, metadata, created_at").order("created_at", { ascending: false }).limit(8);

    content = (
      <div className="space-y-8">
        {sections.map((section) => (
          <section key={section.title}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-ink-900">{section.title}</h2>
              <Link href={`/admin?tab=${section.tab}`} className="text-xs font-medium text-brand-700 hover:underline">
                Open tab →
              </Link>
            </div>
            <Metrics metrics={section.metrics} />
          </section>
        ))}
        {recent && recent.length > 0 && (
          <section>
            <h2 className="font-display text-lg font-semibold text-ink-900">Recent activity</h2>
            <ul className="mt-3 divide-y divide-border rounded-card border border-border bg-surface">
              {recent.map((entry: Record<string, any>, index: number) => (
                <li key={index} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
                  <span className="text-text-primary/85">
                    <span className="font-mono text-xs uppercase text-brand-700">{entry.action}</span> {entry.entity.replace(/_/g, " ")}
                    {entry.metadata?.title ? ` — ${entry.metadata.title}` : ""}
                  </span>
                  <span className="text-xs text-text-primary/50">{new Date(entry.created_at).toLocaleString("en-IN")}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  if (active === "hr") {
    const [{ data: taskRows }, { data: docRows }, { data: peopleRows }] = await Promise.all([
      db.from("staff_tasks").select("id, title, status, priority, due_date, assignee_id").in("status", ["todo", "working", "blocked", "completed"]).order("due_date", { ascending: true }).limit(60),
      db.from("staff_documents").select("id, title, status, signature_required, recipient_signed_at, acknowledged_at, recipient_id, issue_date").order("created_at", { ascending: false }).limit(40),
      db.from("profiles").select("id, display_name, email, title, department, role").eq("is_active", true).neq("role", "client").order("display_name"),
    ]);
    const tasks = (taskRows ?? []) as { id: string; title: string; status: string; priority: string; due_date: string | null; assignee_id: string | null }[];
    const docs = (docRows ?? []) as { id: string; title: string; status: string; signature_required: boolean; recipient_signed_at: string | null; acknowledged_at: string | null; recipient_id: string | null; issue_date: string }[];
    const people = (peopleRows ?? []) as { id: string; display_name: string | null; email: string; title: string | null; department: string | null }[];
    const nameOf = (id: string | null) => {
      const person = people.find((entry) => entry.id === id);
      return person ? person.display_name ?? person.email : "Unassigned";
    };
    const openTasks = tasks.filter((task) => task.status !== "completed");
    const toReview = tasks.filter((task) => task.status === "completed");
    const overdue = openTasks.filter((task) => task.due_date && task.due_date < today);
    const unsigned = docs.filter((doc) => doc.status === "issued" && doc.signature_required && !doc.recipient_signed_at);
    const unacknowledged = docs.filter((doc) => doc.status === "issued" && doc.recipient_id && !doc.acknowledged_at && !(doc.signature_required && !doc.recipient_signed_at));
    const drafts = docs.filter((doc) => doc.status === "draft");
    const workload = people
      .map((person) => ({ person, open: openTasks.filter((task) => task.assignee_id === person.id).length }))
      .sort((a, b) => b.open - a.open);

    content = (
      <div className="space-y-6">
        <Metrics
          metrics={[
            { label: "Open tasks", value: openTasks.length, detail: `${overdue.length} overdue`, href: "/admin/tasks", tone: overdue.length ? "text-error" : undefined },
            { label: "To review", value: toReview.length, detail: "completed, awaiting approval", href: "/admin/tasks" },
            { label: "Unsigned documents", value: unsigned.length, detail: "waiting for the recipient", href: "/admin/documents?signature=pending", tone: unsigned.length ? "text-warning" : undefined },
            { label: "Draft documents", value: drafts.length, detail: "not issued yet", href: "/admin/documents" },
          ]}
        />
        <div className="grid gap-4 lg:grid-cols-2">
          <List
            title="Tasks due soonest"
            more={{ href: "/admin/tasks", label: "All tasks" }}
            empty="No open tasks. Assign work from Tasks."
            rows={openTasks.slice(0, 8).map((task) => ({
              key: task.id,
              href: "/admin/tasks",
              title: task.title,
              meta: `${nameOf(task.assignee_id)} · ${task.status}${task.priority === "urgent" || task.priority === "high" ? ` · ${task.priority}` : ""}`,
              aside: task.due_date ? (task.due_date < today ? `Overdue · ${shortDate(task.due_date)}` : shortDate(task.due_date)) : "No date",
              tone: task.due_date && task.due_date < today ? "text-error" : undefined,
            }))}
          />
          <List
            title="Documents waiting on people"
            more={{ href: "/admin/documents", label: "HR documents" }}
            empty="Nothing waiting. Every issued document is signed and accepted."
            rows={[...unsigned, ...unacknowledged].slice(0, 8).map((doc) => ({
              key: doc.id,
              href: `/admin/documents/${doc.id}`,
              title: doc.title,
              meta: nameOf(doc.recipient_id),
              aside: doc.signature_required && !doc.recipient_signed_at ? "Needs signature" : "Needs acceptance",
              tone: "text-warning",
            }))}
          />
          <List
            title="Completed, awaiting your review"
            more={{ href: "/admin/tasks", label: "Review" }}
            empty="Nothing to review."
            rows={toReview.slice(0, 6).map((task) => ({ key: task.id, href: "/admin/tasks", title: task.title, meta: nameOf(task.assignee_id), aside: "Review" }))}
          />
          <List
            title="Team workload"
            more={{ href: "/admin/admins", label: "People" }}
            empty="No team members yet."
            rows={workload.slice(0, 8).map(({ person, open }) => ({
              key: person.id,
              href: `/admin/tasks?assignee=${person.id}`,
              title: person.display_name ?? person.email,
              meta: [person.title, person.department].filter(Boolean).join(" · ") || undefined,
              aside: `${open} open task${open === 1 ? "" : "s"}`,
            }))}
          />
        </div>
      </div>
    );
  }

  if (active === "leads") {
    const [{ data: dueRows }, { data: newLeadRows }, { data: enquiryRows }, open, won] = await Promise.all([
      db.from("crm_leads").select("id, company, contact_name, status, next_follow_up, priority").lte("next_follow_up", today).in("status", OPEN_STATUSES).order("next_follow_up", { ascending: true }).limit(8),
      db.from("crm_leads").select("id, company, contact_name, status, city, created_at").order("created_at", { ascending: false }).limit(8),
      db.from("contacts").select("id, name, company, service, created_at").eq("status", "new").order("created_at", { ascending: false }).limit(8),
      count("crm_leads", (q) => q.in("status", OPEN_STATUSES)),
      count("crm_leads", (q) => q.eq("status", "won").gte("updated_at", `${monthStart}T00:00:00`)),
    ]);
    const due = (dueRows ?? []) as Record<string, any>[];
    const enquiries = (enquiryRows ?? []) as Record<string, any>[];
    content = (
      <div className="space-y-6">
        <Metrics
          metrics={[
            { label: "Follow-ups due", value: due.length === 8 ? "8+" : due.length, detail: "today or earlier", href: "/admin/crm/leads?view=due", tone: due.length ? "text-error" : undefined },
            { label: "Open leads", value: open, detail: "in the pipeline", href: "/admin/crm" },
            { label: "Won this month", value: won, detail: "converted leads", href: "/admin/crm/leads", tone: "text-success" },
            { label: "New enquiries", value: enquiries.length === 8 ? "8+" : enquiries.length, detail: "from the websites", href: "/admin/contacts?status=new" },
          ]}
        />
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/crm/today" className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900">Start calling</Link>
          <Link href="/admin/crm/leads" className="rounded-card border border-border bg-surface px-4 py-2 text-sm hover:bg-canvas-warm">All leads</Link>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <List
            title="Follow-ups due"
            more={{ href: "/admin/crm/leads?view=due", label: "All due" }}
            empty="No follow-ups due. Nice."
            rows={due.map((lead) => ({ key: lead.id, href: `/admin/crm/leads/${lead.id}`, title: lead.company, meta: [lead.contact_name, LEAD_STATUS_LABELS[lead.status]].filter(Boolean).join(" · "), aside: shortDate(lead.next_follow_up), tone: lead.next_follow_up < today ? "text-error" : undefined }))}
          />
          <List
            title="Newest leads"
            more={{ href: "/admin/crm/leads", label: "Pipeline" }}
            empty="No leads yet."
            rows={((newLeadRows ?? []) as Record<string, any>[]).map((lead) => ({ key: lead.id, href: `/admin/crm/leads/${lead.id}`, title: lead.company, meta: [lead.contact_name, lead.city].filter(Boolean).join(" · "), aside: LEAD_STATUS_LABELS[lead.status] }))}
          />
          <List
            title="New website enquiries"
            more={{ href: "/admin/contacts?status=new", label: "Inbox" }}
            empty="No new enquiries."
            rows={enquiries.map((entry) => ({ key: entry.id, href: "/admin/contacts?status=new", title: entry.name, meta: [entry.company, entry.service].filter(Boolean).join(" · "), aside: shortDate(entry.created_at) }))}
          />
        </div>
      </div>
    );
  }

  if (active === "clients") {
    const [{ data: clientRows }, { data: agreementRows }, { data: deliverableRows }, { data: milestoneRows }] = await Promise.all([
      db.from("clients").select("id, name, contact_name, status, updated_at").eq("status", "active").order("updated_at", { ascending: false }).limit(8),
      db.from("client_agreements").select("id, title, sent_at, clients(name)").eq("status", "sent").order("sent_at", { ascending: true }).limit(8),
      db.from("client_deliverables").select("id, title, status, due_date").in("status", ["revision_requested", "in_review", "pending"]).order("due_date", { ascending: true }).limit(8),
      db.from("client_milestones").select("id, title, due_date, status").neq("status", "done").gte("due_date", today).order("due_date", { ascending: true }).limit(8),
    ]);
    const clients = (clientRows ?? []) as Record<string, any>[];
    content = (
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/clients" className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900">All clients</Link>
          <Link href="/admin/legal" className="rounded-card border border-border bg-surface px-4 py-2 text-sm hover:bg-canvas-warm">Agreements</Link>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <List title="Active clients" more={{ href: "/admin/clients", label: "All" }} empty="No active clients." rows={clients.map((client) => ({ key: client.id, href: `/admin/clients/${client.id}`, title: client.name, meta: client.contact_name ?? undefined, aside: `Updated ${shortDate(client.updated_at)}` }))} />
          <List title="Agreements awaiting signature" more={{ href: "/admin/legal?status=sent", label: "Legal" }} empty="No agreements waiting." rows={((agreementRows ?? []) as Record<string, any>[]).map((row) => ({ key: row.id, href: `/admin/legal/${row.id}`, title: row.title, meta: row.clients?.name, aside: row.sent_at ? `Sent ${shortDate(row.sent_at)}` : undefined, tone: "text-warning" }))} />
          <List title="Deliverables in progress" more={{ href: "/admin/clients", label: "Clients" }} empty="Nothing pending or in review." rows={((deliverableRows ?? []) as Record<string, any>[]).map((row) => ({ key: row.id, href: "/admin/clients", title: row.title, meta: row.status.replace(/_/g, " "), aside: shortDate(row.due_date) || "No date", tone: row.status === "revision_requested" ? "text-warning" : undefined }))} />
          <List title="Upcoming milestones" more={{ href: "/admin/clients", label: "Clients" }} empty="No upcoming milestones." rows={((milestoneRows ?? []) as Record<string, any>[]).map((row) => ({ key: row.id, href: "/admin/clients", title: row.title, meta: row.status.replace(/_/g, " "), aside: shortDate(row.due_date) }))} />
        </div>
      </div>
    );
  }

  if (active === "money") {
    const [{ data: receivables }, { data: payments }, { data: ledger }] = await Promise.all([
      has("billing.manage")
        ? db.from("billing_documents").select("id, number, client_name, currency, balance_due, due_date").eq("doc_type", "invoice").in("status", RECEIVABLE_STATUSES).order("due_date", { ascending: true }).limit(50)
        : Promise.resolve({ data: [] }),
      has("billing.manage") ? db.from("billing_payments").select("currency, amount").gte("paid_on", monthStart) : Promise.resolve({ data: [] }),
      has("accounts")
        ? db.from("ledger_entries").select("id, entry_type, entry_date, category, party_name, amount, currency").gte("entry_date", monthStart).order("entry_date", { ascending: false }).limit(200)
        : Promise.resolve({ data: [] }),
    ]);
    const open = (receivables ?? []) as Record<string, any>[];
    const overdue = open.filter((row) => row.due_date && row.due_date < today);
    const entries = (ledger ?? []) as Record<string, any>[];
    const money = (rows: Record<string, any>[], field = "amount") => sumByCurrency(rows.map((row) => ({ currency: row.currency ?? "INR", amount: Number(row[field]) })));
    const income = entries.filter((row) => row.entry_type === "income");
    const expense = entries.filter((row) => row.entry_type === "expense");
    content = (
      <div className="space-y-6">
        <Metrics
          metrics={[
            ...(has("billing.manage")
              ? [
                  { label: "Outstanding", value: money(open, "balance_due"), detail: `${open.length} unpaid invoices`, href: "/admin/billing?type=unpaid" },
                  { label: "Overdue", value: overdue.length, detail: money(overdue, "balance_due"), href: "/admin/billing?type=overdue", tone: overdue.length ? "text-error" : undefined },
                  { label: "Received this month", value: money((payments ?? []) as Record<string, any>[]), detail: "payments recorded", href: "/admin/billing/payments", tone: "text-success" },
                ]
              : []),
            ...(has("accounts")
              ? [{ label: "Expenses this month", value: money(expense), detail: `${income.length} income · ${expense.length} expense entries`, href: "/admin/accounts" }]
              : []),
          ]}
        />
        <div className="flex flex-wrap gap-2">
          {has("billing.manage") && <Link href="/admin/billing/new?type=quote" className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900">New quote</Link>}
          {has("billing.manage") && <Link href="/admin/billing/new?type=invoice" className="rounded-card border border-border bg-surface px-4 py-2 text-sm hover:bg-canvas-warm">New invoice</Link>}
          {has("accounts") && <Link href="/admin/accounts" className="rounded-card border border-border bg-surface px-4 py-2 text-sm hover:bg-canvas-warm">Accounts & tax</Link>}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {has("billing.manage") && (
            <List
              title="Unpaid invoices"
              more={{ href: "/admin/billing?type=unpaid", label: "Billing" }}
              empty="Everything is paid."
              rows={open.slice(0, 8).map((row) => ({ key: row.id, href: `/admin/billing/${row.id}`, title: `${row.number ?? "Invoice"} · ${row.client_name ?? ""}`, meta: formatMoney(Number(row.balance_due), row.currency), aside: row.due_date ? (row.due_date < today ? `Overdue · ${shortDate(row.due_date)}` : `Due ${shortDate(row.due_date)}`) : undefined, tone: row.due_date && row.due_date < today ? "text-error" : undefined }))}
            />
          )}
          {has("accounts") && (
            <List
              title="This month's ledger"
              more={{ href: "/admin/accounts", label: "Ledger" }}
              empty="No entries this month."
              rows={entries.slice(0, 8).map((row) => ({ key: row.id, href: "/admin/accounts", title: row.party_name || row.category || row.entry_type, meta: `${row.category ?? ""} · ${shortDate(row.entry_date)}`, aside: `${row.entry_type === "income" ? "+" : "−"}${formatMoney(Number(row.amount), row.currency ?? "INR")}`, tone: row.entry_type === "income" ? "text-success" : undefined }))}
            />
          )}
        </div>
      </div>
    );
  }

  if (active === "cms") {
    const [{ data: draftRows }, { data: reviewRows }, published, posts] = await Promise.all([
      db.from("blog_posts").select("id, title, site, updated_at").eq("status", "draft").order("updated_at", { ascending: false }).limit(8),
      db.from("reviews").select("id, author_name, rating, created_at").eq("status", "pending").order("created_at", { ascending: false }).limit(8),
      count("projects", (q) => q.eq("status", "published")),
      count("blog_posts", (q) => q.eq("status", "published")),
    ]);
    const drafts = (draftRows ?? []) as Record<string, any>[];
    const reviews = (reviewRows ?? []) as Record<string, any>[];
    content = (
      <div className="space-y-6">
        <Metrics
          metrics={[
            { label: "Published posts", value: posts, detail: "on the blogs", href: "/admin/blog" },
            { label: "Draft posts", value: drafts.length === 8 ? "8+" : drafts.length, detail: "not live yet", href: "/admin/blog" },
            { label: "Published work", value: published, detail: "portfolio entries", href: "/admin/projects" },
            { label: "Pending reviews", value: reviews.length === 8 ? "8+" : reviews.length, detail: "awaiting moderation", href: "/admin/reviews", tone: reviews.length ? "text-warning" : undefined },
          ]}
        />
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/blog/new" className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900">New blog post</Link>
          <Link href="/admin/projects/new" className="rounded-card border border-border bg-surface px-4 py-2 text-sm hover:bg-canvas-warm">Add work</Link>
          <Link href="/admin/media" className="rounded-card border border-border bg-surface px-4 py-2 text-sm hover:bg-canvas-warm">Media</Link>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <List title="Drafts" more={{ href: "/admin/blog", label: "Blog" }} empty="No drafts." rows={drafts.map((post) => ({ key: post.id, href: `/admin/blog/${post.id}`, title: post.title, meta: post.site ?? undefined, aside: `Edited ${shortDate(post.updated_at)}` }))} />
          <List title="Reviews to moderate" more={{ href: "/admin/reviews", label: "Reviews" }} empty="No reviews waiting." rows={reviews.map((review) => ({ key: review.id, href: `/admin/reviews/${review.id}`, title: review.author_name, meta: review.rating ? `${"★".repeat(Number(review.rating))}` : undefined, aside: shortDate(review.created_at) }))} />
        </div>
      </div>
    );
  }

  const actions = [
    has("letters") && { href: "/admin/letters/new", label: "Write a letter" },
    isManager && { href: "/admin/documents/new", label: "New HR document" },
    isManager && { href: "/admin/tasks", label: "Assign a task" },
    has("crm") && { href: "/admin/crm/today", label: "Start calling" },
    has("billing.manage") && { href: "/admin/billing/new?type=quote", label: "New quote" },
    isAdmin && { href: "/admin/access", label: "Access & permissions" },
  ].filter(Boolean) as { href: string; label: string }[];

  return (
    <div>
      <PageHeader
        stamp="LYNVO OS"
        title={`Welcome, ${profile.display_name ?? profile.email}`}
        description="Everything that needs you today, one tab per part of the company."
      />

      {searchParams.denied && (
        <p className="mb-6 rounded-card border border-warning/40 bg-warning/10 px-4 py-2 text-sm text-warning">
          You do not have permission to open that section. Ask an admin to grant it under Access &amp; permissions.
        </p>
      )}

      {actions.length > 0 && active === "overview" && (
        <nav aria-label="Quick actions" className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {actions.map((action, index) => (
            <Link
              key={action.href}
              href={action.href}
              className={`shrink-0 rounded-card px-4 py-2.5 text-sm font-medium ${
                index === 0 ? "bg-brand-700 text-text-inverse hover:bg-ink-900" : "border border-border bg-surface text-ink-900 hover:bg-canvas-warm"
              }`}
            >
              {action.label}
            </Link>
          ))}
        </nav>
      )}

      {visible.length > 1 && (
        <nav aria-label="Dashboard sections" className="-mx-4 mb-6 overflow-x-auto border-b border-border px-4 sm:mx-0 sm:px-0">
          <ul className="flex min-w-max gap-1">
            {visible.map((tab) => (
              <li key={tab.key}>
                <Link
                  href={tab.key === "overview" ? "/admin" : `/admin?tab=${tab.key}`}
                  aria-current={tab.key === active ? "page" : undefined}
                  className={`-mb-px inline-block border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
                    tab.key === active ? "border-brand-700 text-ink-900" : "border-transparent text-text-primary/60 hover:border-border hover:text-ink-900"
                  }`}
                >
                  {tab.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {content}
    </div>
  );
}
