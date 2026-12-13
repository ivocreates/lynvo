import "server-only";

import { getSecret } from "@/lib/secrets";

/**
 * Finds businesses to call, from free sources:
 *  - OpenStreetMap (Nominatim to find the area, Overpass for businesses). Free,
 *    no key; keep volume low (one search at a time) per their usage policies.
 *  - Google Places Text Search (New), only when GOOGLE_PLACES_API_KEY is set.
 * Then checks each business's website (reachable? HTTPS? mobile-friendly?
 * outdated?) so the caller knows what to pitch.
 */

const USER_AGENT = "LYNVO-OS/1.0 (lead research; +https://lynvo.studio)";

export type FoundBusiness = {
  key: string;
  source: "osm" | "google";
  company: string;
  category: string;
  phone: string;
  email: string;
  website: string;
  social: string;
  address: string;
  city: string;
  rating: number | null;
  reviews: number | null;
  mapsUrl: string;
};

/** Business types the studio sells to, mapped to OpenStreetMap tags. */
export const CATEGORIES: { key: string; label: string; osm: string[]; terms?: string[] }[] = [
  { key: "restaurants", label: "Restaurants, cafés & bakeries", osm: ['["amenity"~"^(restaurant|cafe|fast_food|bar|pub)$"]', '["shop"~"^(bakery|confectionery|pastry)$"]'], terms: ["restaurant", "cafe", "bakery"] },
  { key: "hotels", label: "Hotels, guest houses & homestays", osm: ['["tourism"~"^(hotel|guest_house|hostel|motel|apartment)$"]'], terms: ["hotel", "guest house"] },
  { key: "salons", label: "Salons, spas & beauty", osm: ['["shop"~"^(hairdresser|beauty|cosmetics|massage)$"]', '["leisure"="spa"]'], terms: ["hairdresser", "beauty salon", "spa"] },
  { key: "clinics", label: "Clinics, dentists & doctors", osm: ['["amenity"~"^(clinic|doctors|dentist|veterinary|pharmacy)$"]', '["healthcare"]'], terms: ["clinic", "dentist", "doctors"] },
  { key: "fitness", label: "Gyms, yoga & fitness", osm: ['["leisure"~"^(fitness_centre|sports_centre)$"]', '["sport"="yoga"]'], terms: ["gym", "fitness centre"] },
  { key: "education", label: "Schools, coaching & training", osm: ['["amenity"~"^(school|college|kindergarten|language_school|music_school|driving_school|training)$"]'], terms: ["school", "college", "driving school"] },
  { key: "shops", label: "Retail shops & showrooms", osm: ['["shop"~"^(clothes|boutique|jewelry|furniture|electronics|mobile_phone|shoes|gift|optician|interior_decoration|car|motorcycle|bicycle|hardware|books)$"]'], terms: ["clothes shop", "jewelry shop", "furniture shop"] },
  { key: "professional", label: "Lawyers, CAs, real estate & offices", osm: ['["office"~"^(lawyer|accountant|tax_advisor|estate_agent|architect|insurance|financial|consulting|company|it)$"]'], terms: ["lawyer", "accountant", "estate agent"] },
  { key: "trades", label: "Builders, interiors & trades", osm: ['["craft"]', '["office"="construction_company"]', '["shop"~"^(doityourself|trade|tiles|paint)$"]'], terms: ["construction company", "carpenter", "electrician"] },
  { key: "travel", label: "Travel agents & tours", osm: ['["shop"="travel_agency"]', '["office"="travel_agent"]', '["tourism"="information"]["information"="office"]'], terms: ["travel agency"] },
  { key: "events", label: "Event venues, caterers & photographers", osm: ['["amenity"~"^(events_venue|conference_centre)$"]', '["craft"~"^(caterer|photographer)$"]', '["shop"="photo"]'], terms: ["events venue", "caterer", "photographer"] },
  { key: "auto", label: "Car & bike service, dealers", osm: ['["shop"~"^(car|car_repair|motorcycle|tyres|car_parts)$"]'], terms: ["car repair", "car dealer", "motorcycle shop"] },
];

