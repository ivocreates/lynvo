import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireManager } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { autoGoalValues } from "@/lib/workspace";
import {
  GOAL_METRICS,
  GOAL_METRIC_LABELS,
  GOAL_PRESETS,
  TASK_KINDS,
  TASK_KIND_EMOJI,
  TASK_KIND_LABELS,
  WORKSPACE_TASK_KINDS,
  addDays,
  isIsoDate,
  weekLabel,
  weekStart,
  type Workspace,
} from "@/lib/company";
import { TASK_STATUS_LABELS, TASK_STATUS_STYLES, type TaskStatus } from "@/lib/team";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import SubmitButton from "@/components/admin/submit-button";
import { approveTask, carryOverTasks, copyLastWeekGoals, createWeekGoal, createWeekTask, removeWeekItem } from "./actions";

export const metadata = { title: "Team board" };

const FIELD = "mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";
const LABEL = "block text-[11px] uppercase tracking-[0.18em] text-text-primary/60";

type Person = { id: string; display_name: string | null; email: string; role: Role; job_role: string | null };
type TaskRow = { id: string; title: string; kind: string; status: TaskStatus; priority: string; assignee_id: string | null; due_date: string | null; link: string | null };
type GoalRow = { id: string; title: string; owner_id: string | null; target_value: number | null; current_value: number; auto_metric: string | null; week_of: string | null; due_date: string | null; created_at: string };

