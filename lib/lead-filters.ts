/**
 * Lead list filters, shared by the Leads page, its CSV export and bulk actions.
 * Every filter is a URL parameter, so a filtered view can be bookmarked or shared.
 */

export type LeadFilters = {
  q?: string;
  status?: string;
  source?: string;
  site?: string;
  owner?: string;
  region?: string;
  country?: string;
  has?: string[];
  missing?: string[];
  priority?: string;
  researched?: string;
  contacted?: string;
  view?: string;
  added?: string;
  sort?: string;
  /** Default: archived leads hidden. "only": just the archive. "all": both. */
  archived?: string;
};

export const ARCHIVE_REASONS = [
  { value: "closed", label: "Closed / lost" },
  { value: "unreachable", label: "Not reachable" },
  { value: "declined", label: "Declined" },
  { value: "low", label: "Low chance / skip" },
  { value: "other", label: "Other" },
] as const;
export const ARCHIVE_REASON_LABELS: Record<string, string> = Object.fromEntries(ARCHIVE_REASONS.map((entry) => [entry.value, entry.label]));

export const HAS_OPTIONS = [
  { value: "phone", label: "Phone number" },
  { value: "email", label: "Email" },
  { value: "website", label: "Website" },
  { value: "contact", label: "Contact person" },
  { value: "followup", label: "Follow-up date" },
] as const;

export const SORTS = [
  { value: "followup", label: "Follow-up first" },
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "company", label: "Business A–Z" },
  { value: "contacted", label: "Recently contacted" },
] as const;

const list = (value: string | string[] | undefined) => (Array.isArray(value) ? value : value ? [value] : []).flatMap((entry) => entry.split(",")).filter(Boolean);

export function readLeadFilters(params: Record<string, string | string[] | undefined>): LeadFilters {
  const one = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 100) || undefined;
  };
  return {
    q: one("q"),
    status: one("status"),
    source: one("source"),
    site: one("site"),
    owner: one("owner"),
    region: one("region"),
    country: one("country"),
    has: list(params.has).filter((entry) => HAS_OPTIONS.some((option) => option.value === entry)),
    missing: list(params.missing).filter((entry) => HAS_OPTIONS.some((option) => option.value === entry)),
    priority: one("priority"),
    researched: one("researched"),
    contacted: one("contacted"),
    view: one("view"),
    added: one("added"),
    sort: one("sort"),
    archived: one("archived"),
  };
}

const COLUMN: Record<string, string> = { phone: "phone", email: "email", website: "website", contact: "contact_name", followup: "next_follow_up" };

/** Applies the filters to a crm_leads query (the project's Supabase-style builder). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyLeadFilters<Q extends Record<string, any>>(query: Q, filters: LeadFilters, ctx: { me: string; today: string; openStatuses: string[] }): Q {
  let q = query as any;
  if (filters.archived === "only") q = q.not("archived_at", "is", null);
  else if (filters.archived !== "all") q = q.is("archived_at", null);
  if (filters.view === "due") q = q.lte("next_follow_up", ctx.today).in("status", ctx.openStatuses);
  if (filters.status === "open") q = q.in("status", ctx.openStatuses);
  else if (filters.status) q = q.eq("status", filters.status);
  if (filters.source) q = q.eq("source", filters.source);
  if (filters.site === "studio" || filters.site === "tech") q = q.eq("site", filters.site);
  if (filters.owner === "me") q = q.eq("owner_id", ctx.me);
  else if (filters.owner === "none") q = q.is("owner_id", null);
  else if (filters.owner && /^[\w-]{1,64}$/.test(filters.owner)) q = q.eq("owner_id", filters.owner);
  if (filters.region === "india") q = q.eq("country", "India");
  if (filters.region === "intl") q = q.neq("country", "India");
  if (filters.country) q = q.eq("country", filters.country);
  if (filters.priority) q = q.eq("priority", filters.priority);
  if (filters.researched === "yes") q = q.not("researched_at", "is", null);
  if (filters.researched === "no") q = q.is("researched_at", null);
  if (filters.contacted === "never") q = q.is("last_contacted_at", null);
  if (filters.contacted === "yes") q = q.not("last_contacted_at", "is", null);
  if (filters.added === "7d" || filters.added === "30d") {
    q = q.gte("created_at", new Date(Date.now() - (filters.added === "7d" ? 7 : 30) * 86_400_000).toISOString());
  }
  for (const key of filters.has ?? []) q = q.not(COLUMN[key], "is", null).neq(COLUMN[key], "");
  for (const key of filters.missing ?? []) q = q.or(`${COLUMN[key]}.is.null,${COLUMN[key]}.eq.`);
  if (filters.q) {
    const term = filters.q.replace(/[%,()\\_]/g, " ").trim();
    if (term) q = q.or(`company.ilike.%${term}%,contact_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%,city.ilike.%${term}%,industry.ilike.%${term}%,website.ilike.%${term}%`);
  }
  switch (filters.sort) {
    case "newest":
      q = q.order("created_at", { ascending: false });
      break;
    case "oldest":
      q = q.order("created_at", { ascending: true });
      break;
    case "company":
      q = q.order("company", { ascending: true });
      break;
    case "contacted":
      q = q.order("last_contacted_at", { ascending: false, nullsFirst: false });
      break;
    default:
      q = q.order("next_follow_up", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false });
  }
  return q as Q;
}

/** The current filters as a query string, with some changed. */
export function filterHref(base: string, filters: LeadFilters, patch: Partial<Record<keyof LeadFilters, string | string[] | null>> = {}) {
  const merged = { ...filters, ...patch } as Record<string, string | string[] | null | undefined>;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) {
    if (value === null || value === undefined || value === "" || (Array.isArray(value) && !value.length)) continue;
    params.set(key, Array.isArray(value) ? value.join(",") : value);
  }
  const text = params.toString();
  return text ? `${base}?${text}` : base;
}
