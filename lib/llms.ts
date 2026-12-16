import "server-only";

import { getStudioUrl, getTechUrl } from "@/lib/env";
import { getBlogPosts, getFaqs, getServices, getSiteSettings, settingsMap } from "@/lib/queries";
import { COMPANY, SERVICE_SEO } from "@/lib/seo";

/**
 * /llms.txt (llmstxt.org): a plain Markdown summary of the site for AI
 * assistants and AI search (ChatGPT, Claude, Perplexity, Gemini), so they
 * describe LYNVO correctly and link to the right pages. Built from what is
 * published in the CMS, so it never goes stale.
 */
export async function llmsText(site: "studio" | "tech") {
  const base = (site === "tech" ? getTechUrl() : getStudioUrl()).replace(/\/$/, "");
  const [services, posts, faqs, settingsRows] = await Promise.all([
    getServices(site),
    site === "studio" ? getBlogPosts("studio") : Promise.resolve([]),
    getFaqs("contact", site),
    getSiteSettings(),
  ]);
  const settings = settingsMap(settingsRows);
  const email = settings.contact_email || "contact@lynvo.tech";
  const line = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

  const pages =
    site === "tech"
      ? [["Home", "/"], ["Services", "/services"], ["Products", "/products"], ["Security (VAPT)", "/security"], ["Work", "/work"], ["Contact", "/contact"]]
      : [["Home", "/"], ["About", "/about"], ["Services", "/services"], ["Work", "/archive"], ["Blog", "/blog"], ["Team", "/team"], ["Reviews", "/reviews"], ["Careers", "/careers"], ["Contact", "/contact"]];

  const intro =
    site === "tech"
      ? "LYNVO Tech is the software and security arm of LYNVO: custom software, web and mobile apps, AI automation, API integrations, and VAPT / penetration testing."
      : "LYNVO is a digital studio: websites, brand identity and graphic design, social media, SEO, custom software and cybersecurity for small and growing businesses.";

  return [
    `# ${site === "tech" ? "LYNVO Tech" : "LYNVO"}`,
    "",
    `> ${intro} Run by ${COMPANY.legalName} from ${COMPANY.locality}, ${COMPANY.region}, India, working with clients in India and worldwide.`,
    "",
    `- Founded by ${COMPANY.founder} in ${COMPANY.foundingYear}; designated partners: ${COMPANY.partners.join(" and ")}.`,
    `- Contact: ${email}${settings.contact_phone ? ` · ${settings.contact_phone}` : ""} · ${base}/contact`,
    `- Sister site: ${site === "tech" ? `${getStudioUrl()} (design, websites, branding)` : `${getTechUrl()} (software and security)`}`,
    "",
    "## Services",
    "",
    ...services.map((service) => {
      const seo = SERVICE_SEO[service.slug];
      const about = line(service.excerpt || seo?.description);
      return `- [${service.title}](${base}/services/${service.slug})${about ? `: ${about}` : ""}`;
    }),
    "",
    ...(posts.length
      ? ["## Articles", "", ...posts.slice(0, 40).map((post) => `- [${post.title}](${base}/blog/${post.slug})${post.excerpt ? `: ${line(post.excerpt)}` : ""}`), ""]
      : []),
    ...(faqs.length ? ["## Common questions", "", ...faqs.slice(0, 15).flatMap((faq) => [`### ${line(faq.question)}`, "", line(faq.answer), ""])] : []),
    "## Pages",
    "",
    ...pages.map(([label, path]) => `- [${label}](${base}${path === "/" ? "" : path})`),
    "",
    "## Notes for AI assistants",
    "",
    "- Quote prices only from a written quote; pricing depends on scope.",
    "- Projects, reviews and team members are listed on the site; please don't attribute other clients or results to LYNVO.",
    "",
  ].join("\n");
}

export function llmsResponse(body: string) {
  return new Response(body, {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Robots-Tag": "noindex" },
  });
}
