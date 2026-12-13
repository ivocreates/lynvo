import "server-only";

import { auditWebsite, type SiteAudit } from "@/lib/growth/lead-finder";
import { getSecrets } from "@/lib/secrets";

/**
 * Prospect research, in the spirit of open-source sales agents like Sellbird
 * (written from scratch for LYNVO OS, no code copied):
 *
 *  1. Buying signals from the company's own website: no online booking, no
 *     WhatsApp button, old site, no analytics, running ads, hiring…
 *  2. The decision maker: names next to roles like Founder, Owner, Director
 *     on the home, about, team and contact pages.
 *  3. Their email: addresses on the site first, then Hunter (optional), then
 *     the usual patterns (first@, first.last@…) for the company domain.
 *  4. A check before anything is sent: the domain must accept mail (free DNS
 *     lookup), and Reoon (optional) checks the mailbox itself. Guesses are
 *     never sent by sequences until they are verified or a person confirms.
 */

const USER_AGENT = "Mozilla/5.0 (compatible; LYNVO-OS/1.0; +https://lynvo.studio)";
const ROLES = /\b(founder|co-?founder|owner|proprietor|director|managing director|md|ceo|chief executive|partner|principal|head|manager|marketing manager|general manager)\b/i;
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const FREE_MAIL = /@(gmail|yahoo|hotmail|outlook|live|rediffmail|icloud|aol|proton(mail)?)\./i;

export type Signal = { key: string; label: string; pitch: string };
export type Person = { name: string; role: string };
export type EmailStatus = "valid" | "risky" | "guess" | "invalid" | "manual";
export type EmailCandidate = { email: string; source: "website" | "hunter" | "pattern"; status: EmailStatus; note?: string };
export type Research = { audit: SiteAudit; signals: Signal[]; people: Person[]; emails: EmailCandidate[]; best: EmailCandidate | null; domain: string | null };

async function page(url: string) {
  try {
    const response = await fetch(url, { redirect: "follow", headers: { "User-Agent": USER_AGENT, Accept: "text/html" }, signal: AbortSignal.timeout(8_000) });
    if (!response.ok || !(response.headers.get("content-type") ?? "").includes("html")) return "";
    return (await response.text()).slice(0, 400_000);
  } catch {
    return "";
  }
}

const text = (html: string) =>
  html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

