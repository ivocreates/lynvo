import "server-only";

/**
 * Cheap pre-send check that an address can receive mail at all: the domain
 * must exist and have a mail server (MX, or an address record as the
 * implicit fallback). Hard bounces are what push a new sending domain into
 * spam folders, and most of them in outreach come from typos and dead
 * domains scraped from old listings. Uses Cloudflare's DNS-over-HTTPS; if
 * DNS cannot be reached the address is allowed (never block on our failure).
 */

type Verdict = { ok: true } | { ok: false; reason: string };

/** Big providers: always fine, skip the lookup. */
const KNOWN_GOOD = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "outlook.com", "hotmail.com", "live.com", "msn.com",
  "icloud.com", "me.com", "rediffmail.com", "proton.me", "protonmail.com", "zoho.com", "zohomail.in", "aol.com",
]);

/** Common misspellings of those domains. */
const TYPOS: Record<string, string> = {
  "gmial.com": "gmail.com", "gamil.com": "gmail.com", "gmai.com": "gmail.com", "gmail.co": "gmail.com", "gmail.con": "gmail.com",
  "gmail.cm": "gmail.com", "gmal.com": "gmail.com", "gnail.com": "gmail.com", "gmail.in": "gmail.com", "yaho.com": "yahoo.com",
  "yahoo.con": "yahoo.com", "yahooo.com": "yahoo.com", "hotmial.com": "hotmail.com", "hotmail.con": "hotmail.com",
  "outlok.com": "outlook.com", "outlook.con": "outlook.com", "rediffmail.con": "rediffmail.com", "redifmail.com": "rediffmail.com",
};

type DnsAnswer = { Status: number; Answer?: { type: number; data: string }[] };

async function lookup(name: string, type: "MX" | "A" | "AAAA"): Promise<DnsAnswer | null> {
  try {
    const response = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(4000),
    });
    return response.ok ? ((await response.json()) as DnsAnswer) : null;
  } catch {
    return null;
  }
}

const memo = new Map<string, Promise<Verdict>>();

async function checkDomain(domain: string): Promise<Verdict> {
  if (KNOWN_GOOD.has(domain)) return { ok: true };
  if (TYPOS[domain]) return { ok: false, reason: `looks like a typo of ${TYPOS[domain]}` };
  const mx = await lookup(domain, "MX");
  if (!mx) return { ok: true };
  if (mx.Status === 3) return { ok: false, reason: `the domain ${domain} does not exist` };
  const records = (mx.Answer ?? []).filter((answer) => answer.type === 15);
  if (records.length) {
    // RFC 7505 "null MX" (priority 0, host ".") means the domain accepts no mail.
    const nullMx = records.every((record) => /^\s*0\s+\.?\s*$/.test(record.data));
    return nullMx ? { ok: false, reason: `${domain} does not accept email` } : { ok: true };
  }
  const [a, aaaa] = await Promise.all([lookup(domain, "A"), lookup(domain, "AAAA")]);
  if (!a || !aaaa) return { ok: true };
  const hasAddress = [...(a.Answer ?? []), ...(aaaa.Answer ?? [])].some((answer) => answer.type === 1 || answer.type === 28);
  return hasAddress ? { ok: true } : { ok: false, reason: `${domain} has no mail server` };
}

export function checkEmailDomain(email: string): Promise<Verdict> {
  const domain = email.trim().toLowerCase().split("@")[1]?.replace(/\.$/, "") ?? "";
  if (!domain || !domain.includes(".")) return Promise.resolve({ ok: false, reason: "the address has no valid domain" });
  let pending = memo.get(domain);
  if (!pending) {
    pending = checkDomain(domain);
    memo.set(domain, pending);
    if (memo.size > 500) memo.delete(memo.keys().next().value as string);
  }
  return pending;
}

/** The addresses that cannot receive mail, with why. */
export async function undeliverableAmong(emails: string[]) {
  const results = await Promise.all(emails.map(async (email) => [email, await checkEmailDomain(email)] as const));
  return new Map(results.filter(([, verdict]) => !verdict.ok).map(([email, verdict]) => [email, (verdict as { reason: string }).reason]));
}
