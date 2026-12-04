import "server-only";

import { cache } from "react";
import { createAdminClient } from "@/lib/db/server";
import type { Profile } from "@/lib/auth";
import { addDays, type GoalMetric, type Workspace } from "@/lib/company";
import { istToIso } from "@/lib/calendar";

/** The person's job role and the workspace layout it selects. */
export const getWorkspace = cache(async (profile: Profile): Promise<{ jobRole: { key: string; label: string } | null; workspace: Workspace }> => {
  const system = createAdminClient();
  const { data: me } = await system.from("profiles").select("job_role").eq("id", profile.id).maybeSingle();
  const key = (me as { job_role?: string | null } | null)?.job_role ?? null;
  if (!key) return { jobRole: null, workspace: "general" };
  const { data: role } = await system.from("job_roles").select("key, label, workspace").eq("key", key).maybeSingle();
  if (!role) return { jobRole: null, workspace: "general" };
  return { jobRole: { key: String(role.key), label: String(role.label) }, workspace: String(role.workspace) as Workspace };
});

type GoalRow = { id: string; owner_id: string | null; auto_metric: string | null; week_of: string | null; due_date: string | null; created_at?: string };

/**
 * Live values for goals that count themselves. A weekly goal counts its own
 * week (Monday–Sunday); other goals count from creation to their due date.
 * Counts are aggregate numbers, so this runs with the system client after the
 * page has checked who may see the goal.
 */
export async function autoGoalValues(goals: GoalRow[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  const system = createAdminClient();

  await Promise.all(
    goals
      .filter((goal) => goal.auto_metric && goal.owner_id)
      .map(async (goal) => {
        const from = goal.week_of ?? (goal.created_at ?? new Date().toISOString()).slice(0, 10);
        const to = goal.week_of ? addDays(goal.week_of, 7) : goal.due_date ? addDays(goal.due_date, 1) : addDays(new Date().toISOString().slice(0, 10), 1);
        const owner = goal.owner_id as string;
        const range = <Q extends { gte: (c: string, v: unknown) => Q; lt: (c: string, v: unknown) => Q }>(query: Q, column: string) =>
          query.gte(column, istToIso(from)).lt(column, istToIso(to));
        let count = 0;

        switch (goal.auto_metric as GoalMetric) {
          case "leads_added": {
            const { count: total } = await range(system.from("crm_leads").select("id", { count: "exact", head: true }).eq("created_by", owner), "created_at");
            count = total ?? 0;
            break;
          }
          case "calls_logged": {
            const { count: total } = await range(
              system.from("crm_activities").select("id", { count: "exact", head: true }).eq("created_by", owner).in("kind", ["call", "whatsapp", "email", "visit"]),
              "occurred_at"
            );
            count = total ?? 0;
            break;
          }
          case "meetings_booked": {
            const { count: total } = await range(
              system.from("crm_activities").select("id", { count: "exact", head: true }).eq("created_by", owner).eq("outcome", "meeting_booked"),
              "occurred_at"
            );
            count = total ?? 0;
            break;
          }
          case "leads_won": {
            const { count: total } = await range(
              system.from("crm_leads").select("id", { count: "exact", head: true }).eq("owner_id", owner).eq("status", "won"),
              "updated_at"
            );
            count = total ?? 0;
            break;
          }
          case "tasks_done": {
            const { count: total } = await range(
              system.from("staff_tasks").select("id", { count: "exact", head: true }).eq("assignee_id", owner).in("status", ["completed", "approved"]),
              "completed_at"
            );
            count = total ?? 0;
            break;
          }
        }
        result.set(goal.id, count);
      })
  );
  return result;
}
