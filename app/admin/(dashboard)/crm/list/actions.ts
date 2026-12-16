"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/db/server";
import { requirePermission } from "@/lib/auth";
import { addDays, todayIso } from "@/lib/admin/billing";
import { LEAD_STATUSES } from "@/lib/crm";
import { LIST_MARKERS, type ListMarker } from "@/lib/call-list-markers";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type MarkResult =
  | { ok: true; status: string; next_follow_up: string | null; last_contacted_at: string | null; owner_id: string | null; note: string | null }
  | { ok: false; message: string };

/**
 * One tap on the call list: sets the lead's stage and follow-up date, logs it
 * on the lead's timeline (with the optional note) and claims unowned leads
 * for whoever marked them.
 */
export async function markLead(input: { id: string; marker: ListMarker; date?: string | null; note?: string | null }): Promise<MarkResult> {
  const actor = await requirePermission("crm");
  const marker = LIST_MARKERS.find((entry) => entry.value === input.marker);
  if (!UUID.test(input.id) || !marker) return { ok: false, message: "That lead or marker is not valid." };

  const db = createClient();
  const { data } = await db.from("crm_leads").select("id, status, owner_id, archived_at").eq("id", input.id).maybeSingle();
  const lead = data as { id: string; status: string; owner_id: string | null; archived_at: string | null } | null;
  if (!lead) return { ok: false, message: "That lead no longer exists." };

  const today = todayIso();
  const picked = input.date && DATE.test(input.date) && input.date >= today ? input.date : null;
  const followUp = marker.followUpDays === null ? null : picked ?? (marker.followUpDays > 0 ? addDays(today, marker.followUpDays) : null);
  const note = input.note?.trim().slice(0, 2000) || null;
  const now = new Date().toISOString();

  // "No answer" keeps the stage, except a lead nobody had reached yet now has a callback date.
  const kept = ["won", "lost"].includes(lead.status) ? "contacted" : ["new", "researching"].includes(lead.status) ? "follow_up" : lead.status;
  const status = marker.status ?? kept;
  const updates: Record<string, unknown> = { status, next_follow_up: followUp, updated_at: now };
  if (marker.isCall) updates.last_contacted_at = now;
  if (marker.value === "not_interested") updates.lost_reason = note?.slice(0, 300) ?? "Not interested";
  if (!lead.owner_id) updates.owner_id = actor.id;

  // Log first: the activity hook (lib/db/hooks.ts) recalculates stage and follow-up,
  // and the marker the person tapped must win, so the lead is updated after it.
  const { error: logError } = await db.from("crm_activities").insert({
    lead_id: lead.id,
    kind: marker.isCall ? "call" : "status",
    outcome: marker.outcome,
    summary: [`Marked "${marker.label}"${followUp ? `, follow up on ${followUp}` : ""}`, note].filter(Boolean).join("\n\n"),
    follow_up_on: followUp,
    created_by: actor.id,
  });
  const { error } = await db.from("crm_leads").update(updates).eq("id", lead.id);
  if (error || logError) return { ok: false, message: "Could not save that. Try again." };

  revalidatePath("/admin/crm");
  revalidatePath("/admin/crm/leads");
  revalidatePath(`/admin/crm/leads/${lead.id}`);
  return {
    ok: true,
    status,
    next_follow_up: followUp,
    last_contacted_at: marker.isCall ? now : null,
    owner_id: (updates.owner_id as string | undefined) ?? lead.owner_id,
    note,
  };
}

/** Undo: puts the stage and follow-up date back as they were before the last tap. */
export async function restoreLead(input: { id: string; status: string; next_follow_up: string | null }): Promise<{ ok: boolean }> {
  const actor = await requirePermission("crm");
  if (!UUID.test(input.id) || !LEAD_STATUSES.some((entry) => entry.value === input.status)) return { ok: false };
  const followUp = input.next_follow_up && DATE.test(input.next_follow_up) ? input.next_follow_up : null;
  const db = createClient();
  await db.from("crm_activities").insert({ lead_id: input.id, kind: "status", summary: "Undid the last marker", created_by: actor.id });
  const { error } = await db.from("crm_leads").update({ status: input.status, next_follow_up: followUp, updated_at: new Date().toISOString() }).eq("id", input.id);
  if (!error) {
    revalidatePath("/admin/crm");
    revalidatePath("/admin/crm/leads");
  }
  return { ok: !error };
}
