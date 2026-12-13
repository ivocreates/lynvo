import "server-only";

import { createAdminClient } from "@/lib/db/server";
import { getAiBinding } from "@/lib/db/cloudflare";
import { getAppUrl } from "@/lib/env";
import { summariseConversation } from "@/lib/ai";
import { last10, toE164Digits, twilioEnv } from "@/lib/growth/config";

/**
 * Phone IVR and AI receptionist as TwiML: works with Twilio and with
 * TwiML-compatible providers (Telnyx TeXML, SignalWire). The number's
 * "A call comes in" webhook points at /api/voice/incoming?key=<secret>.
 *
 * Outbound AI cold calls are deliberately not built: India's TRAI rules and
 * the US TCPA restrict automated / AI-voice calls to people who haven't
 * agreed to them. Click-to-call (a person talking) is below.
 */

export const escapeXml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export const twiml = (inner: string) =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`, { headers: { "Content-Type": "text/xml; charset=utf-8" } });

// The webhook key is one fixed value per company; the voice route sets it once
// it has checked the incoming request, so building TwiML URLs can stay synchronous.
let webhookKey = "";
export const setVoiceKey = (key: string) => {
  webhookKey = key;
};

export function voiceUrl(step: string, extra: Record<string, string> = {}) {
  const params = new URLSearchParams({ key: webhookKey, ...extra });
  return escapeXml(`${getAppUrl()}/api/voice/${step}?${params}`);
}

export type Turn = { role: "caller" | "assistant"; text: string };

export async function sessionFor(callId: string, from: string, to: string) {
  const db = createAdminClient();
  const { data } = await db.from("voice_sessions").select("*").eq("provider", "twilio").eq("call_id", callId).maybeSingle();
  if (data) return data as { id: string; transcript: Turn[]; lead_id: string | null; from_number: string | null };
  const { data: created } = await db
    .from("voice_sessions")
    .insert({ provider: "twilio", call_id: callId, from_number: from || null, to_number: to || null, transcript: [] })
    .select("*")
    .single();
  return created as { id: string; transcript: Turn[]; lead_id: string | null; from_number: string | null };
}

export async function appendTurns(sessionId: string, turns: Turn[], extra: Record<string, unknown> = {}) {
  const db = createAdminClient();
  const { data } = await db.from("voice_sessions").select("transcript").eq("id", sessionId).single();
  const transcript = [...(((data as { transcript: Turn[] } | null)?.transcript ?? []) as Turn[]), ...turns].slice(-40);
  await db.from("voice_sessions").update({ transcript, updated_at: new Date().toISOString(), ...extra }).eq("id", sessionId);
  return transcript;
}

/** Voicemail → text with Whisper on Workers AI (free allowance). */
export async function transcribeRecording(recordingUrl: string) {
  const ai = getAiBinding();
  if (!ai || !/^https:\/\//.test(recordingUrl)) return "";
  const { accountSid, authToken } = await twilioEnv();
  const headers: Record<string, string> = accountSid && authToken ? { Authorization: `Basic ${btoa(`${accountSid}:${authToken}`)}` } : {};
  try {
    const response = await fetch(`${recordingUrl}${/\.(mp3|wav)$/.test(recordingUrl) ? "" : ".mp3"}`, { headers });
    if (!response.ok) return "";
    const audio = new Uint8Array(await response.arrayBuffer());
    if (audio.byteLength > 8 * 1024 * 1024) return "";
    let binary = "";
    for (let index = 0; index < audio.length; index += 0x8000) binary += String.fromCharCode(...audio.subarray(index, index + 0x8000));
    const result = (await ai.run("@cf/openai/whisper-large-v3-turbo", { audio: btoa(binary) })) as { text?: string };
    return (result?.text ?? "").trim();
  } catch (error) {
    console.warn("[voice] transcription failed:", error instanceof Error ? error.message : error);
    return "";
  }
}

/** End of a call: summary on the session, a lead for new callers, and an activity on the timeline. */
export async function closeSession(callId: string, details: { status: string; duration: number; from: string; to: string; recordingUrl?: string }) {
  const db = createAdminClient();
  const { data } = await db.from("voice_sessions").select("*").eq("provider", "twilio").eq("call_id", callId).maybeSingle();
  const session = data as { id: string; transcript: Turn[]; lead_id: string | null; voicemail_url: string | null; summary: string | null } | null;

  // Match the caller to a lead.
  const tail = last10(details.from);
  let leadId = session?.lead_id ?? null;
  if (!leadId && tail.length >= 8) {
    const { data: candidates } = await db.from("crm_leads").select("id, phone").ilike("phone", `%${tail.slice(-4)}%`).limit(50);
    leadId = ((candidates ?? []) as { id: string; phone: string | null }[]).find((lead) => last10(lead.phone) === tail)?.id ?? null;
  }

  const transcript = (session?.transcript ?? []).map((turn) => `${turn.role === "caller" ? "Caller" : "LYNVO assistant"}: ${turn.text}`).join("\n");
  let summary = session?.summary ?? "";
  let fields: { company: string; name: string; need: string; priority: "high" | "medium" | "low"; interests: string[] } | null = null;
  if (transcript.trim().length > 20 && !summary) {
    try {
      const result = await summariseConversation(transcript);
      summary = result.summary;
      fields = result;
    } catch {
      summary = transcript.slice(0, 600);
    }
  }

  // Someone who talked to the assistant or left a message is worth a lead; a silent hang-up isn't.
  if (!leadId && (summary || session?.voicemail_url) && tail.length >= 8) {
    const { data: lead } = await db
      .from("crm_leads")
      .insert({
        company: fields?.company || fields?.name || `Caller +${toE164Digits(details.from)}`,
        contact_name: fields?.name || null,
        phone: details.from,
        source: "ivr",
        status: "new",
        priority: fields?.priority ?? "high",
        interests: fields?.interests ?? [],
        research_notes: [fields?.need, summary].filter(Boolean).join("\n\n").slice(0, 4000) || null,
        next_follow_up: new Date().toISOString().slice(0, 10),
      })
      .select("id")
      .single();
    leadId = (lead as { id: string } | null)?.id ?? null;
  }

  let activityId: string | null = null;
  if (leadId) {
    const { data: activity } = await db
      .from("crm_activities")
      .insert({
        lead_id: leadId,
        kind: "call",
        outcome: summary || session?.voicemail_url ? "callback" : details.duration > 0 ? null : "no_answer",
        summary: (`Incoming call (${details.duration}s)` + (summary ? `: ${summary}` : session?.voicemail_url ? ": left a voicemail" : "")).slice(0, 2000),
        occurred_at: new Date().toISOString(),
        duration_seconds: details.duration || null,
        direction: "inbound",
        recording_url: session?.voicemail_url ?? (details.recordingUrl && /^https:\/\//.test(details.recordingUrl) ? details.recordingUrl : null),
        provider: "twilio",
        provider_call_id: callId,
        // Someone who spoke to the assistant or left a message gets a call back today.
        follow_up_on: summary || session?.voicemail_url ? new Date().toISOString().slice(0, 10) : null,
      })
      .select("id")
      .single();
    activityId = (activity as { id: string } | null)?.id ?? null;
  }

  if (session) await db.from("voice_sessions").update({ summary: summary || null, lead_id: leadId, updated_at: new Date().toISOString() }).eq("id", session.id);

  const { data: seen } = await db.from("telephony_calls").select("id").eq("provider", "twilio").eq("provider_call_id", callId).maybeSingle();
  if (!seen) {
    await db.from("telephony_calls").insert({
      provider: "twilio",
      provider_call_id: callId,
      direction: "inbound",
      from_number: details.from.slice(0, 40) || null,
      to_number: details.to.slice(0, 40) || null,
      status: details.status.slice(0, 40) || null,
      started_at: new Date(Date.now() - details.duration * 1000).toISOString(),
      duration_seconds: details.duration || null,
      recording_url: session?.voicemail_url ?? null,
      lead_id: leadId,
      activity_id: activityId,
    });
  }
}

// ---------------------------------------------------------------- click-to-call

/**
 * Rings the team member's own phone first; when they pick up, Twilio dials
 * the lead and connects them. The lead sees the business number. The
 * outcome is logged by the caller as usual (Call mode / lead page).
 */
export async function clickToCall(agentPhone: string, leadPhone: string, leadName: string) {
  const { accountSid, authToken, number } = await twilioEnv();
  if (!accountSid || !authToken || !number) return { ok: false as const, message: "Click-to-call isn't set up (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_NUMBER)." };
  const agent = `+${toE164Digits(agentPhone)}`;
  const lead = `+${toE164Digits(leadPhone)}`;
  if (agent.length < 11) return { ok: false as const, message: "Add your mobile number to My profile first: the call rings you, then connects the lead." };
  if (lead.length < 11) return { ok: false as const, message: "This lead has no valid phone number." };
  const body = new URLSearchParams({
    To: agent,
    From: number,
    Twiml: `<Response><Say>Connecting you to ${escapeXml(leadName.slice(0, 80))}.</Say><Dial callerId="${escapeXml(number)}" record="record-from-answer-dual">${escapeXml(lead)}</Dial></Response>`,
  });
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Calls.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${accountSid}:${authToken}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = (await response.json().catch(() => ({}))) as { sid?: string; message?: string };
  if (!response.ok || !data.sid) return { ok: false as const, message: `Twilio refused the call: ${data.message ?? response.status}` };
  return { ok: true as const, message: "Your phone will ring now. Pick up and you'll be connected to the lead." };
}
