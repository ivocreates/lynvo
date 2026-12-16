import Link from "next/link";
import { CalendarDays, ListChecks, PhoneCall, Sparkles, Users, Wallet } from "lucide-react";
import { getPermissions, hasRole, requireTeamMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import QuickActions from "@/components/layout/quick-actions";
import { getWorkspace, autoGoalValues } from "@/lib/workspace";
import { getCalendarItems, isoToIst, istToIso } from "@/lib/calendar";
import { formatMoney } from "@/lib/admin/billing";
import { EVENT_KIND_COLORS, TASK_KIND_EMOJI, addDays, weekStart } from "@/lib/company";
import { TASK_STATUS_LABELS, TASK_STATUS_STYLES, type TaskStatus } from "@/lib/team";

type TaskRow = { id: string; title: string; kind: string; status: TaskStatus; due_date: string | null; priority: string };

function Stat({ label, value, href, tone = "text-ink-900" }: { label: string; value: string | number; href?: string; tone?: string }) {
  const body = (
    <>
      <p className="text-[11px] uppercase tracking-[0.16em] text-text-primary/60">{label}</p>
      <p className={`mt-1 font-display text-2xl font-semibold ${tone}`}>{value}</p>
    </>
  );
  return href ? (
    <Link href={href} className="rounded-card border border-border bg-surface p-4 hover:border-brand-700/50">
      {body}
    </Link>
  ) : (
    <div className="rounded-card border border-border bg-surface p-4">{body}</div>
  );
}

function Action({ href, icon: Icon, label, primary = false }: { href: string; icon: typeof PhoneCall; label: string; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={`flex items-center justify-center gap-2 rounded-card px-4 py-3.5 text-sm font-semibold ${primary ? "bg-brand-700 text-text-inverse hover:bg-ink-900" : "border border-border bg-surface text-ink-900 hover:bg-canvas-warm"}`}
    >
      <Icon aria-hidden className="h-4 w-4" /> {label}
    </Link>
  );
}

export default async function StaffHomePage() {
  const profile = await requireTeamMember();
  const [permissions, { workspace, jobRole }] = await Promise.all([getPermissions(profile), getWorkspace(profile)]);
  const isManager = hasRole(profile, "junior_partner");
  const isSales = permissions.includes("crm");
  const today = isoToIst(new Date().toISOString()).date;
  const week = weekStart(today);

  const db = createClient();
  const [items, { data: taskRows }, { data: goalRows }, { data: payRows }] = await Promise.all([
    getCalendarItems(profile, permissions, today, addDays(today, 8)),
    db.from("staff_tasks").select("id, title, kind, status, due_date, priority").eq("assignee_id", profile.id).in("status", ["todo", "working", "blocked", "completed"]).order("due_date", { ascending: true, nullsFirst: false }).limit(50),
    db.from("staff_goals").select("*").eq("owner_id", profile.id).eq("status", "active").or(`week_of.eq.${week},week_of.is.null`),
    db.from("payroll_entries").select("amount, kind, status, pay_date, label").eq("user_id", profile.id).in("status", ["pending", "scheduled"]).order("pay_date").limit(10),
  ]);
  const tasks = (taskRows ?? []) as TaskRow[];
  const goals = (goalRows ?? []) as Record<string, any>[];
  const live = await autoGoalValues(goals as never);
  const pay = (payRows ?? []) as { amount: number; kind: string; status: string; pay_date: string | null; label: string | null }[];
  const open = tasks.filter((task) => task.status !== "completed");
  const overdue = open.filter((task) => task.due_date && task.due_date < today);
  const todayItems = items.filter((item) => isoToIst(item.start).date === today);
  const upcoming = items.filter((item) => isoToIst(item.start).date > today).slice(0, 6);
  const nextPay = pay[0];

  // Sales numbers for the marketing home.
  let sales: { calls: number; followUps: number; meetings: number; won: number; commission: number } | null = null;
  if (isSales) {
    const [calls, followUps, meetings, won] = await Promise.all([
      db.from("crm_activities").select("id", { count: "exact", head: true }).eq("created_by", profile.id).in("kind", ["call", "whatsapp", "email"]).gte("occurred_at", istToIso(today)),
      db.from("crm_leads").select("id", { count: "exact", head: true }).lte("next_follow_up", today).not("status", "in", "(won,lost)").is("archived_at", null).or(`owner_id.eq.${profile.id},owner_id.is.null`),
      db.from("crm_activities").select("id", { count: "exact", head: true }).eq("created_by", profile.id).eq("outcome", "meeting_booked").gte("occurred_at", istToIso(week)),
      db.from("crm_leads").select("id", { count: "exact", head: true }).eq("owner_id", profile.id).eq("status", "won").gte("updated_at", `${today.slice(0, 7)}-01T00:00:00`),
    ]);
    sales = {
      calls: calls.count ?? 0,
      followUps: followUps.count ?? 0,
      meetings: meetings.count ?? 0,
      won: won.count ?? 0,
      commission: pay.filter((entry) => entry.kind === "commission").reduce((sum, entry) => sum + Number(entry.amount), 0),
    };
  }

  // Managers: what is waiting on them.
  let review = 0;
  if (isManager) {
    const { count } = await db.from("staff_tasks").select("id", { count: "exact", head: true }).eq("status", "completed");
    review = count ?? 0;
  }

  const first = (profile.display_name ?? profile.email).split(" ")[0];
  const hour = Number(new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const bugs = open.filter((task) => ["bug", "issue"].includes(task.kind));
  const designs = open.filter((task) => task.kind === "design");

  return (
    <div className="mx-auto max-w-5xl">
      <p className="section-stamp">{(jobRole?.label ?? "Workspace").toUpperCase()}</p>
      <h1 className="mt-1 font-display text-2xl font-semibold text-ink-900 sm:text-3xl">
        {greeting}, {first}
      </h1>
      <p className="mt-1 text-sm text-text-primary/70">
        {todayItems.length ? `${todayItems.length} thing${todayItems.length === 1 ? "" : "s"} on today's calendar · ` : ""}
        {open.length} open task{open.length === 1 ? "" : "s"}
        {overdue.length ? <span className="text-error"> · {overdue.length} overdue</span> : ""}
      </p>

      <div className="mt-5">
        <QuickActions access={{ role: profile.role, permissions, console: hasRole(profile, "editor") || permissions.some((permission) => permission !== "billing.draft") }} />
      </div>

      {/* Role-specific top section */}
      {workspace === "marketing" && sales ? (
        <section className="mt-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Calls today" value={sales.calls} href="/admin/crm/today" />
            <Stat label="Follow-ups due" value={sales.followUps} href="/admin/crm/list?tab=due" tone={sales.followUps ? "text-warning" : "text-ink-900"} />
            <Stat label="Meetings this week" value={sales.meetings} href="/staff/calendar" />
            <Stat label="Won this month" value={sales.won} href="/admin/crm/deals" tone="text-success" />
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <Action href="/admin/crm/list" icon={PhoneCall} label="Open my call list" primary />
            <Action href="/admin/crm/assistant" icon={Sparkles} label="AI: add leads / log calls" />
            <Action href="/staff/pay" icon={Wallet} label={sales.commission ? `Commission ${formatMoney(sales.commission, "INR")}` : "My earnings"} />
          </div>
        </section>
      ) : workspace === "development" ? (
        <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Open bugs & issues" value={bugs.length} href="/staff/tasks" tone={bugs.length ? "text-error" : "text-ink-900"} />
          <Stat label="Other tasks" value={open.length - bugs.length} href="/staff/tasks" />
          <Stat label="Waiting for review" value={tasks.filter((task) => task.status === "completed").length} href="/staff/tasks" />
          <Stat label="Overdue" value={overdue.length} href="/staff/tasks" tone={overdue.length ? "text-error" : "text-ink-900"} />
        </section>
      ) : workspace === "design" ? (
        <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Designs to do" value={designs.length} href="/staff/tasks" />
          <Stat label="Other tasks" value={open.length - designs.length} href="/staff/tasks" />
          <Stat label="Waiting for review" value={tasks.filter((task) => task.status === "completed").length} href="/staff/tasks" />
          <Stat label="Overdue" value={overdue.length} href="/staff/tasks" tone={overdue.length ? "text-error" : "text-ink-900"} />
        </section>
      ) : null}

      {isManager && (
        <section className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-card border border-brand-700/30 bg-brand-700/5 p-4">
          <div>
            <p className="font-medium text-ink-900">Team</p>
            <p className="text-sm text-text-primary/70">{review ? `${review} task${review === 1 ? "" : "s"} waiting for your approval.` : "Nothing waiting for approval."} Plan goals and tasks for the week on the board.</p>
          </div>
          <Link href="/staff/team" className="inline-flex items-center gap-2 rounded-card bg-brand-700 px-4 py-2.5 text-sm font-semibold text-text-inverse hover:bg-ink-900">
            <Users aria-hidden className="h-4 w-4" /> Team board
          </Link>
        </section>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-card border border-border bg-surface p-5">
          <div className="flex items-center justify-between">
            <p className="section-stamp">COMING UP</p>
            <Link href="/staff/calendar" className="text-sm text-brand-700 underline-offset-4 hover:underline">
              Calendar
            </Link>
          </div>
          {todayItems.length + upcoming.length === 0 ? (
            <p className="mt-3 text-sm text-text-primary/70">Nothing on the calendar this week.</p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {[...todayItems, ...upcoming].slice(0, 8).map((item) => {
                const at = isoToIst(item.start);
                return (
                  <li key={item.id} className="flex items-start gap-3 text-sm">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${EVENT_KIND_COLORS[item.kind] ?? "bg-ink-900"}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-ink-900">{item.title}</span>
                      <span className="text-xs text-text-primary/60">
                        {at.date === today ? "Today" : new Date(`${at.date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
                        {item.allDay ? "" : ` · ${at.time}`}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-card border border-border bg-surface p-5">
          <div className="flex items-center justify-between">
            <p className="section-stamp">MY WEEK</p>
            <Link href="/staff/tasks" className="text-sm text-brand-700 underline-offset-4 hover:underline">
              Open
            </Link>
          </div>
          {goals.length > 0 && (
            <ul className="mt-3 space-y-3">
              {goals.slice(0, 4).map((goal) => {
                const value = goal.auto_metric ? live.get(goal.id) ?? 0 : Number(goal.current_value || 0);
                const target = Number(goal.target_value || 0);
                const percent = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : null;
                return (
                  <li key={goal.id}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate text-ink-900">{goal.title}</span>
                      <span className="shrink-0 font-mono text-xs text-text-primary/70">
                        {value}
                        {target ? `/${target}` : ""}
                      </span>
                    </div>
                    {percent !== null && (
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border/60">
                        <div className={`h-full ${percent === 100 ? "bg-success" : "bg-brand-700"}`} style={{ width: `${percent}%` }} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {open.length === 0 ? (
            <p className="mt-3 text-sm text-text-primary/70">No open tasks.</p>
          ) : (
            <ul className={`space-y-2 ${goals.length ? "mt-4 border-t border-border pt-3" : "mt-3"}`}>
              {open.slice(0, 6).map((task) => (
                <li key={task.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-ink-900">
                    {TASK_KIND_EMOJI[task.kind] ?? "•"} {task.title}
                  </span>
                  <span className={`shrink-0 rounded-card px-1.5 py-0.5 font-mono text-[10px] uppercase ${task.due_date && task.due_date < today ? "bg-error/10 text-error" : TASK_STATUS_STYLES[task.status]}`}>
                    {task.due_date && task.due_date < today ? "overdue" : TASK_STATUS_LABELS[task.status]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Link href="/staff/pay" className="rounded-card border border-border bg-surface p-4 hover:border-brand-700/50">
          <p className="flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-text-primary/60">
            <Wallet aria-hidden className="h-3.5 w-3.5" /> Next pay
          </p>
          <p className="mt-1 font-medium text-ink-900">
            {nextPay ? `${formatMoney(Number(nextPay.amount), "INR")}${nextPay.pay_date ? ` · ${new Date(`${nextPay.pay_date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })}` : ""}` : "Nothing scheduled"}
          </p>
        </Link>
        <Link href="/staff/calendar" className="rounded-card border border-border bg-surface p-4 hover:border-brand-700/50">
          <p className="flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-text-primary/60">
            <CalendarDays aria-hidden className="h-3.5 w-3.5" /> Calendar
          </p>
          <p className="mt-1 font-medium text-ink-900">Add to your phone for reminders</p>
        </Link>
        <Link href="/staff/documents" className="rounded-card border border-border bg-surface p-4 hover:border-brand-700/50">
          <p className="flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-text-primary/60">
            <ListChecks aria-hidden className="h-3.5 w-3.5" /> Documents
          </p>
          <p className="mt-1 font-medium text-ink-900">Contract, letters &amp; certificates</p>
        </Link>
      </div>
    </div>
  );
}
