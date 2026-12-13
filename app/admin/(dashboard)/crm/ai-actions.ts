"use server";

import { saveLead } from "@/lib/lead-dedupe";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/db/server";
import { recordAudit, requirePermission, type Profile } from "@/lib/auth";
import { AiUnavailable, draftOutreach, extractLeads, parseCallNotes, type ExtractedLead, type OutreachDraft, type ParsedCallEntry } from "@/lib/ai";
import { ACTIVITY_OUTCOMES, LEAD_INTERESTS } from "@/lib/crm";
import { isoToIst, istToIso } from "@/lib/calendar";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOURLY_LIMIT = 60;

/** Keeps AI spend predictable: at most HOURLY_LIMIT assistant calls per person per hour. */
async function withinLimit(actor: Profile) {
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const { count } = await createAdminClient()
    .from("audit_logs")
    .select("id", { count: "exact", head: true })
    .eq("actor_id", actor.id)
    .eq("action", "ai")
    .gte("created_at", since);
  return (count ?? 0) < HOURLY_LIMIT;
}

async function guard(actor: Profile, what: string) {
  if (!(await withinLimit(actor))) throw new AiUnavailable("You've used the assistant a lot this hour. Try again in a little while.");
  await recordAudit("ai", "crm_leads", null, { what });
}

const digits = (phone: string | null | undefined) => String(phone ?? "").replace(/\D/g, "").slice(-10);

// ---------------------------------------------------------------- import

export type ImportPreview = { ok: boolean; message: string; leads: (ExtractedLead & { duplicate: string | null })[]; skipped: string[] };

export async function previewLeadImport(_prev: ImportPreview, formData: FormData): Promise<ImportPreview> {
  const actor = await requirePermission("crm");
  const text = String(formData.get("text") ?? "").trim();
  if (text.length < 5) return { ok: false, message: "Paste a list, a few rows from a spreadsheet, or type the businesses you found.", leads: [], skipped: [] };
  try {
    await guard(actor, "import");
    const result = await extractLeads(text);
    const db = createClient();
    const { data: existing } = await db.from("crm_leads").select("company, phone");
    const phones = new Map(((existing ?? []) as { company: string; phone: string | null }[]).map((row) => [digits(row.phone), row.company]));
    const names = new Set(((existing ?? []) as { company: string }[]).map((row) => row.company.trim().toLowerCase()));
    const leads = result.leads
      .filter((lead) => lead.company.trim().length >= 2)
      .slice(0, 300)
      .map((lead) => {
        const phone = digits(lead.phone);
        const duplicate = phone && phones.has(phone) ? `Same phone as “${phones.get(phone)}”` : names.has(lead.company.trim().toLowerCase()) ? "Already in the CRM" : null;
        return { ...lead, interests: lead.interests.filter((interest) => LEAD_INTERESTS.includes(interest)), duplicate };
      });
    return { ok: true, message: `Found ${leads.length} lead${leads.length === 1 ? "" : "s"}. Untick any you don't want, then save.`, leads, skipped: result.skipped };
  } catch (error) {
    return { ok: false, message: error instanceof AiUnavailable ? error.message : "Something went wrong. Please try again.", leads: [], skipped: [] };
  }
}

const leadInput = z.object({
  company: z.string().trim().min(2).max(200),
  contact_name: z.string().max(120),
  designation: z.string().max(120),
  phone: z.string().max(40),
  email: z.string().max(320),
  website: z.string().max(300),
  city: z.string().max(120),
  industry: z.string().max(120),
  interests: z.array(z.string()).max(20),
  notes: z.string().max(8000),
  priority: z.enum(["high", "medium", "low"]),
  status: z.enum(["new", "researching", "contacted", "follow_up", "meeting", "won", "lost"]),
});