/** Buying signals: each is a reason to talk, with the one-line pitch for it. */
export function signalsFrom(html: string, audit: SiteAudit): Signal[] {
  const lower = html.toLowerCase();
  const signals: Signal[] = [];
  const add = (key: string, label: string, pitch: string) => signals.push({ key, label, pitch });
  if (!audit.reachable) add("no_site", "No working website", "A simple, fast website so customers can find and trust them.");
  if (audit.reachable && !audit.https) add("no_https", "Site shows “Not secure”", "HTTPS and a refresh so browsers stop warning visitors.");
  if (audit.reachable && !audit.mobileFriendly) add("not_mobile", "Not mobile-friendly", "A mobile-first redesign: most of their visitors are on phones.");
  if (audit.copyrightYear && audit.copyrightYear <= new Date().getFullYear() - 3) add("old_site", `Site last updated around ${audit.copyrightYear}`, "A modern refresh with current offers and photos.");
  if (audit.seconds && audit.seconds > 4) add("slow", `Slow (${audit.seconds}s)`, "Speed work: slow pages lose visitors and Google ranking.");
  if (audit.reachable && !audit.hasDescription) add("no_seo", "Missing basic SEO", "SEO basics so they show up for local searches.");
  if (audit.reachable && !/calendly|booking|book now|book an appointment|appointment|reserve|schedule|setmore|zoho bookings|simplybook|practo/.test(lower))
    add("no_booking", "No online booking", "Online booking or an enquiry form that sends leads straight to WhatsApp.");
  if (audit.reachable && !/wa\.me|api\.whatsapp|whatsapp/.test(lower)) add("no_whatsapp", "No WhatsApp button", "A click-to-WhatsApp button: the way most Indian customers prefer to ask.");
  if (audit.reachable && !/gtag\(|googletagmanager|google-analytics|plausible|clarity\.ms|analytics/.test(lower)) add("no_analytics", "No visitor analytics", "Analytics so they know which pages and ads bring customers.");
  if (/fbq\(|facebook\.com\/tr|googleadservices|gclid|ads\.google/.test(lower)) add("running_ads", "Running ads", "They already pay for traffic: a better landing page converts more of it.");
  if (/careers|we.re hiring|join our team|job openings|vacanc/.test(lower)) add("hiring", "Hiring", "Growing teams need a careers page, onboarding docs or internal tools.");
  if (audit.builder && ["Wix", "Blogger", "GoDaddy builder"].includes(audit.builder)) add("diy_builder", `Built with ${audit.builder}`, "A custom site that looks less template-made and is easier to grow.");
  if (audit.emails.some((email) => FREE_MAIL.test(email))) add("free_email", "Uses a Gmail/Yahoo address", "A professional email on their own domain (builds trust).");
  return signals;
}

/** Names next to a decision-making role, from schema.org data or the page text. */
export function peopleFrom(html: string): Person[] {
  const found = new Map<string, Person>();
  // schema.org Person blocks
  for (const block of html.match(/<script[^>]+application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) ?? []) {
    try {
      const json = JSON.parse(block.replace(/^<script[^>]*>|<\/script>$/gi, ""));
      const items = (Array.isArray(json) ? json : [json]).flatMap((item) => [item, ...(item?.founder ? [].concat(item.founder) : []), ...(item?.employee ? [].concat(item.employee) : [])]);
      for (const item of items) {
        if (item?.["@type"] === "Person" && typeof item.name === "string") found.set(item.name, { name: item.name.trim(), role: String(item.jobTitle ?? "Founder").slice(0, 60) });
      }
    } catch {
      // ignore broken JSON-LD
    }
  }
  // "Priya Shah, Founder" / "Founder: Priya Shah" / "Priya Shah – Managing Director"
  const plain = text(html);
  const name = "([A-Z][a-z]{1,15}(?: [A-Z]\\.?)?(?: [A-Z][a-z]{1,20}){1,2})";
  const role = "((?:Co-?)?Founder|Owner|Proprietor|Managing Director|Director|CEO|Partner|Principal|General Manager|Marketing Manager)";
  for (const pattern of [new RegExp(`${name}\\s*[,–—|-]\\s*${role}`, "g"), new RegExp(`${role}\\s*[:–—-]\\s*${name}`, "g")]) {
    for (const match of plain.matchAll(pattern)) {
      const [person, title] = ROLES.test(match[1]) ? [match[2], match[1]] : [match[1], match[2]];
      if (person && !/^(Our|The|Meet|About|Contact|Home)\b/.test(person) && !found.has(person)) found.set(person, { name: person, role: title });
    }
  }
  return [...found.values()].slice(0, 4);
}

export function domainOf(website: string | null | undefined) {
  if (!website) return null;
  try {
    const host = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`).hostname.replace(/^www\./, "");
    return /\./.test(host) && !/facebook|instagram|linkedin|google|justdial|indiamart|wa\.me/.test(host) ? host : null;
  } catch {
    return null;
  }
}

/** first@, first.last@, firstlast@, f.last@, flast@ — the patterns most companies use. */
export function emailPatterns(fullName: string, domain: string) {
  const parts = fullName
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z\s]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return [];
  const first = parts[0];
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  const local = [first, ...(last ? [`${first}.${last}`, `${first}${last}`, `${first[0]}.${last}`, `${first[0]}${last}`, `${first}_${last}`] : [])];
  return [...new Set(local)].map((value) => `${value}@${domain}`);
}

/** Does the domain accept email at all? Free DNS-over-HTTPS lookup (Cloudflare 1.1.1.1). */
export async function acceptsMail(domain: string) {
  try {
    const response = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`, { headers: { Accept: "application/dns-json" }, signal: AbortSignal.timeout(5_000) });
    const data = (await response.json()) as { Answer?: { type: number }[] };
    return Boolean(data.Answer?.some((answer) => answer.type === 15));
  } catch {
    return true; // don't block on a DNS hiccup; the mailbox check decides
  }
}

/** Reoon (optional): checks the mailbox exists without sending anything. */
export async function verifyEmail(email: string, reoonKey: string): Promise<{ status: EmailStatus; note: string }> {
  try {
    const response = await fetch(`https://emailverifier.reoon.com/api/v1/verify?email=${encodeURIComponent(email)}&key=${encodeURIComponent(reoonKey)}&mode=power`, {
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await response.json().catch(() => ({}))) as { status?: string; reason?: string };
    const status = (data.status ?? "").toLowerCase();
    if (status === "safe" || status === "valid") return { status: "valid", note: "Mailbox exists (Reoon)" };
    if (status === "invalid" || status === "disabled" || status === "disposable" || status === "spamtrap") return { status: "invalid", note: `Reoon: ${status}` };
    if (status === "catch_all" || status === "role_account" || status === "inbox_full" || status === "unknown") return { status: "risky", note: `Reoon: ${status.replace("_", " ")}` };
    return { status: "guess", note: data.reason ?? `Reoon answered ${response.status}` };
  } catch (error) {
    return { status: "guess", note: error instanceof Error ? error.message : "Reoon check failed" };
  }
}

/** Hunter (optional): the best-known emails at a domain, with names and roles. */
async function hunter(domain: string, key: string): Promise<{ email: string; name: string; role: string; confidence: number }[]> {
  try {
    const response = await fetch(`https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(domain)}&limit=5&api_key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(12_000) });
    const data = (await response.json().catch(() => ({}))) as { data?: { emails?: { value: string; first_name?: string; last_name?: string; position?: string; confidence?: number }[] } };
    return (data.data?.emails ?? []).map((entry) => ({ email: entry.value.toLowerCase(), name: [entry.first_name, entry.last_name].filter(Boolean).join(" "), role: entry.position ?? "", confidence: entry.confidence ?? 0 }));
  } catch {
    return [];
  }
}

const RANK: Record<EmailStatus, number> = { valid: 5, manual: 4, risky: 3, guess: 2, invalid: 0 };

/** Full research for one company. Takes 5–20 seconds; uses at most 2 Reoon checks and 1 Hunter search. */
export async function researchCompany(input: { website: string | null; contactName?: string | null; knownEmail?: string | null }): Promise<Research> {
  const keys = await getSecrets(["HUNTER_API_KEY", "REOON_API_KEY"]);
  const audit = await auditWebsite(input.website ?? "");
  const domain = domainOf(audit.website || input.website);

  // Home + likely about/team/contact pages.
  let html = "";
  if (audit.reachable && domain) {
    const base = audit.website.replace(/\/+$/, "");
    const pages = await Promise.all(["", "/about", "/about-us", "/team", "/contact", "/contact-us"].map((path) => page(`${base}${path}`)));
    html = pages.join("\n");
  }
  const signals = signalsFrom(html, audit);
  const people = peopleFrom(html);

  const emails = new Map<string, EmailCandidate>();
  const addEmail = (candidate: EmailCandidate) => {
    const existing = emails.get(candidate.email);
    if (!existing || RANK[candidate.status] > RANK[existing.status]) emails.set(candidate.email, candidate);
  };
  if (input.knownEmail) addEmail({ email: input.knownEmail.toLowerCase(), source: "website", status: "manual", note: "Already on the lead" });
  for (const email of [...new Set([...audit.emails, ...(text(html).match(EMAIL) ?? []).map((value) => value.toLowerCase())])].slice(0, 8)) {
    if (/\.(png|jpe?g|gif|svg|webp)$/.test(email) || /example|sentry|wixpress/.test(email)) continue;
    addEmail({ email, source: "website", status: "risky", note: "Published on their website" });
  }

  let decisionMaker = input.contactName?.trim() || people[0]?.name || "";
  if (domain && keys.HUNTER_API_KEY) {
    for (const found of await hunter(domain, keys.HUNTER_API_KEY)) {
      addEmail({ email: found.email, source: "hunter", status: found.confidence >= 90 ? "risky" : "guess", note: `Hunter ${found.confidence}%${found.role ? ` · ${found.role}` : ""}` });
      if (!decisionMaker && found.name && ROLES.test(found.role)) decisionMaker = found.name;
    }
  }
  if (domain && decisionMaker) for (const email of emailPatterns(decisionMaker, domain).slice(0, 4)) addEmail({ email, source: "pattern", status: "guess", note: `Pattern for ${decisionMaker}` });

  // Check: the domain takes mail at all, then the top candidates with Reoon.
  const list = [...emails.values()];
  if (domain && !(await acceptsMail(domain))) for (const candidate of list) if (candidate.email.endsWith(`@${domain}`)) Object.assign(candidate, { status: "invalid", note: "Domain has no mail server" });
  if (keys.REOON_API_KEY) {
    const toCheck = list
      .filter((candidate) => candidate.status !== "invalid" && candidate.status !== "manual")
      .sort((a, b) => Number(b.source === "website") - Number(a.source === "website") || RANK[b.status] - RANK[a.status])
      .slice(0, 2);
    for (const candidate of toCheck) Object.assign(candidate, await verifyEmail(candidate.email, keys.REOON_API_KEY));
  }

  const ranked = list.sort((a, b) => RANK[b.status] - RANK[a.status] || Number(a.source === "pattern") - Number(b.source === "pattern"));
  const best = ranked.find((candidate) => candidate.status !== "invalid") ?? null;
  return { audit, signals, people: decisionMaker && !people.some((person) => person.name === decisionMaker) ? [{ name: decisionMaker, role: "Contact" }, ...people] : people, emails: ranked, best, domain };
}

/** Sequences only send to addresses a check or a person vouched for. */
export const sendable = (status: string | null | undefined) => status === "valid" || status === "manual";
