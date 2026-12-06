import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getStudioUrl, getTechUrl } from "@/lib/env";
import { siteForHost } from "@/lib/sites";
import { getBlogPosts, getProjects, getServices } from "@/lib/queries";

const STUDIO_ROUTES = ["", "/about", "/services", "/archive", "/blog", "/team", "/careers", "/reviews", "/contact"];
const TECH_ROUTES = ["", "/services", "/products", "/security", "/work", "/contact"];

// Lists every published service, project and article, so new pages are found without waiting for links.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = siteForHost(headers().get("host"));
  if (site === "app") return [];

  const isTech = site === "tech";
  const baseUrl = (isTech ? getTechUrl() : getStudioUrl()).replace(/\/$/, "");
  const [services, projects, posts] = await Promise.all([
    getServices(isTech ? "tech" : "studio"),
    getProjects(isTech ? "tech" : "studio"),
    isTech ? Promise.resolve([]) : getBlogPosts("studio"),
  ]);
  const now = new Date();
  const lastModified = (row: { updated_at?: string | null }) => (row.updated_at ? new Date(row.updated_at) : now);

  return [
    ...(isTech ? TECH_ROUTES : STUDIO_ROUTES).map((route) => ({
      url: `${baseUrl}${route}`,
      lastModified: now,
      changeFrequency: route === "" ? ("weekly" as const) : ("monthly" as const),
      priority: route === "" ? 1 : route === "/services" ? 0.9 : 0.6,
    })),
    ...services.map((service) => ({
      url: `${baseUrl}/services/${service.slug}`,
      lastModified: lastModified(service as { updated_at?: string }),
      changeFrequency: "monthly" as const,
      priority: 0.9,
    })),
    ...(isTech
      ? []
      : projects.map((project) => ({
          url: `${baseUrl}/archive/${project.slug}`,
          lastModified: lastModified(project as { updated_at?: string }),
          changeFrequency: "yearly" as const,
          priority: 0.5,
        }))),
    ...posts.map((post) => ({
      url: `${baseUrl}/blog/${post.slug}`,
      lastModified: lastModified(post as { updated_at?: string }),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