export async function saveImportedLeads(payload: string, options: { site: "studio" | "tech"; source: string }) {
  const actor = await requirePermission("crm");
  let rows: z.infer<typeof leadInput>[];
  try {
    rows = z.array(leadInput).max(300).parse(JSON.parse(payload));
  } catch {
    return { ok: false, message: "That list couldn't be saved. Preview it again." };
  }
  if (rows.length === 0) return { ok: false, message: "Nothing selected." };
  let created = 0;
  let merged = 0;
  for (const row of rows) {
    const result = await saveLead({
      company: row.company,
      contact_name: row.contact_name || null,
      designation: row.designation || null,
      phone: row.phone || null,
      email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email) ? row.email : null,
      website: row.website || null,
      city: row.city || null,
      industry: row.industry || null,
      interests: row.interests.filter((interest) => LEAD_INTERESTS.includes(interest)),
      research_notes: row.notes || null,
      priority: row.priority,
      status: row.status,
      source: ["google_maps", "instagram", "linkedin", "justdial", "facebook", "ai_import", "referral", "other"].includes(options.source) ? options.source : "ai_import",
      site: options.site === "tech" ? "tech" : "studio",
      owner_id: actor.id,
      created_by: actor.id,
    });
    if ("error" in result) continue;
    if (result.created) created += 1;
    else merged += 1;
  }
  if (!created && !merged) return { ok: false, message: "Saving failed. Please try again." };
  await recordAudit("import", "crm_leads", null, { imported: created, merged, via: "ai" });
  revalidatePath("/admin/crm");
  revalidatePath("/admin/crm/leads");
  return {
    ok: true,
    message: `Saved ${created} new lead${created === 1 ? "" : "s"}${merged ? `; ${merged} already in the CRM were updated instead of duplicated` : ""}.`,
  };
}

// ---------------------------------------------------------------- call logging

export type CallPreview = { ok: boolean; message: string; entries: (ParsedCallEntry & { matched: string | null })[] };

export async function previewCallLog(_prev: CallPreview, formData: FormData): Promise<CallPreview> {
  const actor = await requirePermission("crm");
  const text = String(formData.get("text") ?? "").trim();
  if (text.length < 5) return { ok: false, message: "Type or paste what happened on your calls, e.g. “Sharma Bakery – owner interested, call back Friday 4pm”.", entries: [] };
  try {
    await guard(actor, "calls");
    const db = createClient();
    const { data: leadRows } = await db.from("crm_leads").select("id, company, phone").not("status", "in", "(lost)").order("updated_at", { ascending: false }).limit(400);
    const known = (leadRows ?? []) as { id: string; company: string; phone: string | null }[];
    const result = await parseCallNotes(text, known, isoToIst(new Date().toISOString()).date);
    const byId = new Map(known.map((lead) => [lead.id, lead.company]));
    const byPhone = new Map(known.map((lead) => [digits(lead.phone), lead]));
    const entries = result.entries.slice(0, 100).map((entry) => {
      // Trust only ids we gave the model; fall back to an exact phone match.
      let leadId = UUID.test(entry.lead_id) && byId.has(entry.lead_id) ? entry.lead_id : "";
      if (!leadId && digits(entry.phone) && byPhone.has(digits(entry.phone))) leadId = byPhone.get(digits(entry.phone))!.id;
      return { ...entry, lead_id: leadId, matched: leadId ? byId.get(leadId) ?? null : null };
    });
    return { ok: true, message: `Read ${entries.length} call${entries.length === 1 ? "" : "s"}. Check each one, then save.`, entries };
  } catch (error) {
    return { ok: false, message: error instanceof AiUnavailable ? error.message : "Something went wrong. Please try again.", entries: [] };
  }
}

const outcomeValues = ACTIVITY_OUTCOMES.map((outcome) => outcome.value) as [string, ...string[]];
const callInput = z.object({
  lead_id: z.string(),
  company: z.string().trim().min(1).max(200),
  phone: z.string().max(40),
  kind: z.enum(["call", "whatsapp", "email", "meeting", "visit", "note"]),
  outcome: z.enum(outcomeValues),
  summary: z.string().max(4000),
  follow_up_on: z.string().max(10),
  new_status: z.enum(["", "contacted", "follow_up", "meeting", "proposal", "won", "lost"]),
  lost_reason: z.string().max(300),
  meeting_at: z.string().max(20),
  create: z.boolean().optional(),
});

