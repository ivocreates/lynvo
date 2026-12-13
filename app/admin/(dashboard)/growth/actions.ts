"use server";

import { guessCountry, saveLead } from "@/lib/lead-dedupe";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { can, getCurrentProfile, recordAudit, requireAdmin, requireAnyPermission, requirePermission, type Profile } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/db/server";
import { AiUnavailable, draftSocialPost, suggestContentIdeas, type SocialDraft } from "@/lib/ai";
import { generateImage, speak } from "@/lib/growth/ai-media";
import { DEFAULT_CONFIG, getGrowthConfig, last10, saveGrowthConfig, type GrowthConfig } from "@/lib/growth/config";
import { auditNote, auditWebsite, FinderError, searchGoogle, searchOsm, suggestedInterests, type FoundBusiness, type SiteAudit } from "@/lib/growth/lead-finder";
import { CHANNELS, publishPost, type Channel, type SocialPost } from "@/lib/growth/social";
import { sendTemplate, sendText, summariseChat, windowOpen, contactFor } from "@/lib/growth/whatsapp";
import { clickToCall } from "@/lib/growth/voice";
import { LEAD_INTERESTS } from "@/lib/crm";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AI_HOURLY_LIMIT = 60;

/** Social studio: the "Social media" module. */
async function requireMarketing(): Promise<Profile> {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login?as=team");
  if (await can(profile, "social")) return profile;
  redirect("/admin?denied=1");
}

/** Same hourly cap as the CRM assistant, so the free AI allowance lasts the day. */
async function aiGuard(actor: Profile, what: string) {
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const { count } = await createAdminClient().from("audit_logs").select("id", { count: "exact", head: true }).eq("actor_id", actor.id).eq("action", "ai").gte("created_at", since);
  if ((count ?? 0) >= AI_HOURLY_LIMIT) throw new AiUnavailable("You've used the AI a lot this hour. Try again in a little while.");
  await recordAudit("ai", "growth", null, { what });
}

const message = (error: unknown) => (error instanceof AiUnavailable || error instanceof FinderError ? error.message : "Something went wrong. Please try again.");

// ================================================================ lead finder

export type FinderResult = {
  ok: boolean;
  message: string;
  centre: string;
  businesses: (FoundBusiness & { duplicate: string | null })[];
};

export async function findBusinesses(_prev: FinderResult, formData: FormData): Promise<FinderResult> {
  await requirePermission("prospecting");
  const area = String(formData.get("area") ?? "").trim().slice(0, 120);
  const category = String(formData.get("category") ?? "");
  const keyword = String(formData.get("keyword") ?? "").trim();
  const source = String(formData.get("source") ?? "osm");
  const radiusKm = Number(formData.get("radius") ?? 5) || 5;
  if (area.length < 2) return { ok: false, message: "Type a city or area, e.g. “Panjim, Goa” or “Andheri West, Mumbai”.", centre: "", businesses: [] };
  try {
    const result = source === "google" ? await searchGoogle({ area, category, keyword, limit: 60 }) : await searchOsm({ area, category, keyword, radiusKm, limit: 80 });
    const { data: existing } = await createClient().from("crm_leads").select("company, phone");
    const phones = new Map(((existing ?? []) as { company: string; phone: string | null }[]).filter((row) => last10(row.phone).length >= 8).map((row) => [last10(row.phone), row.company]));
    const names = new Set(((existing ?? []) as { company: string }[]).map((row) => row.company.trim().toLowerCase()));
    const businesses = result.businesses.map((business) => {
      const phone = last10(business.phone);
      const duplicate = phone.length >= 8 && phones.has(phone) ? `Same phone as “${phones.get(phone)}”` : names.has(business.company.trim().toLowerCase()) ? "Already in the CRM" : null;
      return { ...business, duplicate };
    });
    const withPhone = businesses.filter((business) => business.phone).length;
    const noSite = businesses.filter((business) => !business.website).length;
    return {
      ok: true,
      message: businesses.length
        ? `Found ${businesses.length} businesses near ${result.centre.split(",").slice(0, 3).join(",")} (${result.via}): ${withPhone} with a phone number, ${noSite} without a website.`
        : "No businesses found. Try a bigger radius, another category, or Google Places.",
      centre: result.centre,
      businesses,
    };
  } catch (error) {
    return { ok: false, message: message(error), centre: "", businesses: [] };
  }
}

