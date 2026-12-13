import { NextResponse, type NextRequest } from "next/server";
import { getCurrentProfile, hasRole, recordAudit } from "@/lib/auth";
import { getAppUrl } from "@/lib/env";
import { setSecret } from "@/lib/secrets";
import { DriveError, ensureRoot, exchangeCode, saveDriveConfig } from "@/lib/growth/drive";

/** Google sends the admin back here with a code; keep the refresh token and set up the LYNVO OS folder. */
export async function GET(request: NextRequest) {
  const app = getAppUrl().replace(/\/+$/, "");
  const back = (status: string) => {
    const response = NextResponse.redirect(`${app}/admin/growth/connections?drive=${encodeURIComponent(status)}#drive`);
    response.cookies.set("drive_oauth_state", "", { path: "/api/drive", maxAge: 0 });
    return response;
  };
  const profile = await getCurrentProfile();
  if (!profile || !hasRole(profile, "admin")) return NextResponse.redirect(`${app}/admin?denied=1`);
  const params = request.nextUrl.searchParams;
  if (params.get("error")) return back(params.get("error") === "access_denied" ? "cancelled" : "error");
  const state = request.cookies.get("drive_oauth_state")?.value;
  const code = params.get("code");
  if (!state || state !== params.get("state") || !code) return back("expired");
  if (!(params.get("scope") ?? "").includes("auth/drive")) return back("no-drive-scope");

  try {
    const tokens = await exchangeCode(code, `${app}/api/drive/callback`);
    if (!tokens.refresh_token) return back("no-refresh-token");
    const info = (await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${tokens.access_token}` } })
      .then((response) => response.json())
      .catch(() => ({}))) as { email?: string };
    await setSecret("GOOGLE_DRIVE_REFRESH_TOKEN", tokens.refresh_token, profile.id);
    const rootId = await ensureRoot();
    await saveDriveConfig({ email: info.email ?? null, rootId, connectedAt: new Date().toISOString() });
    await recordAudit("connect", "google_drive", null, { email: info.email ?? null });
    return back("connected");
  } catch (error) {
    console.warn("drive connect failed", error instanceof Error ? error.message : error);
    return back(error instanceof DriveError ? "error" : "error");
  }
}
