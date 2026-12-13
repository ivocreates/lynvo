"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hasRole, recordAudit, requirePermission, type Profile } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { getDb } from "@/lib/db/cloudflare";
import { MARKER_VALUES, type Marker } from "@/lib/call-lists";

const UUID = /^[0-9a-f-]{36}$/i;
/** Profile ids: UUIDs, but accept any safe id. */
const ID = /^[\w-]{1,64}$/;
const MAX_ROWS = 5000;
type Result = { ok: boolean; message: string; id?: string };

type ListRow = { id: string; name: string; assigned_to: string | null; created_by: string | null; archived: boolean };

/** Managers see every list; everyone else sees lists given to them or made by them. */
async function listFor(profile: Profile, listId: string) {
  if (!UUID.test(listId)) return null;
  const { data } = await createAdminClient().from("call_lists").select("id, name, assigned_to, created_by, archived").eq("id", listId).maybeSingle();
  const list = data as ListRow | null;
  if (!list) return null;
  if (hasRole(profile, "junior_partner") || list.assigned_to === profile.id || list.created_by === profile.id) return list;
  return null;
}

const cell = z.string().max(2000);
const importRow = z.object({
  data: z.record(z.string().max(200), cell),
  name: cell.nullable(),
  company: cell.nullable(),
  phone: cell.nullable(),
  email: cell.nullable(),
  city: cell.nullable(),
});
type ImportRow = z.infer<typeof importRow>;

async function insertRows(listId: string, rows: ImportRow[], offset: number, actorId: string) {
  const db = getDb();
  const sql = `insert into call_list_rows (id, list_id, position, data, name, company, phone, email, city, status, updated_by) values (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)`;
  const trim = (value: string | null, max = 300) => (value ? value.trim().slice(0, max) || null : null);
  for (let start = 0; start < rows.length; start += 100) {
    await db.batch(
      rows.slice(start, start + 100).map((row, index) =>
        db
          .prepare(sql)
          .bind(crypto.randomUUID(), listId, offset + start + index, JSON.stringify(row.data), trim(row.name), trim(row.company), trim(row.phone, 40), trim(row.email, 200)?.toLowerCase() ?? null, trim(row.city), actorId),
      ),
    );
  }
}

/** Step 1 of an import: create the list with the first chunk of rows. */
export async function createCallList(input: { name: string; sourceFile: string; columns: string[]; assignedTo: string | null; rows: ImportRow[] }): Promise<Result> {
  const actor = await requirePermission("call_lists");
  const parsed = z
    .object({
      name: z.string().trim().min(1).max(120),
      sourceFile: z.string().max(200),
      columns: z.array(z.string().max(200)).max(60),
      assignedTo: z.string().regex(ID).nullable(),
      rows: z.array(importRow).min(1).max(1000),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, message: "That file couldn't be imported. Check it has a header row and at most 60 columns." };
  const id = crypto.randomUUID();
  const db = createAdminClient();
  if (parsed.data.assignedTo) {
    const { data: person } = await db.from("profiles").select("id").eq("id", parsed.data.assignedTo).eq("is_active", true).maybeSingle();
    if (!person) return { ok: false, message: "Pick someone on the team to give the list to." };
  }
  await db.from("call_lists").insert({ id, name: parsed.data.name, source_file: parsed.data.sourceFile || null, columns: parsed.data.columns, assigned_to: parsed.data.assignedTo, created_by: actor.id });
  await insertRows(id, parsed.data.rows, 0, actor.id);
  await recordAudit("create", "call_lists", id, { rows: parsed.data.rows.length });
  return { ok: true, message: "List created.", id };
}

/** Step 2..n of an import: add the next chunk of rows. */
export async function appendCallListRows(listId: string, offset: number, rows: ImportRow[]): Promise<Result> {
  const actor = await requirePermission("call_lists");
  const list = await listFor(actor, listId);
  if (!list) return { ok: false, message: "Unknown list." };
  const parsed = z.array(importRow).max(1000).safeParse(rows);
  if (!parsed.success || offset < 0 || offset + parsed.data.length > MAX_ROWS) return { ok: false, message: `Lists are limited to ${MAX_ROWS} rows.` };
  await insertRows(listId, parsed.data, offset, actor.id);
  return { ok: true, message: "Added." };
}

export async function finishImport(listId: string) {
  await requirePermission("call_lists");
  revalidatePath("/admin/growth/lists");
  revalidatePath(`/admin/growth/lists/${listId}`);
}

// ---------------------------------------------------------------- working the list

const rowUpdate = z.object({
  status: z.enum(MARKER_VALUES as [Marker, ...Marker[]]).optional(),
  note: z.string().max(2000).nullable().optional(),
  follow_up_on: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});

export async function updateCallRow(rowId: string, patch: z.input<typeof rowUpdate>): Promise<Result> {
  const actor = await requirePermission("call_lists");
  const parsed = rowUpdate.safeParse(patch);
  if (!UUID.test(rowId) || !parsed.success) return { ok: false, message: "Couldn't save that." };
  const db = createAdminClient();
  const { data } = await db.from("call_list_rows").select("id, list_id, status").eq("id", rowId).maybeSingle();
  const row = data as { id: string; list_id: string; status: string } | null;
  if (!row || !(await listFor(actor, row.list_id))) return { ok: false, message: "Unknown row." };
  const values: Record<string, unknown> = { ...parsed.data, updated_by: actor.id, updated_at: new Date().toISOString() };
  // A row already turned into a lead keeps its "Added to CRM" marker.
  if (row.status === "converted" && parsed.data.status && parsed.data.status !== "converted") delete values.status;
  if (parsed.data.status === "follow_up" && parsed.data.follow_up_on === undefined) {
    const tomorrow = new Date(Date.now() + 86_400_000 + 330 * 60_000);
    values.follow_up_on = tomorrow.toISOString().slice(0, 10);
  }
  await db.from("call_list_rows").update(values).eq("id", rowId);
  await db.from("call_lists").update({ updated_at: new Date().toISOString() }).eq("id", row.list_id);
  return { ok: true, message: "Saved." };
}

/** Turn a row into a CRM lead (or link it to one that already has the same phone). */
export async function convertCallRow(rowId: string, site: "studio" | "tech" = "studio"): Promise<Result> {
  const actor = await requirePermission("call_lists");
  if (!UUID.test(rowId)) return { ok: false, message: "Unknown row." };
  const db = createAdminClient();
  const { data } = await db.from("call_list_rows").select("*").eq("id", rowId).maybeSingle();
  const row = data as { id: string; list_id: string; name: string | null; company: string | null; phone: string | null; email: string | null; city: string | null; note: string | null; data: Record<string, string>; lead_id: string | null; status: string } | null;
  if (!row) return { ok: false, message: "Unknown row." };
  const list = await listFor(actor, row.list_id);
  if (!list) return { ok: false, message: "Unknown row." };
  if (row.lead_id) return { ok: true, message: "Already in the CRM.", id: row.lead_id };

  const digits = (row.phone ?? "").replace(/\D/g, "").slice(-10);
  let leadId: string | null = null;
  if (digits.length === 10) {
    const { data: existing } = await db.from("crm_leads").select("id, phone").ilike("phone", `%${digits.slice(-4)}%`).limit(50);
    const match = ((existing ?? []) as { id: string; phone: string | null }[]).find((lead) => String(lead.phone ?? "").replace(/\D/g, "").slice(-10) === digits);
    leadId = match?.id ?? null;
  }
  if (!leadId) {
    leadId = crypto.randomUUID();
    const extra = Object.entries(row.data ?? {})
      .filter(([, value]) => value && String(value).trim())
      .slice(0, 25)
      .map(([key, value]) => `${key}: ${String(value).slice(0, 200)}`)
      .join("\n");
    const email = row.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email) ? row.email : null;
    const { error } = await db.from("crm_leads").insert({
      id: leadId,
      company: (row.company || row.name || row.phone || "Unnamed").slice(0, 200),
      contact_name: row.company ? row.name : null,
      phone: row.phone,
      email,
      email_status: email ? "risky" : null,
      city: row.city,
      notes: row.note,
      research_notes: `From call list “${list.name}”.\n${extra}`.slice(0, 4000),
      status: "follow_up",
      priority: row.status === "interested" ? "high" : "medium",
      source: "call_list",
      site,
      owner_id: list.assigned_to ?? actor.id,
      created_by: actor.id,
    });
    if (error) return { ok: false, message: "Couldn't create the lead. Try again." };
  }
  await db.from("call_list_rows").update({ lead_id: leadId, status: "converted", updated_by: actor.id, updated_at: new Date().toISOString() }).eq("id", rowId);
  await recordAudit("create", "crm_leads", leadId, { via: "call_list", list: list.id });
  revalidatePath("/admin/crm/leads");
  return { ok: true, message: "Added to the CRM.", id: leadId };
}

