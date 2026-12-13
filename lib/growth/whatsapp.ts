import "server-only";

import { guessCountry, saveLead } from "@/lib/lead-dedupe";
import { createAdminClient } from "@/lib/db/server";
import { assistantReply, summariseConversation } from "@/lib/ai";
import { GRAPH, getGrowthConfig, last10, safeEqual, toE164Digits, whatsappEnv } from "@/lib/growth/config";

/**
 * WhatsApp Business Platform (Meta Cloud API), direct: no BSP fees.
 * Pricing (per message since July 2025): replies inside the 24-hour customer
 * service window are free; template messages outside it are charged by Meta.
 * Docs: docs/app/GROWTH-TOOLS.md → WhatsApp.
 */

const WINDOW_MS = 24 * 60 * 60 * 1000;
const STOP = /^\s*(stop|unsubscribe|opt\s*out|cancel)\s*$/i;
const START = /^\s*(start|subscribe|unstop)\s*$/i;
const HUMAN = /\b(human|person|agent|call me|talk to (someone|a person)|real person|executive)\b/i;

export const windowOpen = (lastInboundAt: string | null | undefined) => Boolean(lastInboundAt && Date.now() - Date.parse(lastInboundAt) < WINDOW_MS);

// ---------------------------------------------------------------- security

