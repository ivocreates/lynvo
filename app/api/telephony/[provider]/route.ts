import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/db/server";

/**
 * Call events from a cloud phone system (Exotel, MyOperator, Superfone,
 * Knowlarity, Plivo, Twilio, or a SIM-forwarding app). Point the provider's
 * "call completed" webhook at:
 *
 *   https://app.lynvo.studio/api/telephony/<provider>?key=<TELEPHONY_WEBHOOK_SECRET>
 *
 * (or send the secret in an X-Webhook-Secret header). JSON and form posts
 * are both accepted; common field names from each provider are mapped below.
 * Each call is stored once (provider + call id), matched to a lead by the
 * customer's last 10 digits and logged on that lead's timeline.
 */

export const dynamic = "force-dynamic";

const pick = (body: Record<string, unknown>, ...keys: string[]) => {
  for (const key of keys) {
    const value = body[key] ?? body[key.toLowerCase()];
    if (value !== undefined && value !== null && String(value).trim() !== "") return String(value).trim();
  }
  return "";
};

const last10 = (value: string) => value.replace(/\D/g, "").slice(-10);

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get("content-type") ?? "";
  const raw = await request.text();
  if (raw.length > 64_000) return {};
  if (type.includes("json")) {
    try {
      const parsed = JSON.parse(raw);
      // Some providers wrap the call: { data: {...} } or { call: {...} }.
      return (parsed?.data ?? parsed?.call ?? parsed ?? {}) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

async function handle(request: Request, provider: string) {
  const secret = process.env.TELEPHONY_WEBHOOK_SECRET;
  if (!secret || secret.length < 16) return NextResponse.json({ ok: false, error: "not configured" }, { status: 503 });
  const url = new URL(request.url);
  const given = request.headers.get("x-webhook-secret") ?? url.searchParams.get("key") ?? "";
  if (!timingSafeEqual(given, secret)) return NextResponse.json({ ok: false }, { status: 401 });

  const body = request.method === "GET" ? Object.fromEntries(url.searchParams) : await readBody(request);
  const name = provider.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 30) || "generic";
  const callId = pick(body, "CallSid", "call_id", "callId", "uuid", "call_uuid", "CallUUID", "id", "unique_id").slice(0, 120);
  const from = pick(body, "From", "CallFrom", "caller", "caller_number", "from", "customer_number", "source");
  const to = pick(body, "To", "CallTo", "DialWhomNumber", "to", "destination", "called_number", "receiver");
  const rawDirection = pick(body, "Direction", "direction", "call_type", "CallType", "type").toLowerCase();
  const direction = /in/.test(rawDirection) && !/outbound/.test(rawDirection) ? "inbound" : "outbound";
  const duration = Math.max(0, Math.round(Number(pick(body, "DialCallDuration", "conversation_duration", "billsec", "Duration", "duration", "call_duration", "talk_time") || 0))) || 0;
  const status = pick(body, "DialCallStatus", "Status", "status", "call_status", "CallStatus").toLowerCase().slice(0, 40);
  const recording = pick(body, "RecordingUrl", "recording_url", "recording", "RecordUrl");
  const startedRaw = pick(body, "StartTime", "start_time", "started_at", "created_at", "timestamp");
  const agentNumber = pick(body, "AgentNumber", "agent_number", "agent", "DialWhomNumber");
  const startedAt = startedRaw && !Number.isNaN(Date.parse(startedRaw)) ? new Date(startedRaw).toISOString() : new Date().toISOString();
  const customer = direction === "inbound" ? from : to;
  if (!callId && !customer) return NextResponse.json({ ok: false, error: "missing call details" }, { status: 400 });

  const system = createAdminClient();
  if (callId) {
    const { data: seen } = await system.from("telephony_calls").select("id").eq("provider", name).eq("provider_call_id", callId).maybeSingle();
    if (seen) return NextResponse.json({ ok: true, duplicate: true });
  }

  // Customer -> lead, agent number -> team member (by the phone on their profile).
  let leadId: string | null = null;
  const customerDigits = last10(customer);
  if (customerDigits.length >= 8) {
    const { data: candidates } = await system.from("crm_leads").select("id, phone").ilike("phone", `%${customerDigits.slice(-4)}%`).limit(50);
    leadId = ((candidates ?? []) as { id: string; phone: string | null }[]).find((lead) => last10(lead.phone ?? "") === customerDigits)?.id ?? null;
  }
  let agentId: string | null = null;
  const agentDigits = last10(agentNumber || (direction === "inbound" ? to : from));
  if (agentDigits.length >= 8) {
    const { data: staff } = await system.from("profiles").select("id, phone").neq("role", "client").ilike("phone", `%${agentDigits.slice(-4)}%`).limit(20);
    agentId = ((staff ?? []) as { id: string; phone: string | null }[]).find((person) => last10(person.phone ?? "") === agentDigits)?.id ?? null;
  }

  const answered = duration > 0 && !/no.?answer|busy|fail|cancel|missed/.test(status);
  let activityId: string | null = null;
  if (leadId) {
    const minutes = Math.floor(duration / 60);
    const { data: activity } = await system
      .from("crm_activities")
      .insert({
        lead_id: leadId,
        kind: "call",
        outcome: answered ? null : status.includes("busy") ? "busy" : "no_answer",
        summary: `${direction === "inbound" ? "Incoming" : "Outgoing"} call via ${name}${answered ? ` · ${minutes ? `${minutes}m ` : ""}${duration % 60}s` : ` · ${status || "not answered"}`}`,
        occurred_at: startedAt,
        duration_minutes: answered ? Math.max(1, Math.round(duration / 60)) : null,
        duration_seconds: duration || null,
        direction,
        recording_url: /^https?:\/\//.test(recording) ? recording.slice(0, 1000) : null,
        provider: name,
        provider_call_id: callId || null,
        created_by: agentId,
      })
      .select("id")
      .maybeSingle();
    activityId = (activity as { id: string } | null)?.id ?? null;
  }

  await system.from("telephony_calls").insert({
    provider: name,
    provider_call_id: callId || null,
    direction,
    from_number: from.slice(0, 40) || null,
    to_number: to.slice(0, 40) || null,
    status: status || null,
    started_at: startedAt,
    duration_seconds: duration || null,
    recording_url: /^https?:\/\//.test(recording) ? recording.slice(0, 1000) : null,
    agent_id: agentId,
    lead_id: leadId,
    activity_id: activityId,
  });

  return NextResponse.json({ ok: true, matched: Boolean(leadId) });
}

export async function POST(request: Request, { params }: { params: { provider: string } }) {
  return handle(request, params.provider);
}

/** Some providers (and SIM-forwarding apps) can only send GET callbacks. */
export async function GET(request: Request, { params }: { params: { provider: string } }) {
  return handle(request, params.provider);
}