export async function assignCallList(listId: string, userId: string | null): Promise<Result> {
  const actor = await requirePermission("call_lists");
  const list = await listFor(actor, listId);
  if (!list) return { ok: false, message: "Unknown list." };
  if (userId && !ID.test(userId)) return { ok: false, message: "Unknown person." };
  await createAdminClient().from("call_lists").update({ assigned_to: userId, updated_at: new Date().toISOString() }).eq("id", listId);
  revalidatePath("/admin/growth/lists");
  revalidatePath(`/admin/growth/lists/${listId}`);
  return { ok: true, message: "Assigned." };
}

export async function renameCallList(listId: string, name: string): Promise<Result> {
  const actor = await requirePermission("call_lists");
  const list = await listFor(actor, listId);
  const clean = name.trim().slice(0, 120);
  if (!list || !clean) return { ok: false, message: "Unknown list." };
  await createAdminClient().from("call_lists").update({ name: clean, updated_at: new Date().toISOString() }).eq("id", listId);
  revalidatePath(`/admin/growth/lists/${listId}`);
  return { ok: true, message: "Renamed." };
}

export async function archiveCallList(listId: string, archived: boolean): Promise<Result> {
  const actor = await requirePermission("call_lists");
  const list = await listFor(actor, listId);
  if (!list) return { ok: false, message: "Unknown list." };
  await createAdminClient().from("call_lists").update({ archived, updated_at: new Date().toISOString() }).eq("id", listId);
  revalidatePath("/admin/growth/lists");
  return { ok: true, message: archived ? "Archived." : "Restored." };
}

export async function deleteCallList(listId: string): Promise<Result> {
  const actor = await requirePermission("call_lists");
  const list = await listFor(actor, listId);
  if (!list) return { ok: false, message: "Unknown list." };
  if (!hasRole(actor, "junior_partner") && list.created_by !== actor.id) return { ok: false, message: "Only the person who imported it or a manager can delete a list." };
  await getDb().prepare("delete from call_list_rows where list_id = ?").bind(listId).run();
  await createAdminClient().from("call_lists").delete().eq("id", listId);
  await recordAudit("delete", "call_lists", listId, { name: list.name });
  revalidatePath("/admin/growth/lists");
  return { ok: true, message: "Deleted." };
}
