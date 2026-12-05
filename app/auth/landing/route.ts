import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { ROLE_RANK } from "@/lib/roles";

export const dynamic = "force-dynamic";

/**
 * Sends a freshly authenticated user to the workspace their role belongs to.
 * The Android app opens here with ?source=android&v=<app version>; the version
 * is kept in a cookie so the app can offer an update when a newer APK is released.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.get("source") === "android") {
    const version = (params.get("v") ?? "1.0.0").replace(/[^\d.]/g, "").slice(0, 20) || "1.0.0";
    cookies().set("lynvo_app_version", version, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", secure: true });
  }

  const profile = await getCurrentProfile();

  if (!profile) redirect("/login");
  if (profile.role === "client") redirect("/client");
  redirect(ROLE_RANK[profile.role] < ROLE_RANK.editor ? "/staff" : "/admin");
}
