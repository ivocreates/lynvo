import "server-only";

import { createAdminClient } from "@/lib/db/server";
import { getDb } from "@/lib/db/cloudflare";

/**
 * One record per business or person. Every phone, email, website domain and
 * "business name + town" of a lead is registered in lead_keys (migration 0013).
 * A key belongs to exactly one lead, so whatever adds a lead (the form, Excel
 * import, AI import, lead finder, call lists, WhatsApp, the phone line) goes
 * through saveLead() and lands on the existing record instead of a copy.
 * More projects for the same business are fine: they're deals / client
 * projects on that one record.
 */

export type LeadInput = {
  company: string;
  contact_name?: string | null;
  designation?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  social_url?: string | null;
  city?: string | null;
  country?: string | null;
  industry?: string | null;
  notes?: string | null;
  research_notes?: string | null;
  [column: string]: unknown;
};
export type LeadKey = { key: string; kind: "phone" | "email" | "domain" | "name" };

/** Addresses anyone can sign up for: their domain says nothing about the business. */
const FREE_MAIL = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.co.uk", "yahoo.in", "hotmail.com", "hotmail.co.uk", "outlook.com",
  "live.com", "live.in", "msn.com", "icloud.com", "me.com", "aol.com", "rediffmail.com", "protonmail.com", "proton.me", "zoho.com",
  "ymail.com", "btinternet.com", "sky.com", "gmx.com", "mail.com",
]);
/** Shared hosts: a page on them isn't the business's own domain. */
const SHARED_HOSTS = /(^|\.)(facebook\.com|fb\.com|instagram\.com|google\.com|goo\.gl|g\.page|business\.site|wixsite\.com|wordpress\.com|blogspot\.com|linktr\.ee|justdial\.com|indiamart\.com|sulekha\.com|tripadvisor\.[a-z.]+|booking\.com|airbnb\.[a-z.]+|youtube\.com|linkedin\.com|x\.com|twitter\.com|wa\.me|whatsapp\.com|checkatrade\.com|which\.co\.uk|yell\.com|trustpilot\.com|bark\.com|zomato\.com|swiggy\.com|godaddysites\.com|square\.site|carrd\.co|webflow\.io|netlify\.app|vercel\.app)$/i;

const SUFFIXES = /\b(the|ltd|limited|llp|llc|pvt|private|plc|inc|co|company|and|services?|solutions?|enterprises?)\b/g;

