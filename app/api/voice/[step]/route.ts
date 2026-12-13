import { assistantReply } from "@/lib/ai";
import { getGrowthConfig, safeEqual, voiceSecret, type GrowthConfig } from "@/lib/growth/config";
import { appendTurns, closeSession, escapeXml, sessionFor, transcribeRecording, twiml, setVoiceKey, voiceUrl, type Turn } from "@/lib/growth/voice";
import { createAdminClient } from "@/lib/db/server";

/**
 * Phone IVR + AI receptionist (TwiML). Set on the phone number:
 *   A call comes in  → POST https://app.lynvo.studio/api/voice/incoming?key=<TELEPHONY_WEBHOOK_SECRET>
 *   Call status      → POST https://app.lynvo.studio/api/voice/status?key=<TELEPHONY_WEBHOOK_SECRET>
 * Steps: incoming → menu → (forward | ai | voicemail | message) → recorded / status.
 */

export const dynamic = "force-dynamic";

const MAX_AI_TURNS = 8;

async function params(request: Request) {
  const url = new URL(request.url);
  const form = request.method === "POST" ? Object.fromEntries(new URLSearchParams(await request.text())) : {};
  return { url, body: { ...Object.fromEntries(url.searchParams), ...form } as Record<string, string> };
}

function say(config: GrowthConfig, text: string) {
  return `<Say voice="${escapeXml(config.ivr.voice || "alice")}" language="${escapeXml(config.ivr.language || "en-IN")}">${escapeXml(text)}</Say>`;
}

function menuPrompt(config: GrowthConfig) {
  return config.ivr.options
    .filter((option) => /^[0-9]$/.test(option.digit) && option.label.trim())
    .map((option) => `To ${option.label.replace(/^to\s+/i, "")}, press ${option.digit}.`)
    .join(" ");
}

function voicemail(config: GrowthConfig, intro = "Please leave your name, your business and what you need after the beep. We'll call you back.") {
  return `${say(config, intro)}<Record maxLength="120" playBeep="true" timeout="5" action="${voiceUrl("recorded")}" />${say(config, "We didn't get a message. Goodbye.")}<Hangup/>`;
}

function forward(config: GrowthConfig, number: string) {
  const target = (number || config.ivr.forwardTo).replace(/[^\d+]/g, "");
  if (target.length < 8) return voicemail(config, "Our team can't take the call right now.");
  return `${say(config, "Connecting you to our team. This call may be recorded.")}<Dial timeout="25" record="record-from-answer-dual" action="${voiceUrl("dialed")}">${escapeXml(target)}</Dial>`;
}

function aiGather(config: GrowthConfig, prompt: string, turn: number) {
  return `<Gather input="speech" speechTimeout="auto" timeout="6" language="${escapeXml(config.ivr.language || "en-IN")}" action="${voiceUrl("ai", { turn: String(turn) })}">${say(config, prompt)}</Gather><Redirect>${voiceUrl("ai", { turn: String(turn), silent: "1" })}</Redirect>`;
}

function fallback(config: GrowthConfig) {
  if (config.ivr.fallback === "forward") return forward(config, "");
  if (config.ivr.fallback === "voicemail") return voicemail(config);
  return aiGather(config, "I'm LYNVO's virtual assistant. How can we help you today?", 0);
}