export default async function TeamBoardPage({ searchParams }: { searchParams: { week?: string; person?: string } }) {
  await requireManager();
  const week = weekStart(isIsoDate(searchParams.week) ? searchParams.week : new Date());
  const today = new Date().toISOString().slice(0, 10);

  const db = createClient();
  const TASK_COLUMNS = "id, title, kind, status, priority, assignee_id, due_date, link";
  const [{ data: peopleRows }, { data: roleRows }, { data: plannedRows }, { data: dueRows }, { data: goalRows }] = await Promise.all([
    db.from("profiles").select("id, display_name, email, role, job_role").eq("is_active", true).neq("role", "client").order("display_name"),
    db.from("job_roles").select("key, label, workspace"),
    db.from("staff_tasks").select(TASK_COLUMNS).eq("week_of", week).order("created_at"),
    // Backlog tasks (no week) that fall due this week show up too.
    db.from("staff_tasks").select(TASK_COLUMNS).is("week_of", null).neq("status", "approved").gte("due_date", week).lte("due_date", addDays(week, 6)),
    db.from("staff_goals").select("id, title, owner_id, target_value, current_value, auto_metric, week_of, due_date, created_at").eq("week_of", week),
  ]);

  const people = (peopleRows ?? []) as Person[];
  const roles = new Map(((roleRows ?? []) as { key: string; label: string; workspace: Workspace }[]).map((role) => [role.key, role]));
  const tasks = [...((plannedRows ?? []) as TaskRow[]), ...((dueRows ?? []) as TaskRow[])];
  const goals = (goalRows ?? []) as GoalRow[];
  const live = await autoGoalValues(goals);
  const focus = people.find((person) => person.id === searchParams.person) ?? null;
  const shown = focus ? [focus] : people;

  const doneCount = tasks.filter((task) => ["completed", "approved"].includes(task.status)).length;
  const reviewCount = tasks.filter((task) => task.status === "completed").length;
  const href = (changes: { week?: string; person?: string | null }) => {
    const params = new URLSearchParams();
    params.set("week", changes.week ?? week);
    const person = changes.person === undefined ? searchParams.person : changes.person;
    if (person) params.set("person", person);
    return `/staff/team?${params}`;
  };

  return (
    <div>
      <p className="section-stamp">TEAM BOARD</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold text-ink-900 sm:text-3xl">Plan the week</h1>
        <div className="flex items-center gap-1 rounded-card border border-border bg-surface p-1">
          <Link href={href({ week: addDays(week, -7) })} aria-label="Previous week" className="inline-flex h-10 w-10 items-center justify-center rounded-card hover:bg-canvas-warm">
            <ChevronLeft aria-hidden className="h-4 w-4" />
          </Link>
          <span className="min-w-[9rem] text-center text-sm font-medium text-ink-900">
            {weekLabel(week)}
            {week === weekStart() && <span className="ml-1 text-xs text-brand-700">· this week</span>}
          </span>
          <Link href={href({ week: addDays(week, 7) })} aria-label="Next week" className="inline-flex h-10 w-10 items-center justify-center rounded-card hover:bg-canvas-warm">
            <ChevronRight aria-hidden className="h-4 w-4" />
          </Link>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-4">
        {[
          ["Tasks this week", tasks.length],
          ["Done", doneCount],
          ["Waiting for review", reviewCount],
        ].map(([label, value]) => (
          <div key={label} className="rounded-card border border-border bg-surface p-3 sm:p-4">
            <p className="text-[11px] uppercase tracking-[0.16em] text-text-primary/60">{label}</p>
            <p className="mt-1 font-display text-2xl font-semibold text-ink-900">{value}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <form action={copyLastWeekGoals}>
          <input type="hidden" name="week_of" value={week} />
          <SubmitButton variant="ghost" pendingLabel="Copying…">Copy last week&apos;s goals</SubmitButton>
        </form>
        <form action={carryOverTasks}>
          <input type="hidden" name="week_of" value={week} />
          <SubmitButton variant="ghost" pendingLabel="Moving…">Carry over unfinished tasks</SubmitButton>
        </form>
      </div>

      <nav aria-label="People" className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
        <Link href={href({ person: null })} className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${!focus ? "border-brand-700 bg-brand-700 text-text-inverse" : "border-border bg-surface"}`}>
          Everyone
        </Link>
        {people.map((person) => (
          <Link
            key={person.id}
            href={href({ person: person.id })}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${focus?.id === person.id ? "border-brand-700 bg-brand-700 text-text-inverse" : "border-border bg-surface"}`}
          >
            {(person.display_name ?? person.email).split(" ")[0]}
          </Link>
        ))}
      </nav>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        {shown.map((person) => {
          const role = person.job_role ? roles.get(person.job_role) : undefined;
          const workspace: Workspace = role?.workspace ?? "general";
          const myTasks = tasks.filter((task) => task.assignee_id === person.id);
          const myGoals = goals.filter((goal) => goal.owner_id === person.id);
          const kinds = WORKSPACE_TASK_KINDS[workspace];
          const presets = GOAL_PRESETS[workspace].filter((preset) => !myGoals.some((goal) => goal.title === preset.title));

          return (
            <section key={person.id} className="rounded-card border border-border bg-surface">
              <header className="flex items-center justify-between gap-3 border-b border-border p-4">
                <div className="min-w-0">
                  <p className="truncate font-display text-lg font-semibold text-ink-900">{person.display_name ?? person.email}</p>
                  <p className="text-xs text-text-primary/60">
                    {role?.label ?? "No job role"} · {ROLE_LABELS[person.role]} ·{" "}
                    <Link href={`/staff/notes?person=${person.id}`} className="text-brand-700 underline">
                      Notes
                    </Link>
                  </p>
                </div>
                <span className="shrink-0 rounded-card bg-canvas-warm px-2 py-1 font-mono text-xs text-text-primary/70">
                  {myTasks.filter((task) => ["completed", "approved"].includes(task.status)).length}/{myTasks.length} done
                </span>
              </header>

              <div className="space-y-5 p-4">
                <div>
                  <p className="section-stamp">GOALS</p>
                  {myGoals.length === 0 ? (
                    <p className="mt-2 text-sm text-text-primary/60">No goals for this week.</p>
                  ) : (
                    <ul className="mt-2 space-y-3">
                      {myGoals.map((goal) => {
                        const value = goal.auto_metric ? live.get(goal.id) ?? 0 : Number(goal.current_value || 0);
                        const target = Number(goal.target_value || 0);
                        const percent = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : null;
                        return (
                          <li key={goal.id}>
                            <div className="flex items-center justify-between gap-2 text-sm">
                              <span className="min-w-0 truncate text-ink-900">{goal.title}</span>
                              <span className={`shrink-0 font-mono text-xs ${percent === 100 ? "text-success" : "text-text-primary/70"}`}>
                                {value}
                                {target ? ` / ${target}` : ""}
                              </span>
                            </div>
                            {percent !== null && (
                              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border/60">
                                <div className={`h-full ${percent === 100 ? "bg-success" : "bg-brand-700"}`} style={{ width: `${percent}%` }} />
                              </div>
                            )}
                            <div className="mt-0.5 flex items-center justify-between text-[11px] text-text-primary/50">
                              <span>{goal.auto_metric ? `Counts automatically: ${GOAL_METRIC_LABELS[goal.auto_metric]}` : "Updated by them"}</span>
                              <form action={removeWeekItem}>
                                <input type="hidden" name="id" value={goal.id} />
                                <input type="hidden" name="type" value="goal" />
                                <button type="submit" className="underline hover:text-error">
                                  remove
                                </button>
                              </form>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {presets.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {presets.map((preset) => (
                        <form key={preset.title} action={createWeekGoal}>
                          <input type="hidden" name="owner_id" value={person.id} />
                          <input type="hidden" name="week_of" value={week} />
                          <input type="hidden" name="title" value={preset.title} />
                          <input type="hidden" name="auto_metric" value={preset.metric} />
                          <input type="hidden" name="target_value" value={preset.target} />
                          <button type="submit" className="rounded-full border border-dashed border-brand-700/50 px-3 py-1 text-xs text-brand-700 hover:bg-brand-700/5">
                            + {preset.title} ({preset.target})
                          </button>
                        </form>
                      ))}
                    </div>
                  )}
                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-medium text-brand-700">Custom goal</summary>
                    <form action={createWeekGoal} className="mt-2 grid gap-2 sm:grid-cols-[1fr_8rem_5rem_auto] sm:items-end">
                      <input type="hidden" name="owner_id" value={person.id} />
                      <input type="hidden" name="week_of" value={week} />
                      <div>
                        <label htmlFor={`gt-${person.id}`} className={LABEL}>
                          Goal
                        </label>
                        <input id={`gt-${person.id}`} name="title" required minLength={2} className={FIELD} placeholder="e.g. 3 Instagram reels" />
                      </div>
                      <div>
                        <label htmlFor={`gm-${person.id}`} className={LABEL}>
                          Counts
                        </label>
                        <select id={`gm-${person.id}`} name="auto_metric" className={FIELD}>
                          {GOAL_METRICS.map((metric) => (
                            <option key={metric.value} value={metric.value}>
                              {metric.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor={`gv-${person.id}`} className={LABEL}>
                          Target
                        </label>
                        <input id={`gv-${person.id}`} name="target_value" type="number" min={0} className={FIELD} />
                      </div>
                      <SubmitButton>Add</SubmitButton>
                    </form>
                  </details>
                </div>

                <div>
                  <p className="section-stamp">TASKS</p>
                  {myTasks.length === 0 ? (
                    <p className="mt-2 text-sm text-text-primary/60">Nothing planned yet.</p>
                  ) : (
                    <ul className="mt-2 divide-y divide-border rounded-card border border-border">
                      {myTasks.map((task) => (
                        <li key={task.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
                          <span aria-hidden title={TASK_KIND_LABELS[task.kind]}>
                            {TASK_KIND_EMOJI[task.kind] ?? "•"}
                          </span>
                          <span className={`min-w-0 flex-1 ${["completed", "approved"].includes(task.status) ? "text-text-primary/50 line-through" : "text-ink-900"}`}>
                            {task.link ? (
                              <a href={task.link} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                                {task.title}
                              </a>
                            ) : (
                              task.title
                            )}
                            {task.due_date && (
                              <span className={`ml-2 text-xs ${task.due_date < today && !["completed", "approved"].includes(task.status) ? "text-error" : "text-text-primary/50"}`}>
                                due {task.due_date.slice(5)}
                              </span>
                            )}
                          </span>
                          <span className={`rounded-card px-2 py-0.5 font-mono text-[11px] uppercase ${TASK_STATUS_STYLES[task.status]}`}>{TASK_STATUS_LABELS[task.status]}</span>
                          {task.status === "completed" && (
                            <form action={approveTask}>
                              <input type="hidden" name="id" value={task.id} />
                              <button type="submit" className="rounded-card bg-success px-2 py-1 text-xs font-medium text-text-inverse">
                                Approve
                              </button>
                            </form>
                          )}
                          <form action={removeWeekItem}>
                            <input type="hidden" name="id" value={task.id} />
                            <input type="hidden" name="type" value="task" />
                            <button type="submit" aria-label={`Remove ${task.title}`} className="px-1 text-xs text-text-primary/40 hover:text-error">
                              ✕
                            </button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  )}

                  <form action={createWeekTask} className="mt-3 grid gap-2 rounded-card bg-canvas-warm p-3 sm:grid-cols-[7rem_1fr]">
                    <input type="hidden" name="assignee_id" value={person.id} />
                    <input type="hidden" name="week_of" value={week} />
                    <div>
                      <label htmlFor={`tk-${person.id}`} className={LABEL}>
                        Type
                      </label>
                      <select id={`tk-${person.id}`} name="kind" defaultValue={kinds[0]} className={FIELD}>
                        {[...kinds, ...TASK_KINDS.map((kind) => kind.value).filter((kind) => !kinds.includes(kind))].map((kind) => (
                          <option key={kind} value={kind}>
                            {TASK_KIND_EMOJI[kind]} {TASK_KIND_LABELS[kind]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`tt-${person.id}`} className={LABEL}>
                        {workspace === "development" ? "Bug / issue / task" : workspace === "design" ? "Design to do" : "Task"}
                      </label>
                      <input id={`tt-${person.id}`} name="title" required minLength={2} maxLength={200} className={FIELD} />
                    </div>
                    <details className="sm:col-span-2">
                      <summary className="cursor-pointer text-xs text-text-primary/70">Details, due date, link</summary>
                      <div className="mt-2 grid gap-2 sm:grid-cols-3">
                        <div className="sm:col-span-3">
                          <label htmlFor={`td-${person.id}`} className={LABEL}>
                            Description / steps to reproduce
                          </label>
                          <textarea id={`td-${person.id}`} name="description" rows={2} className={FIELD} />
                        </div>
                        <div>
                          <label htmlFor={`tdue-${person.id}`} className={LABEL}>
                            Due
                          </label>
                          <input id={`tdue-${person.id}`} name="due_date" type="date" min={week} className={FIELD} />
                        </div>
                        <div>
                          <label htmlFor={`tp-${person.id}`} className={LABEL}>
                            Priority
                          </label>
                          <select id={`tp-${person.id}`} name="priority" defaultValue="normal" className={FIELD}>
                            <option value="low">Low</option>
                            <option value="normal">Normal</option>
                            <option value="high">High</option>
                            <option value="urgent">Urgent</option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor={`tl-${person.id}`} className={LABEL}>
                            Link (Figma, GitHub…)
                          </label>
                          <input id={`tl-${person.id}`} name="link" type="url" placeholder="https://" className={FIELD} />
                        </div>
                      </div>
                    </details>
                    <label className="flex items-center gap-2 text-xs text-text-primary/70">
                      <input type="checkbox" name="notify" value="1" defaultChecked /> Email them
                    </label>
                    <div className="sm:text-right">
                      <SubmitButton pendingLabel="Adding…">Add task</SubmitButton>
                    </div>
                  </form>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