export function normaliseName(value: string | null | undefined) {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(SUFFIXES, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Town only: "Cheltenham, UK (GL53 8AJ)" → "cheltenham". */
export function normaliseTown(value: string | null | undefined) {
  return normaliseName(String(value ?? "").split(/[,(]/)[0]);
}

/** Every number in a field like "8879581406 / 9969631993", as its last 10 digits (works for +91, +44 and 0-prefixed forms). */
export function phoneKeys(value: string | null | undefined) {
  return String(value ?? "")
    .split(/[\/,;|]|\bor\b|\band\b/i)
    .map((part) => part.replace(/\D/g, "").replace(/^0+/, ""))
    .filter((digits) => digits.length >= 8)
    .map((digits) => digits.slice(-10));
}

export function emailKeys(value: string | null | undefined) {
  return (String(value ?? "").toLowerCase().match(/[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}/g) ?? []).map((email) => email.trim());
}

export function domainOf(value: string | null | undefined) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  try {
    const host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase().replace(/^www\./, "");
    if (!host.includes(".") || SHARED_HOSTS.test(host)) return null;
    return host;
  } catch {
    return null;
  }
}

export function leadKeys(lead: Partial<LeadInput>): LeadKey[] {
  const keys = new Map<string, LeadKey["kind"]>();
  for (const digits of phoneKeys(lead.phone)) keys.set(`phone:${digits}`, "phone");
  for (const email of emailKeys(lead.email)) {
    keys.set(`email:${email}`, "email");
    const domain = email.split("@")[1];
    if (domain && !FREE_MAIL.has(domain)) keys.set(`domain:${domain}`, "domain");
  }
  const domain = domainOf(lead.website);
  if (domain) keys.set(`domain:${domain}`, "domain");
  const name = normaliseName(lead.company);
  // Names alone are weak; with the town they identify a local business well enough.
  if (name.length >= 3 && !/^(whatsapp|caller)\b/.test(name)) keys.set(`name:${name}|${normaliseTown(lead.city)}`, "name");
  return [...keys.entries()].map(([key, kind]) => ({ key, kind }));
}

/** The lead that already owns any of these keys (strongest match first: email, phone, domain, then name). */
export async function findExistingLead(keys: LeadKey[], exceptId?: string) {
  if (!keys.length) return null;
  const { data } = await createAdminClient().from("lead_keys").select("key, lead_id, kind").in("key", keys.map((entry) => entry.key));
  const rank = { email: 0, phone: 1, domain: 2, name: 3 } as Record<string, number>;
  const match = ((data ?? []) as { key: string; lead_id: string; kind: string }[])
    .filter((row) => row.lead_id !== exceptId)
    .sort((a, b) => (rank[a.kind] ?? 9) - (rank[b.kind] ?? 9))[0];
  return match ? { leadId: match.lead_id, matchedOn: match.kind } : null;
}

/** Register a lead's keys. Keys owned by another lead stay with it; those leads are returned as conflicts. */
export async function registerLeadKeys(leadId: string, lead: Partial<LeadInput>) {
  const keys = leadKeys(lead);
  const db = getDb();
  await db.prepare("delete from lead_keys where lead_id = ?").bind(leadId).run();
  if (!keys.length) return [] as string[];
  await db.batch(keys.map((entry) => db.prepare("insert or ignore into lead_keys (key, lead_id, kind) values (?, ?, ?)").bind(entry.key, leadId, entry.kind)));
  const { data } = await createAdminClient().from("lead_keys").select("lead_id").in("key", keys.map((entry) => entry.key));
  return [...new Set(((data ?? []) as { lead_id: string }[]).map((row) => row.lead_id).filter((id) => id !== leadId))];
}

const FILLABLE = ["contact_name", "designation", "phone", "email", "website", "social_url", "city", "country", "industry"] as const;

function appendNote(existing: string | null | undefined, extra: string | null | undefined) {
  const add = String(extra ?? "").trim();
  if (!add) return existing ?? null;
  const base = String(existing ?? "").trim();
  if (base.includes(add)) return base;
  return (base ? `${base}\n\n— ${new Date().toISOString().slice(0, 10)} —\n${add}` : add).slice(0, 8000);
}

/**
 * Add a lead, or fold it into the existing record for the same business.
 * Blank fields on the existing lead are filled in, notes are appended, nothing is overwritten.
 */
export async function saveLead(input: LeadInput): Promise<{ id: string; created: boolean; matchedOn?: string } | { error: string }> {
  const db = createAdminClient();
  const keys = leadKeys(input);
  const existing = await findExistingLead(keys);
  if (existing) {
    const { data } = await db.from("crm_leads").select("*").eq("id", existing.leadId).maybeSingle();
    const current = data as Record<string, unknown> | null;
    if (current) {
      const updates: Record<string, unknown> = {};
      for (const field of FILLABLE) if (!current[field] && input[field]) updates[field] = input[field];
      const notes = appendNote(current.research_notes as string | null, input.research_notes);
      if (notes !== current.research_notes) updates.research_notes = notes;
      const plain = appendNote(current.notes as string | null, input.notes);
      if (plain !== current.notes) updates.notes = plain;
      if (Object.keys(updates).length) {
        updates.updated_at = new Date().toISOString();
        await db.from("crm_leads").update(updates).eq("id", existing.leadId);
      }
      await registerLeadKeys(existing.leadId, { ...current, ...updates } as LeadInput);
      return { id: existing.leadId, created: false, matchedOn: existing.matchedOn };
    }
  }
  const id = typeof input.id === "string" && input.id ? input.id : crypto.randomUUID();
  // Leave out empty values so column defaults apply (country is NOT NULL, default India).
  const row = Object.fromEntries(Object.entries({ ...input, id }).filter(([, value]) => value !== null && value !== undefined && value !== ""));
  const { error } = await db.from("crm_leads").insert(row);
  if (error) return { error: "Could not save the lead." };
  await registerLeadKeys(id, input);
  return { id, created: true };
}

/** Lead references in other tables, moved to the kept record when two leads are merged. */
const REFERENCES = [
  "crm_activities", "crm_referrals", "telephony_calls", "calendar_events", "wa_contacts", "voice_sessions", "call_list_rows", "sequence_enrollments", "payroll_entries",
];

/** Merge duplicates into one lead: history, chats and calls move over; blank fields are filled; the copies are deleted. */
export async function mergeLeads(keepId: string, dropIds: string[]) {
  const db = createAdminClient();
  const raw = getDb();
  const drops = dropIds.filter((id) => id && id !== keepId);
  if (!drops.length) return 0;
  const { data } = await db.from("crm_leads").select("*").in("id", [keepId, ...drops]);
  const rows = (data ?? []) as Record<string, unknown>[];
  const keep = rows.find((row) => row.id === keepId);
  if (!keep) return 0;
  const updates: Record<string, unknown> = {};
  for (const other of rows.filter((row) => row.id !== keepId)) {
    for (const field of FILLABLE) if (!keep[field] && !updates[field] && other[field]) updates[field] = other[field];
    updates.research_notes = appendNote((updates.research_notes ?? keep.research_notes) as string | null, other.research_notes as string | null);
    updates.notes = appendNote((updates.notes ?? keep.notes) as string | null, other.notes as string | null);
    for (const table of REFERENCES) {
      await raw.prepare(`update or ignore "${table}" set lead_id = ? where lead_id = ?`).bind(keepId, other.id).run().catch(() => undefined);
    }
  }
  updates.updated_at = new Date().toISOString();
  await db.from("crm_leads").update(updates).eq("id", keepId);
  await raw.prepare(`delete from crm_leads where id in (${drops.map(() => "?").join(",")})`).bind(...drops).run();
  await registerLeadKeys(keepId, { ...keep, ...updates } as LeadInput);
  return drops.length;
}

/** Rebuild the key index from scratch (oldest lead wins a key) and list groups of leads that look like the same business. */
export async function rebuildLeadKeys() {
  const db = createAdminClient();
  const raw = getDb();
  const { data } = await db.from("crm_leads").select("id, company, phone, email, website, city, created_at").order("created_at", { ascending: true }).limit(20000);
  const leads = (data ?? []) as (LeadInput & { id: string; created_at: string })[];
  await raw.prepare("delete from lead_keys").run();
  const owner = new Map<string, string>();
  const groups = new Map<string, Set<string>>();
  const statements = [];
  for (const lead of leads) {
    for (const entry of leadKeys(lead)) {
      const first = owner.get(entry.key);
      if (first && first !== lead.id) {
        const group = groups.get(first) ?? new Set([first]);
        group.add(lead.id);
        groups.set(first, group);
      } else if (!first) {
        owner.set(entry.key, lead.id);
        statements.push(raw.prepare("insert or ignore into lead_keys (key, lead_id, kind) values (?, ?, ?)").bind(entry.key, lead.id, entry.kind));
      }
    }
  }
  for (let index = 0; index < statements.length; index += 100) await raw.batch(statements.slice(index, index + 100));
  return { leads: leads.length, keys: statements.length, groups: [...groups.values()].map((set) => [...set]) };
}

export type DuplicateLead = { id: string; company: string; contact_name: string | null; phone: string | null; email: string | null; website: string | null; city: string | null; status: string; created_at: string };

/** Groups of leads that share a phone, email, website or name+town. Read only. */
export async function findDuplicateGroups(limit = 50): Promise<{ lead: DuplicateLead[]; reasons: string[] }[]> {
  const { data } = await createAdminClient()
    .from("crm_leads")
    .select("id, company, contact_name, phone, email, website, city, status, created_at")
    .order("created_at", { ascending: true })
    .limit(20000);
  const leads = (data ?? []) as DuplicateLead[];
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    const up = parent.get(id) ?? id;
    if (up === id) return id;
    const root = find(up);
    parent.set(id, root);
    return root;
  };
  const owner = new Map<string, string>();
  const reasons = new Map<string, Set<string>>();
  for (const lead of leads) {
    for (const entry of leadKeys(lead)) {
      const first = owner.get(entry.key);
      if (!first) owner.set(entry.key, lead.id);
      else if (first !== lead.id) {
        const a = find(first);
        const b = find(lead.id);
        const set = reasons.get(a) ?? new Set<string>();
        if (a !== b) {
          parent.set(b, a);
          for (const kind of reasons.get(b) ?? []) set.add(kind);
          reasons.delete(b);
        }
        set.add(entry.kind);
        reasons.set(a, set);
      }
    }
  }
  const groups = new Map<string, DuplicateLead[]>();
  for (const lead of leads) {
    const root = find(lead.id);
    groups.set(root, [...(groups.get(root) ?? []), lead]);
  }
  return [...groups.entries()]
    .filter(([, members]) => members.length > 1)
    .slice(0, limit)
    .map(([root, members]) => ({ lead: members, reasons: [...(reasons.get(root) ?? [])] }));
}

/** A best guess at the country from the town text and phone, for the India / international filter. */
export function guessCountry(location: string | null | undefined, phone: string | null | undefined): string | null {
  const text = String(location ?? "").toLowerCase();
  const table: [RegExp, string][] = [
    [/\b(uk|united kingdom|england|scotland|wales|northern ireland|london)\b/, "United Kingdom"],
    [/\b(usa|u\.s\.a?|united states|america)\b/, "United States"],
    [/\b(uae|dubai|abu dhabi|sharjah)\b/, "United Arab Emirates"],
    [/\b(canada|toronto|vancouver)\b/, "Canada"],
    [/\b(australia|sydney|melbourne)\b/, "Australia"],
    [/\b(ireland|dublin)\b/, "Ireland"],
    [/\b(singapore)\b/, "Singapore"],
    [/\b(india|goa|maharashtra|mumbai|pune|bangalore|bengaluru|delhi|karnataka|kerala|panaji|panjim|margao|mapusa|malvan|devgad|sindhudurg|kolhapur|belgaum|belagavi)\b/, "India"],
  ];
  for (const [pattern, country] of table) if (pattern.test(text)) return country;
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (/^(\+)?44/.test(String(phone ?? "").trim().replace(/\s/g, "")) || /^07\d{9}$/.test(digits)) return "United Kingdom";
  if (/^(91)?[6-9]\d{9}$/.test(digits)) return "India";
  if (/^1\d{10}$/.test(digits)) return "United States";
  return null;
}
