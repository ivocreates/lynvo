"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAudit, requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { approvedTemplates, createBroadcast, resolveAudience, type Audience } from "@/lib/growth/broadcasts";

const UUID = /^[0-9a-f-]{36}$/i;
type Result = { ok: boolean; message: string };

async function touch(contactId: string, values: Record<string, unknown>): Promise<Result> {
  await requirePermission("whatsapp");
  if (!UUID.test(contactId)) return { ok: false, message: "Unknown chat." };
  await createAdminClient().from("wa_contacts").update({ ...values, updated_at: new Date().toISOString() }).eq("id", contactId);
  revalidatePath("/admin/growth/whatsapp");
  return { ok: true, message: "Saved." };
}

/** Assign a chat to a team member (or nobody). */
export async function assignChat(contactId: string, profileId: string | null) {
  if (profileId && !/^[\w-]{1,64}$/.test(profileId)) return { ok: false, message: "Unknown person." };
  return touch(contactId, { assigned_to: profileId || null });
}

/** Open / done, like closing a ticket. A new message from them reopens it. */
export async function setChatStatus(contactId: string, status: "open" | "done") {
  return touch(contactId, { status: status === "done" ? "done" : "open" });
}

export async function setChatTags(contactId: string, tags: string[]) {
  const clean = [...new Set(tags.map((tag) => tag.trim().toLowerCase().replace(/[^a-z0-9 _-]/g, "").slice(0, 24)).filter(Boolean))].slice(0, 12);
  return touch(contactId, { tags: clean });
}

/** Internal note: the customer never sees it. */
export async function setChatNote(contactId: string, note: string) {
  return touch(contactId, { note: note.trim().slice(0, 2000) || null });
}

// ---------------------------------------------------------------- quick replies

const quickReply = z.object({
  id: z.string().regex(UUID).optional(),
  shortcut: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{1,24}$/, "Shortcut: letters, numbers and dashes only"),
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(2000),
});

export async function saveQuickReply(input: z.input<typeof quickReply>): Promise<Result> {
  const actor = await requirePermission("whatsapp");
  const parsed = quickReply.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the fields." };
  const db = createAdminClient();
  const { data: clash } = await db.from("wa_quick_replies").select("id").eq("shortcut", parsed.data.shortcut).maybeSingle();
  if (clash && (clash as { id: string }).id !== parsed.data.id) return { ok: false, message: `/${parsed.data.shortcut} is already used.` };
  const now = new Date().toISOString();
  if (parsed.data.id) await db.from("wa_quick_replies").update({ shortcut: parsed.data.shortcut, title: parsed.data.title, body: parsed.data.body, updated_at: now }).eq("id", parsed.data.id);
  else await db.from("wa_quick_replies").insert({ shortcut: parsed.data.shortcut, title: parsed.data.title, body: parsed.data.body, created_by: actor.id });
  revalidatePath("/admin/growth/whatsapp", "layout");
  return { ok: true, message: "Quick reply saved." };
}

export async function deleteQuickReply(id: string): Promise<Result> {
  await requirePermission("whatsapp");
  if (!UUID.test(id)) return { ok: false, message: "Unknown quick reply." };
  await createAdminClient().from("wa_quick_replies").delete().eq("id", id);
  revalidatePath("/admin/growth/whatsapp", "layout");
  return { ok: true, message: "Deleted." };
}

// ---------------------------------------------------------------- broadcasts

const audienceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("all") }),
  z.object({ kind: z.literal("tag"), value: z.string().min(1).max(24) }),
  z.object({ kind: z.literal("call_list"), value: z.string().regex(UUID) }),
  z.object({ kind: z.literal("lead_status"), value: z.string().min(1).max(40) }),
]);

export async function countAudience(audience: Audience): Promise<{ ok: boolean; count: number; message?: string }> {
  await requirePermission("whatsapp");
  const parsed = audienceSchema.safeParse(audience);
  if (!parsed.success) return { ok: false, count: 0, message: "Pick an audience." };
  return { ok: true, count: (await resolveAudience(parsed.data)).length };
}

export async function startBroadcast(input: { name: string; template: string; language: string; params: string[]; audience: Audience }): Promise<Result> {
  const actor = await requirePermission("whatsapp");
  const audience = audienceSchema.safeParse(input.audience);
  if (!audience.success) return { ok: false, message: "Pick an audience." };
  const templates = await approvedTemplates();
  if (!templates.ok) return { ok: false, message: templates.error };
  const template = templates.data.find((entry) => entry.name === input.template && entry.language === input.language);
  if (!template) return { ok: false, message: "Pick an approved template." };
  const params = input.params.slice(0, template.variables).map((value) => value.trim());
  if (params.length < template.variables || params.some((value) => !value)) return { ok: false, message: `Fill all ${template.variables} template values.` };

  const result = await createBroadcast({ name: input.name.trim() || template.name, template: template.name, language: template.language, params, audience: audience.data, by: actor.id });
  if (!result.ok) return { ok: false, message: result.error };
  await recordAudit("create", "wa_broadcasts", result.id, { total: result.total, template: template.name });
  revalidatePath("/admin/growth/whatsapp/broadcasts");
  return { ok: true, message: `Queued for ${result.total} people. Sending starts within 10 minutes, about 60 every 10 minutes.` };
}

export async function cancelBroadcast(id: string): Promise<Result> {
  await requirePermission("whatsapp");
  if (!UUID.test(id)) return { ok: false, message: "Unknown broadcast." };
  const db = createAdminClient();
  await db.from("wa_broadcasts").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", id);
  await db.from("wa_broadcast_recipients").update({ status: "skipped", error: "Cancelled" }).eq("broadcast_id", id).eq("status", "queued");
  revalidatePath("/admin/growth/whatsapp/broadcasts");
  return { ok: true, message: "Cancelled. Messages already sent stay sent." };
}
