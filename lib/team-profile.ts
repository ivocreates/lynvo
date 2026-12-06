/** Client-safe helpers for employee website profiles (migration 0004). */

export const SOCIAL_FIELDS = [
  { key: "linkedin", label: "LinkedIn", placeholder: "https://linkedin.com/in/…" },
  { key: "github", label: "GitHub", placeholder: "https://github.com/…" },
  { key: "dribbble", label: "Dribbble", placeholder: "https://dribbble.com/…" },
  { key: "behance", label: "Behance", placeholder: "https://behance.net/…" },
  { key: "instagram", label: "Instagram", placeholder: "https://instagram.com/…" },
  { key: "x", label: "X / Twitter", placeholder: "https://x.com/…" },
  { key: "youtube", label: "YouTube", placeholder: "https://youtube.com/@…" },
  { key: "website", label: "Portfolio / website", placeholder: "https://…" },
] as const;

/** How many extra "label + link" rows a profile can have (blog, Medium, TryHackMe, Upwork…). */
export const MAX_EXTRA_LINKS = 6;

const PRESET_KEYS = new Set<string>(SOCIAL_FIELDS.map((field) => field.key));
const HTTPS = /^https:\/\/[^\s"'<>]+$/i;

/** Links a profile has beyond the preset platforms, as label/url pairs. */
export function extraLinks(links: Record<string, string> | null | undefined) {
  return Object.entries(links ?? {})
    .filter(([key]) => !PRESET_KEYS.has(key) && key !== "dribbble_behance")
    .map(([label, url]) => ({ label, url: String(url) }));
}

/**
 * Preset platforms plus extra labelled links, https only. The label of an
 * extra link is its key, so it shows as-is on the team card.
 */
export function socialLinksFrom(formData: FormData) {
  const links: Record<string, string> = {};
  for (const field of SOCIAL_FIELDS) {
    const value = String(formData.get(`social_${field.key}`) ?? "").trim().slice(0, 300);
    if (HTTPS.test(value)) links[field.key] = value;
  }
  for (let index = 0; index < MAX_EXTRA_LINKS; index++) {
    const label = String(formData.get(`extra_label_${index}`) ?? "").replace(/[^\p{L}\p{N} .&/+-]/gu, "").trim().slice(0, 40);
    const url = String(formData.get(`extra_url_${index}`) ?? "").trim().slice(0, 300);
    if (label && HTTPS.test(url) && !PRESET_KEYS.has(label.toLowerCase())) links[label] = url;
  }
  return links;
}

export function skillsFrom(value: unknown) {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 12);
}
