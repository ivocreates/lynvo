import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/db/server";
import { getStudioUrl } from "@/lib/env";

/**
 * One-click unsubscribe (RFC 8058): mail apps POST here from the
 * List-Unsubscribe header. A GET (someone opening the link) goes to the
 * preferences page instead, so link scanners never unsubscribe anyone.
 */
export async function POST(_request: Request, { params }: { params: { token: string } }) {
  if (/^[a-f0-9]{64}$/.test(params.token)) {
    await createAdminClient().from("subscribers").update({ status: "unsubscribed", updated_at: new Date().toISOString() }).eq("token", params.token);
  }
  return new NextResponse(null, { status: 204 });
}

export function GET(_request: Request, { params }: { params: { token: string } }) {
  return NextResponse.redirect(`${getStudioUrl()}/unsubscribe/${encodeURIComponent(params.token)}`, 303);
}
