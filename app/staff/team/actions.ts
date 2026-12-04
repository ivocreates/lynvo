"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/db/server";
import { recordAudit, requireManager } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/env";
import { GOAL_METRIC_VALUES, TASK_KIND_VALUES, addDays, isIsoDate, weekStart } from "@/lib/company";
import { TASK_PRIORITIES } from "@/lib/team";

const uuid = z.string().uuid();
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || null);

const taskSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: optionalText(4000),
  assignee_id: uuid,
  kind: z.enum(TASK_KIND_VALUES as [string, ...string[]]).catch("task"),
  priority: z.enum(TASK_PRIORITIES as [string, ...string[]]).catch("normal"),
  due_date: z.string().optional().transform((value) => (isIsoDate(value) ? value : null)),
  week_of: z.string().optional().transform((value) => (isIsoDate(value) ? weekStart(value) : null)),
  link: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((value) => (value && /^https?:\/\//i.test(value) ? value : null)),
});

function refresh() {
  revalidatePath("/staff/team");
  revalidatePath("/staff/tasks");
  revalidatePath("/staff");
  revalidatePath("/admin/tasks");
}

/** Notifies the assignee by email; failures are ignored (the task is still created). */
async function notify(assigneeId: string, subject: string, text: string) {
  const db = createClient();
  const { data } = await db.from("profiles").select("email").eq("id", assigneeId).maybeSingle();
  const email = (data as { email?: string } | null)?.email;
  if (email) await sendEmail({ to: email, subject, text });
}

export async function createWeekTask(formData: FormData) {
  const actor = await requireManager();
  const parsed = taskSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;

  const db = createClient();
  const { data } = await db
    .from("staff_tasks")
    .insert({ ...parsed.data, status: "todo", created_by: actor.id })
    .select("id")
    .maybeSingle();
  if (data) await recordAudit("create", "staff_tasks", (data as { id: string }).id, { title: parsed.data.title, assignee: parsed.data.assignee_id });

  if (formData.get("notify") === "1") {
    await notify(
      parsed.data.assignee_id,
      `New task: ${parsed.data.title}`,
      `${actor.display_name ?? "Your manager"} assigned you a task${parsed.data.due_date ? ` due ${parsed.data.due_date}` : ""}:\n\n${parsed.data.title}\n${parsed.data.description ?? ""}\n\nOpen your tasks: ${getAppUrl()}/staff/tasks`
    );
  }
  refresh();
}

const goalSchema = z.object({
  title: z.string().trim().min(2).max(200),
  owner_id: uuid,
  auto_metric: z
    .string()
    .optional()
    .transform((value) => (value && (GOAL_METRIC_VALUES as string[]).includes(value) ? value : null)),
  target_value: z.coerce.number().min(0).max(1_000_000).optional().catch(undefined),
  metric: optionalText(120),
  week_of: z.string().optional().transform((value) => (isIsoDate(value) ? weekStart(value) : weekStart())),
});

export async function createWeekGoal(formData: FormData) {
  const actor = await requireManager();
  const parsed = goalSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;

  const { week_of, ...goal } = parsed.data;
  const db = createClient();
  await db.from("staff_goals").insert({
    ...goal,
    target_value: goal.target_value ?? null,
    period: "week",
    week_of,
    due_date: addDays(week_of, 6),
    status: "active",
    created_by: actor.id,
  });
  refresh();
}

/** Repeats last week's goals (titles, targets, owners) for the chosen week. */
export async function copyLastWeekGoals(formData: FormData) {
  const actor = await requireManager();
  const week = String(formData.get("week_of") ?? "");
  if (!isIsoDate(week)) return;
  const previous = addDays(weekStart(week), -7);

  const db = createClient();
  const [{ data: last }, { data: current }] = await Promise.all([
    db.from("staff_goals").select("*").eq("week_of", previous),
    db.from("staff_goals").select("title, owner_id").eq("week_of", weekStart(week)),
  ]);
  const existing = new Set(((current ?? []) as { title: string; owner_id: string | null }[]).map((goal) => `${goal.owner_id}|${goal.title}`));
  const rows = ((last ?? []) as Record<string, any>[])
    .filter((goal) => !existing.has(`${goal.owner_id}|${goal.title}`))
    .map((goal) => ({
      title: goal.title,
      description: goal.description,
      owner_id: goal.owner_id,
      metric: goal.metric,
      auto_metric: goal.auto_metric,
      target_value: goal.target_value,
      period: "week",
      week_of: weekStart(week),
      due_date: addDays(weekStart(week), 6),
      status: "active",
      created_by: actor.id,
    }));
  if (rows.length) await db.from("staff_goals").insert(rows);
  refresh();
}

/** Moves unfinished tasks from last week into this week. */
export async function carryOverTasks(formData: FormData) {
  await requireManager();
  const week = String(formData.get("week_of") ?? "");
  if (!isIsoDate(week)) return;
  const db = createClient();
  await db
    .from("staff_tasks")
    .update({ week_of: weekStart(week) })
    .eq("week_of", addDays(weekStart(week), -7))
    .in("status", ["todo", "working", "blocked"]);
  refresh();
}

export async function removeWeekItem(formData: FormData) {
  await requireManager();
  const id = String(formData.get("id") ?? "");
  const table = formData.get("type") === "goal" ? "staff_goals" : "staff_tasks";
  if (!uuid.safeParse(id).success) return;
  const db = createClient();
  await db.from(table).delete().eq("id", id);
  await recordAudit("delete", table, id);
  refresh();
}

export async function approveTask(formData: FormData) {
  const actor = await requireManager();
  const id = String(formData.get("id") ?? "");
  const status = formData.get("status") === "working" ? "working" : "approved";
  if (!uuid.safeParse(id).success) return;
  const db = createClient();
  await db
    .from("staff_tasks")
    .update({
      status,
      reviewed_at: new Date().toISOString(),
      reviewed_by: actor.id,
      review_note: String(formData.get("review_note") ?? "").trim().slice(0, 1000) || null,
    })
    .eq("id", id);
  refresh();
}