export async function checkWebsites(websites: string[]): Promise<Record<string, SiteAudit>> {
  await requirePermission("prospecting");
  const unique = [...new Set(websites.map((site) => site.trim()))].slice(0, 8);
  const audits = await Promise.all(unique.map(async (site) => [site, await auditWebsite(site).catch(() => null)] as const));
  return Object.fromEntries(audits.filter(([, audit]) => audit)) as Record<string, SiteAudit>;
}

const foundLead = z.object({
  company: z.string().trim().min(2).max(200),
  phone: z.string().max(40),
  email: z.string().max(320),
  website: z.string().max(300),
  social: z.string().max(300),
  address: z.string().max(400),
  city: z.string().max(120),
  category: z.string().max(120),
  mapsUrl: z.string().max(600),
  rating: z.number().nullable(),
  reviews: z.number().nullable(),
  source: z.enum(["osm", "google"]),
  audit: z.any().optional(),
});

export async function saveFoundLeads(payload: string, options: { site: "studio" | "tech" }) {
  const actor = await requirePermission("prospecting");
  let rows: z.infer<typeof foundLead>[];
  try {
    rows = z.array(foundLead).max(150).parse(JSON.parse(payload));
  } catch {
    return { ok: false, message: "That list couldn't be saved. Search again." };
  }
  if (!rows.length) return { ok: false, message: "Nothing selected." };
  const prepared = rows.map((row) => {
        const audit = row.audit as SiteAudit | undefined;
        const interests = audit ? suggestedInterests(audit).filter((interest) => LEAD_INTERESTS.includes(interest)) : row.website ? [] : ["Website", "Google Business Profile"];
        const notes = [
          row.category && `Type: ${row.category}`,
          row.address && `Address: ${row.address}`,
          row.rating !== null && `Google rating ${row.rating}${row.reviews !== null ? ` (${row.reviews} reviews)` : ""}`,
          row.mapsUrl && `Map: ${row.mapsUrl}`,
          audit ? auditNote(audit) : !row.website ? "No website listed." : "",
          `Found with the lead finder (${row.source === "google" ? "Google Places" : "OpenStreetMap"}).`,
        ]
          .filter(Boolean)
          .join("\n");
        const email = row.email || audit?.emails?.[0] || "";
        return {
          company: row.company,
          phone: row.phone || null,
          email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : null,
          website: row.website || null,
          social_url: row.social || audit?.socials?.[0] || null,
          city: row.city || null,
          industry: row.category ? row.category.replace(/^\w/, (letter) => letter.toUpperCase()) : null,
          interests,
          research_notes: notes,
          priority: !row.website || (audit && audit.opportunity >= 40) ? "high" : "medium",
          status: "new",
          source: "lead_finder",
          site: options.site === "tech" ? "tech" : "studio",
          owner_id: actor.id,
          created_by: actor.id,
        };
      });
  let created = 0;
  let merged = 0;
  for (const lead of prepared) {
    const result = await saveLead({ ...lead, country: guessCountry(lead.city, lead.phone) });
    if ("error" in result) continue;
    if (result.created) created += 1;
    else merged += 1;
  }
  if (!created && !merged) return { ok: false, message: "Saving failed. Please try again." };
  await recordAudit("import", "crm_leads", null, { imported: created, merged, via: "lead_finder" });
  revalidatePath("/admin/crm");
  revalidatePath("/admin/crm/leads");
  return {
    ok: true,
    message: `Added ${created} lead${created === 1 ? "" : "s"} to the call list${merged ? `; ${merged} were already in the CRM (updated, not duplicated)` : ""}.`,
  };
}

// ================================================================ WhatsApp

async function chat(contactId: string) {
  if (!UUID.test(contactId)) return null;
  const { data } = await createClient().from("wa_contacts").select("*").eq("id", contactId).maybeSingle();
  return data as { id: string; phone: string; opted_out: boolean; last_inbound_at: string | null; lead_id: string | null; name: string | null } | null;
}