/** X-Hub-Signature-256: HMAC-SHA256 of the raw body with the app secret. */
export async function validSignature(rawBody: string, header: string | null) {
  const { appSecret } = await whatsappEnv();
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(appSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  const hex = [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return safeEqual(hex, header.slice(7));
}

// ---------------------------------------------------------------- sending

type SendResult = { ok: true; id: string } | { ok: false; error: string };

async function send(payload: Record<string, unknown>): Promise<SendResult> {
  const { token, phoneNumberId } = await whatsappEnv();
  if (!token || !phoneNumberId) return { ok: false, error: "WhatsApp isn't connected yet." };
  try {
    const response = await fetch(`${GRAPH}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...payload }),
    });
    const data = (await response.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; error_data?: { details?: string } } };
    if (!response.ok || !data.messages?.[0]?.id) return { ok: false, error: data.error?.error_data?.details || data.error?.message || `HTTP ${response.status}` };
    return { ok: true, id: data.messages[0].id };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Network error" };
  }
}

async function logOutgoing(contactId: string, kind: string, body: string, result: SendResult, options: { automated?: boolean; sentBy?: string | null } = {}) {
  const db = createAdminClient();
  const now = new Date().toISOString();
  await db.from("wa_messages").insert({
    contact_id: contactId,
    wa_message_id: result.ok ? result.id : null,
    direction: "out",
    kind,
    body,
    status: result.ok ? "sent" : "failed",
    error: result.ok ? null : result.error.slice(0, 500),
    automated: options.automated ?? false,
    sent_by: options.sentBy ?? null,
    created_at: now,
  });
  await db.from("wa_contacts").update({ last_message_at: now, last_snippet: `You: ${body}`.slice(0, 160), updated_at: now }).eq("id", contactId);
}

export async function sendText(contact: { id: string; phone: string }, body: string, options: { automated?: boolean; sentBy?: string | null } = {}) {
  const result = await send({ to: contact.phone, type: "text", text: { body: body.slice(0, 4096), preview_url: /https?:\/\//.test(body) } });
  await logOutgoing(contact.id, "text", body, result, options);
  return result;
}

/** Approved template: the only way to start a chat or reply after 24h (charged by Meta). */
export async function sendTemplate(contact: { id: string; phone: string }, template: { name: string; language: string; params: string[] }, sentBy: string | null) {
  const result = await send({
    to: contact.phone,
    type: "template",
    template: {
      name: template.name,
      language: { code: template.language || "en" },
      ...(template.params.length ? { components: [{ type: "body", parameters: template.params.map((text) => ({ type: "text", text })) }] } : {}),
    },
  });
  await logOutgoing(contact.id, "template", `[template ${template.name}] ${template.params.join(" · ")}`.trim(), result, { sentBy });
  return result;
}

async function markRead(messageId: string) {
  await send({ status: "read", message_id: messageId }).catch(() => undefined);
}

// ---------------------------------------------------------------- contacts & leads

type Contact = { id: string; phone: string; name: string | null; lead_id: string | null; bot_paused: boolean; opted_out: boolean; last_inbound_at: string | null };

/** Finds or creates the chat for a number. New numbers are matched to CRM leads by their last 10 digits. */
export async function contactFor(phone: string, name: string | null): Promise<{ contact: Contact; isNew: boolean }> {
  const db = createAdminClient();
  const digits = toE164Digits(phone);
  const { data: existing } = await db.from("wa_contacts").select("*").eq("phone", digits).maybeSingle();
  if (existing) {
    if (name && !existing.name) await db.from("wa_contacts").update({ name }).eq("id", existing.id);
    return { contact: existing as Contact, isNew: false };
  }
  const tail = last10(digits);
  const { data: candidates } = await db.from("crm_leads").select("id, phone").ilike("phone", `%${tail.slice(-4)}%`).limit(50);
  const leadId = ((candidates ?? []) as { id: string; phone: string | null }[]).find((lead) => last10(lead.phone) === tail)?.id ?? null;
  const { data: created } = await db.from("wa_contacts").insert({ phone: digits, name, lead_id: leadId }).select("*").single();
  return { contact: created as Contact, isNew: true };
}

/**
 * What the customer told the assistant goes onto the lead: their business
 * name replaces a placeholder (the WhatsApp profile name or number), and the
 * need is added to the research notes once.
 */
async function enrichLead(leadId: string, contact: Contact, details: { name?: string; company?: string; need?: string }) {
  if (!details.company && !details.name && !details.need) return;
  const db = createAdminClient();
  const { data } = await db.from("crm_leads").select("company, contact_name, research_notes").eq("id", leadId).maybeSingle();
  const lead = data as { company: string; contact_name: string | null; research_notes: string | null } | null;
  if (!lead) return;
  const updates: Record<string, string> = {};
  const placeholder = lead.company.startsWith("WhatsApp +") || (contact.name && lead.company === contact.name);
  if (details.company && placeholder && details.company !== lead.company) updates.company = details.company.slice(0, 200);
  // The name they give beats their WhatsApp profile name.
  if (details.name && (!lead.contact_name || lead.contact_name === contact.name) && details.name !== lead.contact_name) updates.contact_name = details.name.slice(0, 120);
  const notes = lead.research_notes ?? "";
  if (details.need && !notes.includes(details.need)) updates.research_notes = `${notes}${notes ? "\n" : ""}WhatsApp enquiry: ${details.need}`.slice(0, 4000);
  if (Object.keys(updates).length) await db.from("crm_leads").update(updates).eq("id", leadId);
}

async function ensureLead(contact: Contact, details: { name?: string; company?: string; need?: string }) {
  if (contact.lead_id) {
    await enrichLead(contact.lead_id, contact, details);
    return contact.lead_id;
  }
  const config = await getGrowthConfig();
  if (!config.whatsapp.createLeads) return null;
  const db = createAdminClient();
  const company = details.company || details.name || contact.name || `WhatsApp +${contact.phone}`;
  // Someone already in the CRM (same number or business) is linked, not added again.
  const saved = await saveLead({
    company,
    contact_name: details.name || contact.name || null,
    phone: `+${contact.phone}`,
    country: guessCountry(null, `+${contact.phone}`),
    source: "whatsapp",
    status: "new",
    priority: "high",
    research_notes: details.need ? `WhatsApp enquiry: ${details.need}` : "Wrote to us on WhatsApp.",
  });
  const leadId = "error" in saved ? null : saved.id;
  if (leadId) await db.from("wa_contacts").update({ lead_id: leadId }).eq("id", contact.id);
  return leadId;
}

/** Logged on the lead's timeline. followUpOn keeps (or sets) a follow-up: the CRM clears due ones when a contact is logged. */
async function logActivity(leadId: string | null, summary: string, outcome: string | null = null, followUpOn: string | null = null) {
  if (!leadId) return;
  await createAdminClient()
    .from("crm_activities")
    .insert({ lead_id: leadId, kind: "whatsapp", outcome, summary: summary.slice(0, 1000), direction: "inbound", occurred_at: new Date().toISOString(), follow_up_on: followUpOn });
  await createAdminClient().from("crm_leads").update({ last_contacted_at: new Date().toISOString() }).eq("id", leadId);
}

// ---------------------------------------------------------------- inbound

type WaMessage = {
  id: string;
  from: string;
  type: string;
  text?: { body: string };
  button?: { text: string };
  interactive?: { button_reply?: { title: string }; list_reply?: { title: string } };
  image?: { id: string; caption?: string };
  video?: { id: string; caption?: string };
  document?: { id: string; caption?: string; filename?: string };
  audio?: { id: string };
  location?: { latitude: number; longitude: number; name?: string; address?: string };
};

function messageText(message: WaMessage) {
  switch (message.type) {
    case "text":
      return message.text?.body ?? "";
    case "button":
      return message.button?.text ?? "";
    case "interactive":
      return message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title ?? "";
    case "image":
    case "video":
      return message[message.type]?.caption ? `[${message.type}] ${message[message.type]?.caption}` : `[${message.type}]`;
    case "document":
      return `[document] ${message.document?.filename ?? ""} ${message.document?.caption ?? ""}`.trim();
    case "audio":
      return "[voice note]";
    case "location":
      return `[location] ${message.location?.name ?? ""} ${message.location?.address ?? ""} (${message.location?.latitude}, ${message.location?.longitude})`.trim();
    default:
      return `[${message.type}]`;
  }
}

async function handleMessage(message: WaMessage, profileName: string | null) {
  const db = createAdminClient();
  const { data: duplicate } = await db.from("wa_messages").select("id").eq("wa_message_id", message.id).maybeSingle();
  if (duplicate) return;

  const { contact, isNew } = await contactFor(message.from, profileName);
  const text = messageText(message);
  const now = new Date().toISOString();
  const mediaId = message.image?.id ?? message.video?.id ?? message.document?.id ?? message.audio?.id ?? null;
  await db.from("wa_messages").insert({ contact_id: contact.id, wa_message_id: message.id, direction: "in", kind: message.type, body: text, media_id: mediaId, status: "received", created_at: now });
  const { data: current } = await db.from("wa_contacts").select("unread").eq("id", contact.id).single();
  await db
    .from("wa_contacts")
    .update({ last_inbound_at: now, last_message_at: now, last_snippet: text.slice(0, 160), unread: Number((current as { unread: number } | null)?.unread ?? 0) + 1, status: "open", updated_at: now })
    .eq("id", contact.id);
  await markRead(message.id);
  const live = { ...contact, last_inbound_at: now };

  // Opt-out / opt-in keywords always win.
  if (STOP.test(text)) {
    await db.from("wa_contacts").update({ opted_out: true, bot_paused: true }).eq("id", contact.id);
    await sendText(live, "You're unsubscribed. We won't message you again unless you write to us. Reply START to undo.", { automated: true });
    await logActivity(contact.lead_id, "Asked to stop WhatsApp messages (STOP).", "not_interested");
    return;
  }
  if (START.test(text)) {
    await db.from("wa_contacts").update({ opted_out: false, bot_paused: false }).eq("id", contact.id);
    await sendText(live, "You're subscribed again. How can we help?", { automated: true });
    return;
  }
  if (contact.opted_out) return;

  const config = await getGrowthConfig();
  if (isNew) {
    await sendText(live, config.whatsapp.welcome, { automated: true });
    const leadId = await ensureLead(live, {});
    await logActivity(leadId, `New WhatsApp chat: “${text.slice(0, 300)}”`, "replied");
    if (!config.whatsapp.autoReply || /^\s*(hi|hello|hey|hii+|namaste)\W*$/i.test(text)) return;
  }
  if (!config.whatsapp.autoReply || contact.bot_paused) return;

  // Asking for a person hands over at once, but the AI still reads the message for the lead's details.
  const wantsPerson = HUMAN.test(text);

  // Conversation so far, oldest first.
  const { data: rows } = await db.from("wa_messages").select("direction, body").eq("contact_id", contact.id).order("created_at", { ascending: false }).limit(14);
  const history = ((rows ?? []) as { direction: string; body: string | null }[])
    .reverse()
    .filter((row) => row.body)
    .map((row) => ({ role: row.direction === "in" ? ("customer" as const) : ("assistant" as const), text: String(row.body) }));
  try {
    const turn = await assistantReply({ channel: "whatsapp", history });
    if (turn.intent === "spam" && !wantsPerson) return;
    if (turn.lead_name || turn.lead_company || turn.lead_need || turn.intent === "new_project") {
      await ensureLead(live, { name: turn.lead_name, company: turn.lead_company, need: turn.lead_need });
    }
    if (wantsPerson) await handOff(live, text);
    else {
      if (turn.reply.trim()) await sendText(live, turn.reply.trim(), { automated: true });
      if (turn.handoff) await handOff(live, text, false);
    }
  } catch (error) {
    console.warn("[whatsapp] auto-reply failed:", error instanceof Error ? error.message : error);
    await handOff(live, text);
  }
}

/** A person takes over: the bot stops for this chat and the lead gets a follow-up for today. */
async function handOff(contact: Contact, lastText: string, notify = true) {
  const db = createAdminClient();
  const config = await getGrowthConfig();
  await db.from("wa_contacts").update({ bot_paused: true }).eq("id", contact.id);
  if (notify) await sendText(contact, config.whatsapp.handoff, { automated: true });
  const leadId = await ensureLead(contact, {});
  // The activity's follow-up date moves the lead to Follow-up for today (CRM hook).
  await logActivity(leadId, `WhatsApp: needs a reply from the team. Last message: “${lastText.slice(0, 300)}”`, "interested", new Date().toISOString().slice(0, 10));
}

type StatusUpdate = { id: string; status: string; errors?: { title?: string; message?: string }[] };

/** Entry point for the webhook: messages and delivery statuses. */
export async function processWebhook(payload: unknown) {
  const body = payload as { entry?: { changes?: { field?: string; value?: { contacts?: { profile?: { name?: string }; wa_id?: string }[]; messages?: WaMessage[]; statuses?: StatusUpdate[] } }[] }[] };
  const db = createAdminClient();
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      for (const message of value.messages ?? []) {
        const profile = value.contacts?.find((contact) => contact.wa_id === message.from)?.profile?.name ?? null;
        try {
          await handleMessage(message, profile);
        } catch (error) {
          console.error("[whatsapp] could not handle message:", error instanceof Error ? error.message : error);
        }
      }
      for (const status of value.statuses ?? []) {
        if (!["sent", "delivered", "read", "failed"].includes(status.status)) continue;
        await db
          .from("wa_messages")
          .update({ status: status.status, ...(status.errors?.length ? { error: (status.errors[0].message || status.errors[0].title || "").slice(0, 500) } : {}) })
          .eq("wa_message_id", status.id);
        const { recordBroadcastStatus } = await import("./broadcasts");
        await recordBroadcastStatus(status.id, status.status, status.errors?.[0]?.message || status.errors?.[0]?.title);
      }
    }
  }
}

/** Short summary of a chat for the lead record (used from the inbox). */
export async function summariseChat(contactId: string) {
  const { data: rows } = await createAdminClient().from("wa_messages").select("direction, body, created_at").eq("contact_id", contactId).order("created_at", { ascending: true }).limit(80);
  const transcript = ((rows ?? []) as { direction: string; body: string | null }[]).map((row) => `${row.direction === "in" ? "Customer" : "LYNVO"}: ${row.body ?? ""}`).join("\n");
  return summariseConversation(transcript);
}
