import { NextResponse } from "next/server";
import { getCurrentProfile, hasRole } from "@/lib/auth";
import { getAppUrl } from "@/lib/env";
import { getSecret } from "@/lib/secrets";
import { DRIVE_SCOPES } from "@/lib/growth/drive";

/** Admin only: send the browser to Google to allow access to the company Drive. */
export async function GET() {
  const app = getAppUrl().replace(/\/+$/, "");
  const profile = await getCurrentProfile();
  if (!profile || !hasRole(profile, "admin")) return NextResponse.redirect(`${app}/admin?denied=1`);
  const clientId = await getSecret("GOOGLE_CLIENT_ID");
  if (!clientId) return NextResponse.redirect(`${app}/admin/growth/connections?drive=missing-client#drive`);
  const state = crypto.randomUUID();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${app}/api/drive/callback`,
    response_type: "code",
    scope: DRIVE_SCOPES.join(" "),
    access_type: "offline",
    // Always ask, so Google sends a refresh token even on a reconnect.
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  }).toString();
  const response = NextResponse.redirect(url.toString());
  response.cookies.set("drive_oauth_state", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/drive", maxAge: 600 });
  return response;
}
