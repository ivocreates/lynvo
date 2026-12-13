"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hasRole, recordAudit, requireAdmin, requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { getDb } from "@/lib/db/cloudflare";
import { LEAD_SOURCES, LEAD_STATUSES, OPEN_STATUSES } from "@/lib/crm";
import { guessCountry, mergeLeads, rebuildLeadKeys, saveLead } from "@/lib/lead-dedupe";
import { applyLeadFilters, readLeadFilters } from "@/lib/lead-filters";

const ID = /^[\w-]{1,64}$/;
type Result = { ok: boolean; message: string };

function revalidateLeads() {
  revalidatePath("/admin/crm");
  revalidatePath("/admin/crm/leads");
  revalidatePath("/admin/crm/data");
}

const patchSchema = z.object({
  status: z.enum(LEAD_STATUSES.map((entry) => entry.value) as [string, ...string[]]).optional(),
  priority: z.enum(["high", "medium", "low"]).optional(),
  owner_id: z.string().regex(ID).nullable().optional(),
  next_follow_up: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export async function bulkUpdateLeads(ids: string[], patch: z.input<typeof patchSchema>): Promise<Result> {
  await requirePermission("crm");
  const parsed = patchSchema.safeParse(patch);
  const clean = ids.filter((id) => ID.test(id)).slice(0, 1000);
  if (!parsed.success || !clean.length || !Object.keys(parsed.data).length) return { ok: false, message: "Nothing to change." };
  await createAdminClient().from("crm_leads").update({ ...parsed.data, updated_at: new Date().toISOString() }).in("id", clean);
  await recordAudit("bulk_update", "crm_leads", null, { count: clean.length, ...parsed.data });
  revalidateLeads();
  return { ok: true, message: `Updated ${clean.length} lead${clean.length === 1 ? "" : "s"}.` };
}

export async function bulkDeleteLeads(ids: string[]): Promise<Result> {
  await requireAdmin();
  const clean = ids.filter((id) => ID.test(id)).slice(0, 1000);
  if (!clean.length) return { ok: false, message: "Nothing selected." };
  const db = getDb();
  for (let index = 0; index < clean.length; index += 90) {
    const chunk = clean.slice(index, index + 90);
    await db.prepare(`delete from crm_leads where id in (${chunk.map(() => "?").join(",")})`).bind(...chunk).run();
  }
  await recordAudit("bulk_delete", "crm_leads", null, { count: clean.length });
  revalidateLeads();
  return { ok: true, message: `Deleted ${clean.length} lead${clean.length === 1 ? "" : "s"}.` };
}

// ---------------------------------------------------------------- import from Excel / CSV

const cell = z.string().max(4000).nullable().optional();
const importRow = z.object({
  company: z.string().max(200),
  contact_name: cell,
  designation: cell,
  phone: cell,
  email: cell,
  website: cell,
  city: cell,
  country: cell,
  industry: cell,
  priority: cell,
  notes: cell,
});
export type ImportRow = z.infer<typeof importRow>;
export type ImportReport = { ok: boolean; message: string; created: number; merged: { company: string; matchedOn: string }[]; failed: number };

export async function importLeadRows(rows: ImportRow[], options: { source: string; site: string; owner: string | null }): Promise<ImportReport> {
  const actor = await requirePermission("crm");
  const parsed = z.array(importRow).max(500).safeParse(rows);
  if (!parsed.success) return { ok: false, message: "Those rows couldn't be read. Check the column mapping.", created: 0, merged: [], failed: 0 };
  const source = LEAD_SOURCES.some((entry) => entry.value === options.source) ? options.source : "other";
  const site = options.site === "tech" ? "tech" : "studio";
  const owner = options.owner && ID.test(options.owner) ? options.owner : actor.id;
  const email = (value: string | null | undefined) => (value ?? "").match(/[^@\s,;/]+@[^@\s,;/]+\.[^@\s,;/]+/)?.[0]?.toLowerCase() ?? null;
  const priority = (value: string | null | undefined) => {
    const text = String(value ?? "").trim().toLowerCase();
    if (/^(a|high|hot|1)$/.test(text)) return "high";
    if (/^(c|low|cold|3)$/.test(text)) return "low";
    return "medium";
  };

  let created = 0;
  let failed = 0;
  const merged: ImportReport["merged"] = [];
  for (const row of parsed.data) {
    const company = (row.company || row.contact_name || "").trim();
    if (company.length < 2) {
      failed += 1;
      continue;
    }
    const result = await saveLead({
      company: company.slice(0, 200),
      contact_name: row.contact_name?.trim().slice(0, 120) || null,
      designation: row.designation?.trim().slice(0, 120) || null,
      phone: row.phone?.trim().slice(0, 80) || null,
      email: email(row.email),
      website: row.website?.trim().slice(0, 300) || null,
      city: row.city?.trim().slice(0, 160) || null,
      country: row.country?.trim().slice(0, 80) || guessCountry(row.city, row.phone),
      industry: row.industry?.trim().slice(0, 120) || null,
      research_notes: row.notes?.trim().slice(0, 4000) || null,
      priority: priority(row.priority),
      status: "new",
      source,
      site,
      owner_id: owner,
      created_by: actor.id,
    });
    if ("error" in result) failed += 1;
    else if (result.created) {
      created += 1;
      // Rows marked "Skip" in the sheet are kept (so they block duplicates) but archived.
      if (/^(skip|skipped|x|no|archive|archived)$/i.test(String(row.priority ?? "").trim())) {
        await createAdminClient().from("crm_leads").update({ archived_at: new Date().toISOString(), archive_reason: "low" }).eq("id", result.id);
      }
    }
    else merged.push({ company, matchedOn: result.matchedOn ?? "name" });
  }
  await recordAudit("import", "crm_leads", null, { created, merged: merged.length, failed, via: "file" });
  revalidateLeads();
  return {
    ok: created > 0 || merged.length > 0,
    message: `${created} new lead${created === 1 ? "" : "s"} added.${merged.length ? ` ${merged.length} already in the CRM: their record was updated, not copied.` : ""}${failed ? ` ${failed} row${failed === 1 ? "" : "s"} skipped (no business name).` : ""}`,
    created,
    merged,
    failed,
  };
}

// ---------------------------------------------------------------- data & duplicates (admins)

export async function scanDuplicates(): Promise<Result & { groups?: number }> {
  await requireAdmin();
  const result = await rebuildLeadKeys();
  await recordAudit("dedupe_scan", "crm_leads", null, { leads: result.leads, groups: result.groups.length });
  revalidateLeads();
  return { ok: true, message: `Checked ${result.leads} leads: ${result.groups.length} group${result.groups.length === 1 ? "" : "s"} of possible duplicates.`, groups: result.groups.length };
}

export async function mergeLeadGroup(keepId: string, dropIds: string[]): Promise<Result> {
  const actor = await requirePermission("crm");
  if (!hasRole(actor, "junior_partner")) return { ok: false, message: "Ask a partner or admin to merge leads." };
  if (!ID.test(keepId) || !dropIds.every((id) => ID.test(id))) return { ok: false, message: "Unknown leads." };
  const count = await mergeLeads(keepId, dropIds);
  await recordAudit("merge", "crm_leads", keepId, { merged: dropIds });
  revalidateLeads();
  return { ok: true, message: `Merged ${count} duplicate${count === 1 ? "" : "s"} into one lead.` };
}

/** Delete every lead matching the current filters. The admin types DELETE to confirm. */
export async function deleteLeadsMatching(query: string, confirm: string): Promise<Result> {
  const actor = await requireAdmin();
  if (confirm.trim() !== "DELETE") return { ok: false, message: "Type DELETE to confirm." };
  const filters = readLeadFilters(Object.fromEntries(new URLSearchParams(query)));
  const base = createAdminClient().from("crm_leads").select("id").limit(5000);
  const { data } = await applyLeadFilters(base, filters, { me: actor.id, today: new Date().toISOString().slice(0, 10), openStatuses: OPEN_STATUSES });
  const ids = ((data ?? []) as { id: string }[]).map((row) => row.id);
  if (!ids.length) return { ok: false, message: "No leads match these filters." };
  const result = await bulkDeleteLeads(ids);
  await recordAudit("delete_matching", "crm_leads", null, { count: ids.length, query });
  return result;
}

// ---------------------------------------------------------------- archive (hide without deleting)

const REASONS = ["closed", "unreachable", "declined", "low", "other"];

/** Hides leads from every list. They keep blocking duplicates and can be restored. */
export async function archiveLeads(ids: string[], reason: string): Promise<Result> {
  await requirePermission("crm");
  const clean = ids.filter((id) => ID.test(id)).slice(0, 1000);
  if (!clean.length) return { ok: false, message: "Nothing selected." };
  const why = REASONS.includes(reason) ? reason : "other";
  const now = new Date().toISOString();
  // Closed / declined also end the sale, so they stop showing in follow-ups too.
  const patch: Record<string, unknown> = { archived_at: now, archive_reason: why, updated_at: now };
  if (why === "closed" || why === "declined") patch.status = "lost";
  if (why !== "low") patch.next_follow_up = null;
  await createAdminClient().from("crm_leads").update(patch).in("id", clean);
  await recordAudit("archive", "crm_leads", null, { count: clean.length, reason: why });
  revalidateLeads();
  return { ok: true, message: `Archived ${clean.length} lead${clean.length === 1 ? "" : "s"}. Find them under Archived.` };
}

export async function restoreLeads(ids: string[]): Promise<Result> {
  await requirePermission("crm");
  const clean = ids.filter((id) => ID.test(id)).slice(0, 1000);
  if (!clean.length) return { ok: false, message: "Nothing selected." };
  await createAdminClient().from("crm_leads").update({ archived_at: null, archive_reason: null, updated_at: new Date().toISOString() }).in("id", clean);
  await recordAudit("restore", "crm_leads", null, { count: clean.length });
  revalidateLeads();
  return { ok: true, message: `Restored ${clean.length} lead${clean.length === 1 ? "" : "s"}.` };
}

/** "Hide all lost leads" on the Leads page. */
export async function archiveAllLost(): Promise<Result> {
  await requirePermission("crm");
  const { data } = await createAdminClient().from("crm_leads").select("id").eq("status", "lost").is("archived_at", null).limit(1000);
  const ids = ((data ?? []) as { id: string }[]).map((row) => row.id);
  if (!ids.length) return { ok: false, message: "No lost leads to hide." };
  return archiveLeads(ids, "closed");
}

/** One lead, from its page. */
export async function setLeadArchived(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const reason = String(formData.get("reason") ?? "");
  if (reason === "restore") await restoreLeads([id]);
  else await archiveLeads([id], reason);
  revalidatePath(`/admin/crm/leads/${id}`);
}
