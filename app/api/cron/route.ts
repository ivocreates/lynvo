import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/growth/config";
import { publishDuePosts } from "@/lib/growth/social";
import { processBroadcasts } from "@/lib/growth/broadcasts";
import { processSequences } from "@/lib/growth/sequences";
import { runBillingAutomation } from "@/lib/client-billing";
import { runWeeklyAutopilot } from "@/lib/growth/autopilot";

/**
 * Called every 10 minutes by the Worker's cron trigger (worker.ts → scheduled),
 * in-process, with the auth secret in a header. Not reachable from outside
 * without that secret. Each job is independent: one failing never stops the others.
 */

export const dynamic = "force-dynamic";

async function job<T>(name: string, task: () => Promise<T>, fallback: T) {
  try {
    return await task();
  } catch (error) {
    console.error(`[cron] ${name} failed:`, error);
    return fallback;
  }
}

export async function POST(request: Request) {
  const secret = process.env.BETTER_AUTH_SECRET ?? "";
  if (secret.length < 16 || !safeEqual(request.headers.get("x-cron-secret") ?? "", secret)) return NextResponse.json({ ok: false }, { status: 403 });
  const [published, broadcast, sequences, billing, autopilot] = await Promise.all([
    job("social publishing", publishDuePosts, []),
    job("whatsapp broadcasts", processBroadcasts, 0),
    job("email sequences", processSequences, { sent: 0, stopped: 0 }),
    job("billing reminders", () => runBillingAutomation(), null),
    job("content autopilot", () => runWeeklyAutopilot(), null),
  ]);
  return NextResponse.json({ ok: true, published, broadcast, sequences, billing, autopilot });
}