async function fetchJson(url: string, init: RequestInit = {}, timeoutMs = 25_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal, headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...(init.headers ?? {}) } });
    if (!response.ok) throw new Error(`${response.status}`);
    return (await response.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

export class FinderError extends Error {}

/** Area name -> centre point. */
export async function geocode(area: string) {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=0&q=${encodeURIComponent(area)}`;
  let rows: { lat: string; lon: string; display_name: string }[];
  try {
    rows = (await fetchJson(url, {}, 10_000)) as typeof rows;
  } catch {
    throw new FinderError("The map search is busy. Wait a few seconds and try again.");
  }
  if (!rows?.length) throw new FinderError(`Couldn't find “${area}” on the map. Try a city or area name, e.g. “Margao, Goa”.`);
  return { lat: Number(rows[0].lat), lon: Number(rows[0].lon), label: rows[0].display_name };
}

type OsmElement = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

const first = (tags: Record<string, string>, ...keys: string[]) => {
  for (const key of keys) if (tags[key]) return tags[key].split(";")[0].trim();
  return "";
};

/**
 * Backup when every Overpass server is busy: Nominatim's "<type> in <area>"
 * search (max 1 request a second by its usage policy, so terms run in turn).
 */
async function searchNominatim(area: string, terms: string[], keyword: string): Promise<OsmElement[]> {
  const elements: OsmElement[] = [];
  for (const [index, term] of terms.slice(0, 3).entries()) {
    if (index) await new Promise((resolve) => setTimeout(resolve, 1100));
    const q = `${keyword && !terms.includes(keyword) ? `${keyword} ` : ""}${term} in ${area}`;
    try {
      const rows = (await fetchJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=40&extratags=1&addressdetails=1&q=${encodeURIComponent(q)}`, {}, 12_000)) as {
        osm_type: string;
        osm_id: number;
        lat: string;
        lon: string;
        name: string;
        category: string;
        type: string;
        extratags?: Record<string, string> | null;
        address?: Record<string, string>;
      }[];
      for (const row of rows) {
        if (!row.name) continue;
        const address = row.address ?? {};
        elements.push({
          type: row.osm_type,
          id: row.osm_id,
          lat: Number(row.lat),
          lon: Number(row.lon),
          tags: {
            ...(row.extratags ?? {}),
            name: row.name,
            [row.category]: row.type,
            "addr:housenumber": address.house_number ?? "",
            "addr:street": address.road ?? "",
            "addr:suburb": address.suburb ?? address.neighbourhood ?? "",
            "addr:city": address.city ?? address.town ?? address.village ?? "",
            "addr:postcode": address.postcode ?? "",
          },
        });
      }
    } catch {
      // try the next term
    }
  }
  return elements;
}

export async function searchOsm(input: { area: string; category: string; keyword: string; radiusKm: number; limit: number }) {
  const centre = await geocode(input.area);
  const radius = Math.round(Math.min(Math.max(input.radiusKm, 1), 25) * 1000);
  const category = CATEGORIES.find((entry) => entry.key === input.category);
  const keyword = input.keyword.trim().replace(/["\\]/g, "").slice(0, 60);
  const nameFilter = keyword ? `["name"~"${keyword.replace(/[.*+?^${}()|[\]]/g, "\\$&")}",i]` : "";
  const around = `(around:${radius},${centre.lat},${centre.lon})`;
  const selectors = category ? category.osm : ['["shop"]', '["office"]', '["amenity"~"^(restaurant|cafe|clinic|dentist|school)$"]', '["craft"]', '["tourism"="hotel"]'];
  const parts = selectors.map((selector) => `nwr${selector}["name"]${nameFilter}${around};`).join("\n");
  const query = `[out:json][timeout:15];\n(\n${parts}\n);\nout center tags ${Math.min(input.limit * 3, 400)};`;

  // Free public servers are often at capacity: retry the main one with backoff, then mirrors,
  // then fall back to Nominatim's category search (fewer results, same OpenStreetMap data).
  let elements: OsmElement[] | null = null;
  const attempts: [string, number][] = [
    ["https://overpass-api.de/api/interpreter", 0],
    ["https://overpass-api.de/api/interpreter", 1500],
    ["https://overpass.private.coffee/api/interpreter", 0],
    ["https://overpass.kumi.systems/api/interpreter", 0],
    ["https://overpass-api.de/api/interpreter", 3000],
  ];
  // At most ~20 seconds on Overpass in total, so the backup still answers quickly.
  const deadline = Date.now() + 20_000;
  for (const [server, wait] of attempts) {
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    const left = deadline - Date.now();
    if (left < 2_000) break;
    try {
      const data = (await fetchJson(server, { method: "POST", body: new URLSearchParams({ data: query }), headers: { "Content-Type": "application/x-www-form-urlencoded" } }, Math.min(left, 12_000))) as { elements?: OsmElement[]; remark?: string };
      // A runtime error comes back as 200 with a remark and no elements.
      if (!data.elements || (data.remark && /error/i.test(data.remark) && !data.elements.length)) continue;
      elements = data.elements;
      break;
    } catch {
      // next server
    }
  }
  let via = "OpenStreetMap";
  if (elements === null) {
    elements = await searchNominatim(input.area, category?.terms ?? [keyword || "shop"], keyword);
    via = "OpenStreetMap (backup search)";
    if (!elements.length) throw new FinderError("OpenStreetMap is busy right now (it's a free, shared service). Try again in a minute, or use a smaller radius.");
  }

  const seen = new Set<string>();
  const businesses: FoundBusiness[] = [];
  for (const element of elements) {
    const tags = element.tags ?? {};
    const company = tags.name?.trim();
    if (!company) continue;
    const dedupe = company.toLowerCase();
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const lat = element.lat ?? element.center?.lat;
    const lon = element.lon ?? element.center?.lon;
    const address = [tags["addr:housenumber"], tags["addr:street"], tags["addr:suburb"] || tags["addr:neighbourhood"], tags["addr:city"], tags["addr:postcode"]].filter(Boolean).join(", ");
    businesses.push({
      key: `osm-${element.type}-${element.id}`,
      source: "osm",
      company,
      category: (tags.amenity || tags.shop || tags.office || tags.tourism || tags.craft || tags.leisure || tags.healthcare || "business").replace(/_/g, " "),
      phone: first(tags, "phone", "contact:phone", "mobile", "contact:mobile", "contact:whatsapp"),
      email: first(tags, "email", "contact:email"),
      website: first(tags, "website", "contact:website", "url"),
      social: first(tags, "contact:instagram", "contact:facebook", "instagram", "facebook"),
      address,
      city: tags["addr:city"] || input.area.split(",")[0].trim(),
      rating: null,
      reviews: null,
      mapsUrl: lat && lon ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${company} ${lat},${lon}`)}` : "",
    });
  }
  // Businesses with a phone first (callable), then those without a website (best fit for us).
  businesses.sort((a, b) => Number(Boolean(b.phone)) - Number(Boolean(a.phone)) || Number(Boolean(a.website)) - Number(Boolean(b.website)));
  return { centre: centre.label, via, businesses: businesses.slice(0, input.limit) };
}

export async function searchGoogle(input: { area: string; category: string; keyword: string; limit: number }) {
  const key = await getSecret("GOOGLE_PLACES_API_KEY");
  if (!key) throw new FinderError("Google Places isn't connected. Use OpenStreetMap, or add GOOGLE_PLACES_API_KEY.");
  const category = CATEGORIES.find((entry) => entry.key === input.category)?.label.split(/,|&/)[0].trim() ?? "";
  const textQuery = `${input.keyword || category || "businesses"} in ${input.area}`.slice(0, 200);
  const businesses: FoundBusiness[] = [];
  let pageToken = "";
  for (let page = 0; page < 3 && businesses.length < input.limit; page += 1) {
    let data: { places?: Record<string, any>[]; nextPageToken?: string };
    try {
      data = (await fetchJson("https://places.googleapis.com/v1/places:searchText", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": key,
          "X-Goog-FieldMask":
            "places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.internationalPhoneNumber,places.websiteUri,places.rating,places.userRatingCount,places.businessStatus,places.googleMapsUri,places.primaryTypeDisplayName,nextPageToken",
        },
        body: JSON.stringify({ textQuery, pageSize: 20, ...(pageToken ? { pageToken } : {}) }),
      })) as typeof data;
    } catch (error) {
      throw new FinderError(`Google Places refused the search (${error instanceof Error ? error.message : "error"}). Check the API key and that Places API (New) is enabled.`);
    }
    for (const place of data.places ?? []) {
      if (place.businessStatus && place.businessStatus !== "OPERATIONAL") continue;
      businesses.push({
        key: `google-${place.id}`,
        source: "google",
        company: place.displayName?.text ?? "",
        category: place.primaryTypeDisplayName?.text ?? "",
        phone: place.internationalPhoneNumber ?? place.nationalPhoneNumber ?? "",
        email: "",
        website: place.websiteUri ?? "",
        social: "",
        address: place.formattedAddress ?? "",
        city: input.area.split(",")[0].trim(),
        rating: typeof place.rating === "number" ? place.rating : null,
        reviews: typeof place.userRatingCount === "number" ? place.userRatingCount : null,
        mapsUrl: place.googleMapsUri ?? "",
      });
    }
    pageToken = data.nextPageToken ?? "";
    if (!pageToken) break;
  }
  return { centre: input.area, via: "Google Places", businesses: businesses.filter((entry) => entry.company).slice(0, input.limit) };
}

// ---------------------------------------------------------------- website check

export type SiteAudit = {
  website: string;
  reachable: boolean;
  https: boolean;
  mobileFriendly: boolean;
  seconds: number | null;
  title: string;
  hasDescription: boolean;
  copyrightYear: number | null;
  builder: string;
  emails: string[];
  socials: string[];
  issues: string[];
  /** 0 = great site (hard sell), 100 = no site / broken (best fit). */
  opportunity: number;
};

const SOCIAL = /https?:\/\/(?:www\.)?(?:instagram\.com|facebook\.com|linkedin\.com\/company|youtube\.com|x\.com|twitter\.com)\/[A-Za-z0-9_.\-/]+/gi;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const SOCIAL_HOSTS = /(instagram|facebook|linkedin|youtube|twitter|x)\.com|wa\.me|linktr\.ee/i;

export async function auditWebsite(raw: string): Promise<SiteAudit> {
  const empty: SiteAudit = { website: raw, reachable: false, https: false, mobileFriendly: false, seconds: null, title: "", hasDescription: false, copyrightYear: null, builder: "", emails: [], socials: [], issues: [], opportunity: 100 };
  const value = raw.trim();
  if (!value) return { ...empty, issues: ["No website: only listed on maps / social media"] };
  const url = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ...empty, issues: ["Website address is invalid"] };
  }
  if (SOCIAL_HOSTS.test(parsed.hostname)) return { ...empty, website: url, socials: [url], issues: ["No own website: uses a social media page instead"], opportunity: 90 };

  const started = Date.now();
  let response: Response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9_000);
  try {
    response = await fetch(url, { redirect: "follow", signal: controller.signal, headers: { "User-Agent": USER_AGENT, Accept: "text/html" } });
  } catch {
    clearTimeout(timer);
    // Some sites only work over http.
    if (url.startsWith("https://")) {
      const fallback = await auditWebsite(url.replace(/^https:/, "http:")).catch(() => null);
      if (fallback?.reachable) return { ...fallback, issues: ["No working HTTPS (browsers show “Not secure”)", ...fallback.issues], opportunity: Math.min(100, fallback.opportunity + 20) };
    }
    return { ...empty, website: url, issues: ["Website is down or doesn't load"], opportunity: 95 };
  }
  clearTimeout(timer);
  const seconds = Math.round((Date.now() - started) / 100) / 10;
  const html = (await response.text().catch(() => "")).slice(0, 600_000);
  const finalUrl = response.url || url;
  const lower = html.toLowerCase();

  const title = (html.match(/<title[^>]*>([^<]{0,200})/i)?.[1] ?? "").replace(/\s+/g, " ").trim();
  const mobileFriendly = /<meta[^>]+name=["']viewport["']/i.test(html);
  const hasDescription = /<meta[^>]+name=["']description["'][^>]+content=["'][^"']{20,}/i.test(html);
  const years = [...html.matchAll(/(?:©|&copy;|copyright)\s*(?:[^<\d]{0,20})?((?:19|20)\d{2})(?:\s*[-–]\s*((?:19|20)\d{2}))?/gi)].map((match) => Number(match[2] || match[1]));
  const copyrightYear = years.length ? Math.max(...years) : null;
  const builder = /wp-content|wordpress/.test(lower) ? "WordPress" : /wix\.com|wixstatic/.test(lower) ? "Wix" : /shopify/.test(lower) ? "Shopify" : /squarespace/.test(lower) ? "Squarespace" : /blogspot|blogger/.test(lower) ? "Blogger" : /godaddy|websitebuilder/.test(lower) ? "GoDaddy builder" : "";
  const emails = [...new Set((html.match(EMAIL) ?? []).map((email) => email.toLowerCase()).filter((email) => !/\.(png|jpe?g|gif|webp|svg)$/.test(email) && !/example|sentry|wixpress|domain\.com|email\.com/.test(email)))].slice(0, 5);
  const socials = [...new Set(html.match(SOCIAL) ?? [])].filter((link) => !/sharer|share\?|intent|plugins|\/tr\?/i.test(link)).slice(0, 5);

  const issues: string[] = [];
  let score = 0;
  if (!response.ok) {
    issues.push(`Website returns an error (${response.status})`);
    score += 60;
  }
  if (!finalUrl.startsWith("https://")) {
    issues.push("No HTTPS (browsers show “Not secure”)");
    score += 20;
  }
  if (!mobileFriendly) {
    issues.push("Not mobile-friendly (no responsive layout)");
    score += 25;
  }
  if (seconds > 4) {
    issues.push(`Slow: took ${seconds}s to load`);
    score += 10;
  }
  if (!hasDescription) {
    issues.push("No search description (weak on Google)");
    score += 10;
  }
  if (copyrightYear && copyrightYear < new Date().getFullYear() - 2) {
    issues.push(`Looks outdated (footer says ${copyrightYear})`);
    score += 15;
  }
  if (html.length < 2_000 && response.ok) {
    issues.push("Almost empty page (parked or under construction)");
    score += 40;
  }
  if (!/wa\.me|whatsapp/.test(lower)) issues.push("No WhatsApp button");
  if (!/<form/i.test(html)) issues.push("No enquiry form");

  return { website: finalUrl, reachable: response.ok, https: finalUrl.startsWith("https://"), mobileFriendly, seconds, title, hasDescription, copyrightYear, builder, emails, socials, issues, opportunity: Math.min(100, score) };
}

/** Research note for the CRM from an audit. */
export function auditNote(audit: SiteAudit) {
  const lines = [`Website check (${new Date().toISOString().slice(0, 10)}): ${audit.website || "none"}`];
  if (audit.builder) lines.push(`Built with ${audit.builder}.`);
  if (audit.issues.length) lines.push(...audit.issues.map((issue) => `• ${issue}`));
  else lines.push("• Site looks modern; pitch SEO, social media or a refresh instead.");
  if (audit.socials.length) lines.push(`Social: ${audit.socials.join(", ")}`);
  return lines.join("\n");
}

/** Which services to pitch, from the audit. Values match LEAD_INTERESTS. */
export function suggestedInterests(audit: SiteAudit): string[] {
  if (!audit.website || audit.issues.some((issue) => /No website|No own website|down|parked/i.test(issue))) return ["Website", "Google Business Profile"];
  const interests = new Set<string>();
  if (!audit.mobileFriendly || (audit.copyrightYear ?? 9999) < new Date().getFullYear() - 2 || !audit.https) interests.add("Website redesign");
  if (!audit.hasDescription) interests.add("SEO / Google");
  if (audit.socials.length === 0) interests.add("Social media");
  return [...interests];
}
