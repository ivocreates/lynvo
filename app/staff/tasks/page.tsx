import Link from "next/link";
import { Check } from "lucide-react";
import { requireTeamMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { autoGoalValues } from "@/lib/workspace";
import { GOAL_METRIC_LABELS, TASK_KIND_EMOJI, TASK_KIND_LABELS, addDays, weekLabel, weekStart } from "@/lib/company";
import { TASK_STATUS_LABELS, TASK_STATUS_STYLES, type TaskStatus } from "@/lib/team";
import { updateGoalProgress } from "../goals/actions";
import { updateTaskStatus } from "./actions";

export const metadata = { title: "My week" };

type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  kind: string;
  status: TaskStatus;
  priority: string;
  due_date: string | null;
  week_of: string | null;
  link: string | null;
  review_note: string | null;
  reviewed_at: string | null;
};

function dueLabel(due: string | null, today: string) {
  if (!due) return null;
  const days = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days < 0) return { text: `${-days}d overdue`, tone: "text-error font-medium" };
  if (days === 0) return { text: "Due today", tone: "text-error font-medium" };
  if (days === 1) return { text: "Due tomorrow", tone: "text-clay-500" };
  return { text: `Due ${new Date(`${due}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}`, tone: "text-text-primary/60" };
}

function TaskCard({ task, today }: { task: TaskRow; today: string }) {
  const due = dueLabel(task.due_date, today);
  const done = task.status === "completed" || task.status === "approved";
  return (
    <li className={`rounded-card border bg-surface p-4 ${task.priority === "urgent" && !done ? "border-error/50" : "border-border"}`}>
      <div className="flex items-start gap-3">
        {!done ? (
          <form action={updateTaskStatus}>
            <input type="hidden" name="id" value={task.id} />
            <input type="hidden" name="status" value="completed" />
            <button
              type="submit"
              aria-label={`Mark "${task.title}" done`}
              className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-brand-700/50 text-transparent hover:border-success hover:text-success"
            >
              <Check aria-hidden className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-success text-text-inverse">
            <Check aria-hidden className="h-4 w-4" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className={`font-medium ${done ? "text-text-primary/50 line-through" : "text-ink-900"}`}>{task.title}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="text-text-primary/60">
              {TASK_KIND_EMOJI[task.kind] ?? "•"} {TASK_KIND_LABELS[task.kind] ?? "Task"}
            </span>
            {task.priority !== "normal" && <span className="font-mono uppercase text-clay-500">{task.priority}</span>}
            {due && !done && <span className={due.tone}>{due.text}</span>}
            <span className={`rounded-card px-1.5 py-0.5 font-mono uppercase ${TASK_STATUS_STYLES[task.status]}`}>{TASK_STATUS_LABELS[task.status]}</span>
          </p>
          {task.description && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-text-primary/80">{task.description}</p>}
          {task.link && (
            <a href={task.link} target="_blank" rel="noreferrer" className="mt-2 inline-block break-all text-sm text-brand-700 underline">
              {task.link}
            </a>
          )}
          {task.review_note && task.status !== "approved" && (
            <p className="mt-3 rounded-card border border-clay-500/30 bg-sand-400/15 p-3 text-sm text-clay-500">
              <span className="font-medium">Feedback:</span> {task.review_note}
            </p>
          )}
          {!done && (
            <div className="mt-3 flex flex-wrap gap-2">
              {task.status !== "working" && (
                <form action={updateTaskStatus}>
                  <input type="hidden" name="id" value={task.id} />
                  <input type="hidden" name="status" value="working" />
                  <button type="submit" className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
                    {task.status === "blocked" ? "Resume" : "Start"}
                  </button>
                </form>
              )}
              {task.status !== "blocked" && (
                <form action={updateTaskStatus}>
                  <input type="hidden" name="id" value={task.id} />
                  <input type="hidden" name="status" value="blocked" />
                  <button type="submit" className="rounded-card border border-border px-3 py-1.5 text-sm text-text-primary/70 hover:bg-canvas-warm">
                    I&apos;m blocked
                  </button>
                </form>
              )}
            </div>
          )}
          {task.status === "completed" && (
            <div className="mt-2 flex items-center gap-3 text-xs text-text-primary/60">
              Waiting for review.
              <form action={updateTaskStatus}>
                <input type="hidden" name="id" value={task.id} />
                <input type="hidden" name="status" value="working" />
                <button type="submit" className="underline">
                  Undo
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

export default async function MyWeekPage() {
  const profile = await requireTeamMember();
  const week = weekStart();
  const today = new Date().toISOString().slice(0, 10);

  const db = createClient();
  const [{ data: taskRows }, { data: goalRows }] = await Promise.all([
    db.from("staff_tasks").select("*").eq("assignee_id", profile.id).order("due_date", { ascending: true, nullsFirst: false }),
    db.from("staff_goals").select("*").eq("owner_id", profile.id).eq("status", "active").order("created_at"),
  ]);

  const tasks = (taskRows ?? []) as TaskRow[];
  const goals = ((goalRows ?? []) as Record<string, any>[]).filter((goal) => !goal.week_of || goal.week_of === week);
  const live = await autoGoalValues(goals as never);

  const thisWeek = tasks.filter(
    (task) => task.status !== "approved" && (task.week_of === week || (task.due_date !== null && task.due_date <= addDays(week, 6)) || task.status === "working")
  );
  const later = tasks.filter((task) => task.status !== "approved" && !thisWeek.includes(task));
  const approved = tasks.filter((task) => task.status === "approved").slice(0, 10);
  const openCount = thisWeek.filter((task) => !["completed", "approved"].includes(task.status)).length;

  return (
    <div className="mx-auto max-w-3xl">
      <p className="section-stamp">MY WEEK · {weekLabel(week).toUpperCase()}</p>
      <h1 className="mt-2 font-display text-2xl font-semibold text-ink-900 sm:text-3xl">
        {openCount === 0 ? "All clear this week 🎉" : `${openCount} thing${openCount === 1 ? "" : "s"} to do this week`}
      </h1>
      <p className="mt-1 text-sm text-text-primary/70">Tap the circle when a task is done. A manager reviews and approves it.</p>

      {goals.length > 0 && (
        <section className="mt-6">
          <p className="section-stamp">WEEKLY GOALS</p>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {goals.map((goal) => {
              const value = goal.auto_metric ? live.get(goal.id) ?? 0 : Number(goal.current_value || 0);
              const target = Number(goal.target_value || 0);
              const percent = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : null;
              return (
                <li key={goal.id} className="rounded-card border border-border bg-surface p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-medium text-ink-900">{goal.title}</p>
                    <p className={`font-display text-xl font-semibold ${percent === 100 ? "text-success" : "text-ink-900"}`}>
                      {value}
                      {target ? <span className="text-sm text-text-primary/50"> / {target}</span> : null}
                    </p>
                  </div>
                  {percent !== null && (
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-border/60">
                      <div className={`h-full ${percent === 100 ? "bg-success" : "bg-brand-700"}`} style={{ width: `${percent}%` }} />
                    </div>
                  )}
                  {goal.auto_metric ? (
                    <p className="mt-2 text-xs text-text-primary/60">Counts automatically from {GOAL_METRIC_LABELS[goal.auto_metric]?.toLowerCase()}.</p>
                  ) : (
                    <form action={updateGoalProgress} className="mt-3 flex items-center gap-2">
                      <input type="hidden" name="id" value={goal.id} />
                      <label htmlFor={`gv-${goal.id}`} className="sr-only">
                        Progress
                      </label>
                      <input
                        id={`gv-${goal.id}`}
                        name="current_value"
                        type="number"
                        min={0}
                        defaultValue={value}
                        className="w-24 rounded-card border border-border bg-canvas-warm px-2 py-1.5 text-base sm:text-sm"
                      />
                      <button type="submit" className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
                        Update
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="mt-8">
        <p className="section-stamp">THIS WEEK</p>
        {thisWeek.length === 0 ? (
          <div className="mt-3 rounded-card border border-dashed border-border p-8 text-center text-sm text-text-primary/70">Nothing planned for this week.</div>
        ) : (
          <ul className="mt-3 space-y-3">
            {thisWeek.map((task) => (
              <TaskCard key={task.id} task={task} today={today} />
            ))}
          </ul>
        )}
      </section>

      {later.length > 0 && (
        <section className="mt-8">
          <p className="section-stamp">LATER / BACKLOG</p>
          <ul className="mt-3 space-y-3">
            {later.map((task) => (
              <TaskCard key={task.id} task={task} today={today} />
            ))}
          </ul>
        </section>
      )}

      {approved.length > 0 && (
        <section className="mt-10">
          <p className="section-stamp">RECENTLY APPROVED</p>
          <ul className="mt-3 space-y-2">
            {approved.map((task) => (
              <li key={task.id} className="flex items-center justify-between gap-3 rounded-card border border-border bg-canvas-warm px-4 py-2.5 text-sm">
                <span className="text-text-primary/70">
                  {TASK_KIND_EMOJI[task.kind] ?? "•"} {task.title}
                </span>
                <span className="text-xs text-text-primary/50">{task.reviewed_at ? new Date(task.reviewed_at).toLocaleDateString("en-IN") : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="mt-10 text-center text-sm">
        <Link href="/staff/calendar" className="text-brand-700 underline">
          See deadlines on the calendar →
        </Link>
      </p>
    </div>
  );
}