export async function sendWhatsApp(contactId: string, text: string) {
  const actor = await requirePermission("whatsapp");
  const contact = await chat(contactId);
  const body = text.trim().slice(0, 4000);
  if (!contact || !body) return { ok: false, message: "Write a message first." };
  if (contact.opted_out) return { ok: false, message: "This person sent STOP. Don't message them unless they write first." };
  if (!windowOpen(contact.last_inbound_at)) return { ok: false, message: "It's been over 24 hours since they wrote. WhatsApp only allows an approved template now (see below)." };
  const result = await sendText(contact, body, { sentBy: actor.id });
  // A person replied: the assistant steps back for this chat.
  await createAdminClient().from("wa_contacts").update({ bot_paused: true, unread: 0 }).eq("id", contact.id);
  revalidatePath("/admin/growth/whatsapp");
  return result.ok ? { ok: true, message: "Sent." } : { ok: false, message: `WhatsApp refused it: ${result.error}` };
}

export async function sendWhatsAppTemplate(contactId: string, name: string, language: string, params: string[]) {
  const actor = await requirePermission("whatsapp");
  const contact = await chat(contactId);
  if (!contact) return { ok: false, message: "Chat not found." };
  if (contact.opted_out) return { ok: false, message: "This person sent STOP." };
  if (!/^[a-z0-9_]{1,512}$/.test(name)) return { ok: false, message: "Template names are lowercase with underscores, exactly as approved in WhatsApp Manager." };
  const result = await sendTemplate(contact, { name, language: language.trim() || "en", params: params.map((param) => param.trim()).filter(Boolean).slice(0, 10) }, actor.id);
  revalidatePath("/admin/growth/whatsapp");
  return result.ok ? { ok: true, message: "Template sent." } : { ok: false, message: `WhatsApp refused it: ${result.error}` };
}

/** Opens (or creates) the WhatsApp chat for a CRM lead. */
export async function openChatForLead(leadId: string) {
  await requirePermission("whatsapp");
  if (!UUID.test(leadId)) return;
  const { data: lead } = await createClient().from("crm_leads").select("id, phone, contact_name, company").eq("id", leadId).maybeSingle();
  if (!lead?.phone) redirect(`/admin/crm/leads/${leadId}`);
  const { contact } = await contactFor(String(lead.phone), (lead.contact_name as string | null) ?? (lead.company as string));
  if (!contact.lead_id) await createAdminClient().from("wa_contacts").update({ lead_id: leadId }).eq("id", contact.id);
  redirect(`/admin/growth/whatsapp?chat=${contact.id}`);
}

export async function setChatBot(contactId: string, paused: boolean) {
  await requirePermission("whatsapp");
  const contact = await chat(contactId);
  if (!contact) return;
  await createAdminClient().from("wa_contacts").update({ bot_paused: paused }).eq("id", contact.id);
  revalidatePath("/admin/growth/whatsapp");
}

export async function markChatRead(contactId: string) {
  await requirePermission("whatsapp");
  const contact = await chat(contactId);
  if (contact) await createAdminClient().from("wa_contacts").update({ unread: 0 }).eq("id", contact.id);
}

export async function summariseChatToLead(contactId: string) {
  const actor = await requirePermission("whatsapp");
  const contact = await chat(contactId);
  if (!contact?.lead_id) return { ok: false, message: "Link this chat to a lead first (it happens automatically when they tell us about their business)." };
  try {
    await aiGuard(actor, "wa_summary");
    const summary = await summariseChat(contact.id);
    await createAdminClient().from("crm_activities").insert({ lead_id: contact.lead_id, kind: "whatsapp", outcome: "replied", summary: `Chat summary: ${summary.summary}`.slice(0, 2000), occurred_at: new Date().toISOString(), created_by: actor.id });
    revalidatePath(`/admin/crm/leads/${contact.lead_id}`);
    return { ok: true, message: "Summary saved to the lead's timeline." };
  } catch (error) {
    return { ok: false, message: message(error) };
  }
}

// ================================================================ social studio

export type DraftResult = { ok: boolean; message: string; draft: SocialDraft | null };

export async function generateSocialDraft(input: { topic: string; goal: string; format: "post" | "reel" | "carousel" }): Promise<DraftResult> {
  const actor = await requireMarketing();
  if (input.topic.trim().length < 3) return { ok: false, message: "What should the post be about?", draft: null };
  try {
    await aiGuard(actor, "social_draft");
    const config = await getGrowthConfig();
    const draft = await draftSocialPost({ topic: input.topic.slice(0, 500), goal: input.goal.slice(0, 300), format: input.format, brandVoice: config.social.brandVoice, hashtags: config.social.hashtags });
    return { ok: true, message: "Draft ready. Edit anything before publishing.", draft };
  } catch (error) {
    return { ok: false, message: message(error), draft: null };
  }
}

