import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/growth/config";
import { publishDuePosts } from "@/lib/growth/social";

/**
 * Called every 10 minutes by the Worker's cron trigger (worker.ts → scheduled),
 * in-process, with the auth secret in a header. Not reachable from outside
 * without that secret.
 */

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const secret = process.env.BETTER_AUTH_SECRET ?? "";
  if (secret.length < 16 || !safeEqual(request.headers.get("x-cron-secret") ?? "", secret)) return NextResponse.json({ ok: false }, { status: 403 });
  const published = await publishDuePosts().catch((error) => {
    console.error("[cron] publishing failed:", error);
    return [];
  });
  return NextResponse.json({ ok: true, published });
}