async function handle(request: Request, step: string) {
  const secret = await voiceSecret();
  const { url, body } = await params(request);
  if (secret.length < 16 || !safeEqual(url.searchParams.get("key") ?? "", secret)) return new Response("Forbidden", { status: 403 });
  setVoiceKey(secret);

  const config = await getGrowthConfig();
  const callId = (body.CallSid || body.call_sid || body.CallUUID || "").slice(0, 120);
  const from = body.From || body.from || "";
  const to = body.To || body.to || "";

  switch (step) {
    case "incoming": {
      if (callId) await sessionFor(callId, from, to);
      const prompt = menuPrompt(config);
      if (!prompt) return twiml(`${say(config, config.ivr.greeting)}${fallback(config)}`);
      return twiml(
        `<Gather numDigits="1" timeout="6" action="${voiceUrl("menu")}">${say(config, `${config.ivr.greeting} ${prompt}`)}</Gather>${fallback(config)}`
      );
    }

    case "menu": {
      const option = config.ivr.options.find((entry) => entry.digit === (body.Digits ?? "").trim());
      if (!option) return twiml(`${say(config, "Sorry, that isn't an option.")}<Redirect>${voiceUrl("incoming")}</Redirect>`);
      if (callId) {
        const session = await sessionFor(callId, from, to);
        await createAdminClient().from("voice_sessions").update({ menu_choice: `${option.digit}: ${option.label}` }).eq("id", session.id);
      }
      if (option.action === "forward") return twiml(forward(config, option.target));
      if (option.action === "voicemail") return twiml(voicemail(config));
      if (option.action === "message") return twiml(`${say(config, option.target || "Thank you for calling.")}<Hangup/>`);
      return twiml(aiGather(config, `Sure. I'm LYNVO's virtual assistant. Tell me a little about your business and what you need.`, 0));
    }

    case "ai": {
      const turn = Number(url.searchParams.get("turn") ?? 0);
      const speech = (body.SpeechResult ?? "").trim();
      if (!speech) {
        if (url.searchParams.get("silent") && turn >= 1) return twiml(voicemail(config, "I couldn't hear you."));
        return twiml(aiGather(config, "Sorry, I didn't catch that. What can we help you with?", turn + 1));
      }
      const session = await sessionFor(callId, from, to);
      const history = await appendTurns(session.id, [{ role: "caller", text: speech.slice(0, 1000) }]);
      try {
        const reply = await assistantReply({
          channel: "phone",
          history: history.map((entry: Turn) => ({ role: entry.role === "caller" ? ("customer" as const) : ("assistant" as const), text: entry.text })),
        });
        // Caller is wrapping up: we already have their number, so confirm a call back rather than ask for voicemail.
        if (reply.done) {
          const goodbye = reply.reply.trim() || "Thank you. A member of our team will call you back on this number.";
          await appendTurns(session.id, [{ role: "assistant", text: goodbye }]);
          return twiml(`${say(config, goodbye)}${say(config, "Thank you for calling LYNVO. Goodbye.")}<Hangup/>`);
        }
        const text = reply.reply.trim() || "Let me connect you with our team.";
        await appendTurns(session.id, [{ role: "assistant", text }]);
        if (reply.handoff) {
          const handoff = config.ivr.forwardTo ? forward(config, "") : voicemail(config, "Please leave your name and number after the beep and a partner will call you back today.");
          return twiml(`${say(config, text)}${handoff}`);
        }
        if (turn + 1 >= MAX_AI_TURNS) return twiml(`${say(config, text)}${say(config, "Thank you for calling LYNVO. Goodbye.")}<Hangup/>`);
        return twiml(aiGather(config, text, turn + 1));
      } catch {
        return twiml(config.ivr.forwardTo ? forward(config, "") : voicemail(config, "Sorry, I'm having trouble right now."));
      }
    }

    case "dialed": {
      // After <Dial>: nobody answered → voicemail.
      const status = (body.DialCallStatus ?? "").toLowerCase();
      if (status === "completed" || status === "answered") return twiml("<Hangup/>");
      return twiml(voicemail(config, "Sorry, everyone is busy right now."));
    }

    case "recorded": {
      const recording = body.RecordingUrl ?? "";
      if (callId && /^https:\/\//.test(recording)) {
        const session = await sessionFor(callId, from, to);
        const text = await transcribeRecording(recording);
        await appendTurns(session.id, text ? [{ role: "caller", text: `(voicemail) ${text}` }] : [], { voicemail_url: recording.slice(0, 1000) });
      }
      return twiml(`${say(config, "Thank you. We'll call you back soon. Goodbye.")}<Hangup/>`);
    }

    case "status": {
      const status = (body.CallStatus ?? body.status ?? "").toLowerCase();
      if (callId && ["completed", "busy", "no-answer", "failed", "canceled"].includes(status)) {
        await closeSession(callId, { status, duration: Number(body.CallDuration ?? 0) || 0, from, to, recordingUrl: body.RecordingUrl });
      }
      return new Response("ok");
    }

    default:
      return new Response("Not found", { status: 404 });
  }
}

export async function POST(request: Request, { params: route }: { params: { step: string } }) {
  return handle(request, route.step);
}

export async function GET(request: Request, { params: route }: { params: { step: string } }) {
  return handle(request, route.step);
}