export async function generateIdeas(count: number) {
  const actor = await requireMarketing();
  try {
    await aiGuard(actor, "social_ideas");
    return { ok: true, message: "", ideas: (await suggestContentIdeas(count)).ideas };
  } catch (error) {
    return { ok: false, message: message(error), ideas: [] };
  }
}

export async function generateImageAction(prompt: string) {
  const actor = await requireMarketing();
  try {
    await aiGuard(actor, "image");
    return { ok: true, message: "", url: await generateImage(prompt) };
  } catch (error) {
    return { ok: false, message: message(error), url: "" };
  }
}

export async function voiceoverAction(text: string) {
  const actor = await requireMarketing();
  try {
    await aiGuard(actor, "voiceover");
    return { ok: true, message: "", audio: await speak(text) };
  } catch (error) {
    return { ok: false, message: message(error), audio: "" };
  }
}

const postInput = z.object({
  id: z.string().optional(),
  title: z.string().max(200),
  caption: z.string().max(5000),
  link_url: z.string().max(500),
  media_url: z.string().max(500),
  media_kind: z.enum(["none", "image", "video"]),
  ai_media: z.boolean(),
  channels: z.array(z.enum(CHANNELS.map((channel) => channel.key) as [Channel, ...Channel[]])).max(5),
  when: z.enum(["draft", "now", "schedule"]),
  scheduled_at: z.string().max(40),
});

export async function savePost(payload: z.input<typeof postInput>) {
  const actor = await requireMarketing();
  const parsed = postInput.safeParse(payload);
  if (!parsed.success) return { ok: false, message: "Check the post and try again." };
  const input = parsed.data;
  if (input.media_url && !/^\/media\/social\/[\w-]+\.(jpg|jpeg|png|webp|mp4|webm)$/.test(input.media_url)) return { ok: false, message: "Use an image or video made or uploaded here." };
  if (input.link_url && !/^https?:\/\//.test(input.link_url)) return { ok: false, message: "Links start with https://" };
  if (input.when !== "draft" && input.channels.length === 0) return { ok: false, message: "Pick at least one channel." };
  if (input.when !== "draft" && !input.caption.trim()) return { ok: false, message: "Write a caption first." };
  if (input.channels.includes("instagram") && input.when !== "draft" && input.media_kind === "none") return { ok: false, message: "Instagram needs an image or a video." };
  if (input.channels.includes("instagram") && input.media_kind === "video" && input.media_url.endsWith(".webm")) return { ok: false, message: "Instagram needs MP4. Record the reel in a recent Chrome or Edge, which save MP4." };
  let scheduledAt: string | null = null;
  if (input.when === "schedule") {
    // datetime-local from the browser, in India time.
    const parsedTime = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(input.scheduled_at) ? input.scheduled_at : `${input.scheduled_at}:00+05:30`);
    if (Number.isNaN(parsedTime) || parsedTime < Date.now() - 60_000) return { ok: false, message: "Pick a time in the future." };
    scheduledAt = new Date(parsedTime).toISOString();
  }

  const db = createAdminClient();
  const row = {
    title: input.title || input.caption.slice(0, 60),
    caption: input.caption,
    link_url: input.link_url || null,
    media_url: input.media_url || null,
    media_kind: input.media_url ? input.media_kind : "none",
    ai_media: input.ai_media,
    channels: input.channels,
    status: input.when === "schedule" ? "scheduled" : input.when === "now" ? "publishing" : "draft",
    scheduled_at: scheduledAt,
    results: {},
    updated_at: new Date().toISOString(),
  };
  let id = input.id && UUID.test(input.id) ? input.id : "";
  if (id) {
    const { data: existing } = await db.from("social_posts").select("status").eq("id", id).maybeSingle();
    if (!existing) return { ok: false, message: "Post not found." };
    if (["published", "partial", "publishing"].includes(String(existing.status))) return { ok: false, message: "This post is already published. Duplicate it to post again." };
    await db.from("social_posts").update(row).eq("id", id);
  } else {
    const { data: created } = await db.from("social_posts").insert({ ...row, created_by: actor.id }).select("id").single();
    id = (created as { id: string } | null)?.id ?? "";
  }
  if (!id) return { ok: false, message: "Saving failed. Please try again." };
  await recordAudit(input.when === "now" ? "publish" : "save", "social_posts", id, { channels: input.channels });

  if (input.when === "now") {
    const { data: post } = await db.from("social_posts").select("*").eq("id", id).single();
    const result = await publishPost(post as SocialPost);
    revalidatePath("/admin/growth/social");
    const failures = Object.entries(result.results).filter(([, value]) => !value.ok && !value.pendingContainer);
    if (result.status === "published") return { ok: true, message: "Published 🎉", id };
    if (result.status === "publishing") return { ok: true, message: "Published where possible; Instagram is still processing the reel and will post it within 10 minutes.", id };
    return { ok: result.status === "partial", message: failures.map(([channel, value]) => `${channel}: ${value.error}`).join(" · "), id };
  }
  revalidatePath("/admin/growth/social");
  return { ok: true, message: input.when === "schedule" ? "Scheduled. It will be published automatically (checked every 10 minutes)." : "Draft saved.", id };
}

