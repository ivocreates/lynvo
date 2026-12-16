import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getAppUrl, getStudioUrl, getTechUrl } from "@/lib/env";
import { siteForHost } from "@/lib/sites";

export default function robots(): MetadataRoute.Robots {
  const site = siteForHost(headers().get("host"));

  // The platform must never be indexed.
  if (site === "app") {
    return { rules: [{ userAgent: "*", disallow: "/" }], host: getAppUrl() };
  }

  const baseUrl = site === "tech" ? getTechUrl() : getStudioUrl();
  const disallow = ["/admin/", "/staff/", "/client/", "/api/"];
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow },
      // GEO: AI search and answer engines may read the public site, so ChatGPT, Claude,
      // Perplexity, Gemini and Copilot can recommend and cite LYNVO. (Cloudflare's
      // "Block AI bots" setting adds its own rules above these; see docs/for-ivo/SETUP-CHECKLIST.md section 11.)
      {
        userAgent: ["OAI-SearchBot", "ChatGPT-User", "GPTBot", "Claude-SearchBot", "Claude-User", "ClaudeBot", "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot", "Applebot-Extended", "bingbot", "DuckAssistBot"],
        allow: ["/", "/llms.txt"],
        disallow,
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
