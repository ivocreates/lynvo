import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { isPlatformPath, isSharedPath, siteForHost, siteHosts } from "@/lib/sites";

function redirectToHost(request: NextRequest, host: string, pathname: string) {
  const url = new URL(request.nextUrl.toString());
  url.protocol = "https:";
  url.host = host;
  url.port = "";
  url.pathname = pathname;
  return NextResponse.redirect(url, 308);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const rawHost = (request.headers.get("host") ?? "").toLowerCase();
  const site = siteForHost(rawHost);
  const hosts = siteHosts();

  // www.lynvo.studio / www.lynvo.tech -> the bare domain (one canonical address for search engines).
  if (rawHost.startsWith("www.") && (site === "studio" || site === "tech")) {
    return redirectToHost(request, site === "studio" ? hosts.studio : hosts.tech, pathname);
  }

  if (site !== "any" && !isSharedPath(pathname)) {
    if (site === "app") {
      // The platform has no marketing pages of its own.
      // The platform's front door is the sign-in page.
      if (pathname === "/") return NextResponse.redirect(new URL(getSessionCookie(request) ? "/auth/landing" : "/login", request.url));
      if (pathname === "/tech" || pathname.startsWith("/tech/")) {
        return redirectToHost(request, hosts.tech, pathname.replace(/^\/tech/, "") || "/");
      }
      if (!isPlatformPath(pathname)) return redirectToHost(request, hosts.studio, pathname);
    }

    if (site === "studio") {
      if (isPlatformPath(pathname)) return redirectToHost(request, hosts.app, pathname);
      if (pathname === "/tech" || pathname.startsWith("/tech/")) {
        return redirectToHost(request, hosts.tech, pathname.replace(/^\/tech/, "") || "/");
      }
    }

    if (site === "tech") {
      if (isPlatformPath(pathname)) return redirectToHost(request, hosts.app, pathname);
      // Certificate verification and the careers board live on the studio site.
      if (pathname.startsWith("/verify/") || pathname === "/careers") {
        return redirectToHost(request, hosts.studio, pathname);
      }
      if (!pathname.startsWith("/tech")) {
        const url = request.nextUrl.clone();
        url.pathname = `/tech${pathname === "/" ? "" : pathname}`;
        return NextResponse.rewrite(url);
      }
    }
  }

  // Optimistic check only: pages still verify the session and role server-side.
  const guarded = /^\/(admin|staff|client)(\/|$)/.test(pathname);
  const publicAdmin =
    ["/admin/login", "/admin/reset-password", "/admin/update-password"].includes(pathname) ||
    // PDF renderer: print pages verify the signed rt token themselves (lib/print-access.ts).
    (pathname.startsWith("/admin/print/") && request.nextUrl.searchParams.has("rt"));
  if (guarded && !publicAdmin && !getSessionCookie(request)) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    login.searchParams.set("as", pathname.startsWith("/client") ? "client" : "team");
    if (pathname !== "/admin" && pathname !== "/client" && pathname !== "/staff") login.searchParams.set("next", pathname);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  // Everything except static build output and image optimisation.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
