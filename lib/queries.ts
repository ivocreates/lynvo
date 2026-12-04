import { createAdminClient, createClient } from "@/lib/db/server";

/**
 * Generic safe select: returns [] instead of throwing when the database
 * isn't reachable yet, so the UI still renders during local setup.
 * Failures are logged because an empty page is otherwise indistinguishable
 * from a missing env var or a blocking RLS policy in production.
 */
async function safeSelect<T>(table: string, build: (q: any) => any): Promise<T[]> {
  try {
    const db = createClient();
    const query = build(db.from(table));
    const { data, error } = await query;
    if (error) {
      console.error(`[queries] select from "${table}" failed:`, error.code, error.message);
      return [];
    }
    return (data ?? []) as T[];
  } catch (error) {
    // Next.js signals a static-render bailout by throwing; it must propagate.
    if ((error as { digest?: string })?.digest === "DYNAMIC_SERVER_USAGE") throw error;
    console.error(`[queries] select from "${table}" threw:`, (error as Error).message);
    return [];
  }
}

export type Service = {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  active: boolean;
  featured: boolean;
  content: Record<string, unknown> | null;
  tags: string[] | null;
  image_url: string | null;
};

export type Project = {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  status: string;
  category: string | null;
  industry: string | null;
  content: Record<string, unknown> | null;
  tags: string[] | null;
  image_url: string | null;
  featured: boolean;
  // migration 0006
  kind?: string | null;
  live_url?: string | null;
  video_url?: string | null;
  gallery?: string[] | null;
  client_name?: string | null;
};

export type Product = {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  category: string | null;
  built_for: string | null;
  product_url: string | null;
  video_url: string | null;
  image_url: string | null;
  gallery: string[] | null;
  featured: boolean;
};

export type WorkCategory = { id: string; slug: string; label: string; description: string | null };

export type BlogPost = {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  status: string;
  published_at: string | null;
  content: string | null;
  tags: string[] | null;
  cover_image_url: string | null;
};

export type TeamMember = {
  id: string;
  display_name: string;
  role: string | null;
  is_active: boolean;
  bio: string | null;
  skills: string[] | null;
  social_links: Record<string, string> | null;
  image_url: string | null;
};

export type Review = {
  id: string;
  author_name: string;
  content: string;
  status: string;
  featured: boolean;
  author_role?: string | null;
  rating?: number | null;
  project_label?: string | null;
};

export type Stat = {
  id: string;
  label: string;
  value: string;
  suffix: string | null;
  active: boolean;
};

export type SiteSetting = { key: string; value: { text?: string } | null };
export type SocialLink = { id: string; platform: string; url: string };

export type JobOpening = {
  id: string;
  slug: string;
  title: string;
  employment_type: string;
  department: string | null;
  location: string | null;
  excerpt: string | null;
  description: string | null;
  responsibilities: string[] | null;
  requirements: string[] | null;
  is_open: boolean;
};

export type Faq = {
  id: string;
  question: string;
  answer: string;
  category: string;
};

export type PublicSite = "studio" | "tech";

/**
 * Rows for one public site ('studio' or 'tech', plus 'both'). Falls back to an
 * unfiltered read when the `site` column does not exist yet (before 0031).
 */
async function siteSelect<T>(table: string, site: PublicSite, build: (q: any) => any): Promise<T[]> {
  try {
    const db = createClient();
    const { data, error } = await build(db.from(table)).in("site", [site, "both"]);
    if (!error) return (data ?? []) as T[];
    if (error.code !== "42703") console.error(`[queries] select from "${table}" failed:`, error.code, error.message);
  } catch (error) {
    if ((error as { digest?: string })?.digest === "DYNAMIC_SERVER_USAGE") throw error;
  }
  // The tech site has nothing to show until its rows exist.
  return site === "studio" ? safeSelect<T>(table, build) : [];
}

export const getServices = (site: PublicSite = "studio") =>
  siteSelect<Service>("services", site, (q) => q.select("*").eq("active", true).order("order", { ascending: true }));

export const getProjects = (site: PublicSite = "studio") =>
  siteSelect<Project>("projects", site, (q) => q.select("*").eq("status", "published").order("created_at", { ascending: false }));

export const getProducts = () => safeSelect<Product>("products", (q) => q.select("*").eq("status", "published").order("order", { ascending: true }));

export const getWorkCategories = () => safeSelect<WorkCategory>("work_categories", (q) => q.select("id, slug, label, description").eq("active", true).order("order", { ascending: true }));

export const getBlogPosts = (site: PublicSite = "studio") =>
  siteSelect<BlogPost>("blog_posts", site, (q) => q.select("*").eq("status", "published").order("published_at", { ascending: false }));

/**
 * Public team: employees an admin has switched on (People → On website),
 * in their chosen order, then manual entries from Websites → Team page.
 * Profiles are private, so this reads them with the system client and picks
 * only the public columns.
 */
export async function getTeamMembers(): Promise<TeamMember[]> {
  const manual = await safeSelect<TeamMember>("team_members", (q) => q.select("*").eq("is_active", true).order("order", { ascending: true }));

  let employees: TeamMember[] = [];
  try {
    const { data, error } = await createAdminClient()
      .from("profiles")
      .select("id, display_name, email, title, public_title, bio, skills, avatar_url, social_links, website_order")
      .eq("show_on_website", true)
      .eq("is_active", true)
      .neq("role", "client")
      .order("website_order", { ascending: true })
      .order("display_name", { ascending: true });
    if (error) console.error("[queries] team profiles failed (has migration 0004 run?):", error.message);
    employees = ((data ?? []) as Record<string, any>[])
      .filter((row) => row.display_name)
      .map((row) => ({
        id: `profile-${row.id}`,
        display_name: String(row.display_name),
        role: row.public_title || row.title || null,
        is_active: true,
        bio: row.bio ?? null,
        skills: Array.isArray(row.skills) ? row.skills : null,
        social_links: row.social_links && typeof row.social_links === "object" ? row.social_links : null,
        image_url: row.avatar_url ?? null,
      }));
  } catch (error) {
    if ((error as { digest?: string })?.digest === "DYNAMIC_SERVER_USAGE") throw error;
    console.error("[queries] team profiles failed:", error);
  }

  // A person added both ways appears once, as their employee profile.
  const names = new Set(employees.map((member) => member.display_name.trim().toLowerCase()));
  return [...employees, ...manual.filter((member) => !names.has(member.display_name.trim().toLowerCase()))];
}

export const getReviews = () =>
  safeSelect<Review>("reviews", (q) => q.select("*").eq("status", "approved"));

export const getStats = () =>
  safeSelect<Stat>("stats", (q) => q.select("*").eq("active", true).order("order", { ascending: true }));

export const getSiteSettings = () =>
  safeSelect<SiteSetting>("site_settings", (q) => q.select("key, value"));

export const getSocialLinks = () =>
  safeSelect<SocialLink>("social_links", (q) => q.select("id, platform, url").eq("active", true).order("order", { ascending: true }));

export const getJobOpenings = () =>
  safeSelect<JobOpening>("job_openings", (q) => q.select("*").eq("is_open", true).order("order", { ascending: true }));

export const getFaqs = (category = "contact", site: PublicSite = "studio") =>
  siteSelect<Faq>("faqs", site, (q) =>
    q.select("id, question, answer, category").eq("active", true).eq("category", category).order("order", { ascending: true })
  );

/** Flattens the site_settings key/value rows into a plain lookup object. */
export function settingsMap(rows: SiteSetting[]): Record<string, string> {
  return Object.fromEntries(rows.map((row) => [row.key, row.value?.text ?? ""]));
}