export async function retryPost(id: string) {
  await requireMarketing();
  if (!UUID.test(id)) return { ok: false, message: "Post not found." };
  const { data: post } = await createAdminClient().from("social_posts").select("*").eq("id", id).maybeSingle();
  if (!post) return { ok: false, message: "Post not found." };
  const result = await publishPost(post as SocialPost);
  revalidatePath("/admin/growth/social");
  return { ok: result.status === "published", message: result.status === "published" ? "Published." : "Some channels still failed; see the errors on the post." };
}

export async function deletePost(id: string) {
  await requireMarketing();
  if (!UUID.test(id)) return;
  await createAdminClient().from("social_posts").delete().eq("id", id).in("status", ["draft", "scheduled", "failed"]);
  revalidatePath("/admin/growth/social");
}

// ================================================================ phone

export async function callLead(leadId: string) {
  const actor = await requireAnyPermission(["phone", "crm"]);
  if (!UUID.test(leadId)) return { ok: false, message: "Lead not found." };
  const { data: lead } = await createClient().from("crm_leads").select("company, phone").eq("id", leadId).maybeSingle();
  if (!lead?.phone) return { ok: false, message: "This lead has no phone number." };
  const { data: me } = await createAdminClient().from("profiles").select("phone").eq("id", actor.id).single();
  const result = await clickToCall(String((me as { phone: string | null } | null)?.phone ?? ""), String(lead.phone), String(lead.company));
  if (result.ok) await recordAudit("call", "crm_leads", leadId, { via: "twilio" });
  return result;
}

// ================================================================ settings

const settingsInput = z.object({
  whatsapp: z.object({ autoReply: z.boolean(), welcome: z.string().max(1000), handoff: z.string().max(1000), createLeads: z.boolean() }),
  ivr: z.object({
    greeting: z.string().max(500),
    options: z.array(z.object({ digit: z.string().regex(/^[0-9]$/), label: z.string().max(120), action: z.enum(["forward", "ai", "voicemail", "message"]), target: z.string().max(500) })).max(9),
    fallback: z.enum(["ai", "voicemail", "forward"]),
    forwardTo: z.string().max(40),
    voice: z.string().max(60),
    language: z.string().max(20),
  }),
  social: z.object({ brandVoice: z.string().max(1000), hashtags: z.string().max(500) }),
});

export async function saveGrowthSettings(config: GrowthConfig) {
  await requireAdmin();
  const parsed = settingsInput.safeParse(config);
  if (!parsed.success) return { ok: false, message: "Some settings are invalid. Phone numbers: digits and + only; menu keys 0–9." };
  const value = parsed.data;
  value.ivr.forwardTo = value.ivr.forwardTo.replace(/[^\d+]/g, "");
  value.ivr.options = value.ivr.options.filter((option) => option.label.trim()).map((option) => ({ ...option, target: option.action === "forward" ? option.target.replace(/[^\d+]/g, "") : option.target }));
  const { error } = await saveGrowthConfig(value);
  if (error) return { ok: false, message: "Saving failed." };
  await recordAudit("update", "site_settings", null, { key: "growth_config" });
  revalidatePath("/admin/growth");
  return { ok: true, message: "Saved." };
}

export async function resetGrowthSettings() {
  await requireAdmin();
  await saveGrowthConfig(DEFAULT_CONFIG);
  revalidatePath("/admin/growth");
}