export async function saveCallLog(payload: string) {
  const actor = await requirePermission("crm");
  let rows: z.infer<typeof callInput>[];
  try {
    rows = z.array(callInput).max(100).parse(JSON.parse(payload));
  } catch {
    return { ok: false, message: "That log couldn't be saved. Preview it again." };
  }
  const db = createClient();
  let saved = 0;
  let created = 0;
  for (const row of rows) {
    let leadId = UUID.test(row.lead_id) ? row.lead_id : "";
    if (!leadId) {
      if (!row.create) continue;
      const result = await saveLead({ company: row.company, phone: row.phone || null, source: "cold_call", owner_id: actor.id, created_by: actor.id });
      if ("error" in result) continue;
      leadId = result.id;
      if (result.created) created += 1;
    }
    const followUp = /^\d{4}-\d{2}-\d{2}$/.test(row.follow_up_on) ? row.follow_up_on : null;
    const { error } = await db.from("crm_activities").insert({
      lead_id: leadId,
      kind: row.kind,
      outcome: row.outcome,
      summary: row.summary || null,
      follow_up_on: followUp,
      created_by: actor.id,
    });
    if (error) continue;
    saved += 1;

    const updates: Record<string, unknown> = {};
    if (row.new_status) updates.status = row.new_status;
    if (row.new_status === "lost" || row.outcome === "not_interested" || row.outcome === "wrong_number") {
      updates.status = "lost";
      updates.lost_reason = row.lost_reason || (row.outcome === "wrong_number" ? "Wrong number" : "Not interested");
      updates.next_follow_up = null;
    }
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(row.meeting_at)) {
      updates.meeting_at = istToIso(row.meeting_at.slice(0, 10), row.meeting_at.slice(11, 16));
      updates.status = "meeting";
    }
    if (Object.keys(updates).length) await db.from("crm_leads").update(updates).eq("id", leadId);
  }
  revalidatePath("/admin/crm");
  revalidatePath("/admin/crm/leads");
  revalidatePath("/admin/crm/today");
  return { ok: saved > 0, message: saved ? `Logged ${saved} call${saved === 1 ? "" : "s"}${created ? ` (${created} new lead${created === 1 ? "" : "s"} added)` : ""}.` : "Nothing was saved. Match each call to a lead or tick “add as new lead”." };
}

// ---------------------------------------------------------------- outreach drafts

export type DraftState = { ok: boolean; message: string; draft: OutreachDraft | null; channel: string };

export async function draftLeadMessage(_prev: DraftState, formData: FormData): Promise<DraftState> {
  const actor = await requirePermission("crm");
  const id = String(formData.get("lead_id") ?? "");
  const channelRaw = String(formData.get("channel") ?? "email");
  const channel = (["email", "whatsapp", "call_script"].includes(channelRaw) ? channelRaw : "email") as "email" | "whatsapp" | "call_script";
  if (!UUID.test(id)) return { ok: false, message: "Lead not found.", draft: null, channel };
  try {
    await guard(actor, `draft:${channel}`);
    const db = createClient();
    const { data: lead } = await db.from("crm_leads").select("company, contact_name, industry, city, country, website, interests, notes, research_notes").eq("id", id).maybeSingle();
    if (!lead) return { ok: false, message: "Lead not found.", draft: null, channel };
    const draft = await draftOutreach({
      channel,
      goal: String(formData.get("goal") ?? "").trim().slice(0, 500),
      sender: actor.display_name ?? "the LYNVO team",
      lead: {
        company: String(lead.company),
        contact_name: lead.contact_name as string | null,
        industry: lead.industry as string | null,
        city: lead.city as string | null,
        country: lead.country as string | null,
        website: lead.website as string | null,
        interests: Array.isArray(lead.interests) ? (lead.interests as string[]) : [],
        notes: lead.notes as string | null,
        research_notes: lead.research_notes as string | null,
      },
    });
    return { ok: true, message: "Draft ready. Edit it before sending.", draft, channel };
  } catch (error) {
    return { ok: false, message: error instanceof AiUnavailable ? error.message : "Something went wrong. Please try again.", draft: null, channel };
  }
}
