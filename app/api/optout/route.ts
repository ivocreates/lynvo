import { NextResponse } from "next/server";
import { suppress, verifyOptOut } from "@/lib/compliance";
import { getStudioUrl } from "@/lib/env";

/**
 * One-click opt-out for outreach email (RFC 8058): Gmail, Yahoo and Outlook
 * POST here from the List-Unsubscribe header. A GET (someone opening the
 * link) shows the confirmation page instead, so link scanners never opt
 * anyone out.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const email = url.searchParams.get("e") ?? "";
  if (await verifyOptOut(email, url.searchParams.get("t") ?? "")) await suppress(email, "opt_out", { source: "one-click unsubscribe" });
  return new NextResponse(null, { status: 204 });
}

export function GET(request: Request) {
  const url = new URL(request.url);
  return NextResponse.redirect(`${getStudioUrl()}/optout${url.search}`, 303);
}
