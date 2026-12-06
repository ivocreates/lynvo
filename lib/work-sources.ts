import "server-only";

import { createAdminClient } from "@/lib/db/server";
import { slugify } from "@/lib/admin/form";

/**
 * Jobs LYNVO has actually done, gathered from quotes, invoices, client
 * engagements and won deals, so each can become a portfolio entry with one
 * click. Drafts are built only from what those records say (client, scope,
 * industry, website) and are never published automatically: a project goes
 * public when someone checks the client is happy for it to be shown.
 */

export type WorkSource = {
  ref: string;
  sourceLabel: string;
  title: string;
  clientName: string;
  date: string;
  status: string;
  items: string[];
  industry: string | null;
  website: string | null;
  city: string | null;
  projectId: string | null;
};

type Kind = "website" | "landing_page" | "brand_identity" | "graphic_design" | "app" | "product";

const RULES: { test: RegExp; kind: Kind; category: string; label: string; site: "studio" | "tech" }[] = [
  { test: /\b(vapt|pentest|penetration|security|audit|hardening|monitoring)\b/i, kind: "app", category: "Cybersecurity", label: "Security audit", site: "tech" },
  { test: /\b(app|software|portal|crm|erp|dashboard|inventory|billing system|booking system|automation|api|integration)\b/i, kind: "app", category: "Apps & software", label: "Custom software", site: "tech" },
  { test: /\blanding\b/i, kind: "landing_page", category: "Landing pages", label: "Landing page", site: "studio" },
  { test: /\b(website|web site|web development|wordpress|shopify|e-?commerce|webflow|domain|hosting)\b/i, kind: "website", category: "Websites", label: "Website", site: "studio" },
  { test: /\b(logo|brand|identity|guideline)\b/i, kind: "brand_identity", category: "Brand identity", label: "Brand identity", site: "studio" },
  { test: /\b(social|instagram|facebook|reel|post)\b/i, kind: "graphic_design", category: "Social media", label: "Social media design", site: "studio" },
  { test: /\b(card|letterhead|brochure|flyer|leaflet|print|stationery|menu|banner|signage)\b/i, kind: "graphic_design", category: "Stationery & print", label: "Print design", site: "studio" },
  { test: /\b(design|poster|graphic|illustration|packaging)\b/i, kind: "graphic_design", category: "Graphic design", label: "Graphic design", site: "studio" },
];

export function classify(items: string[]) {
  const text = items.join(" · ");
  return RULES.find((rule) => rule.test.test(text)) ?? { kind: "website" as Kind, category: "Websites", label: "Project", site: "studio" as const };
}

const httpsOrNull = (value: unknown) => {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const url = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  return /^https?:\/\/[^\s"'<>]+\.[^\s"'<>]+$/i.test(url) ? url : null;
};

export async function loadWorkSources(): Promise<WorkSource[]> {
  const db = createAdminClient();
  const [{ data: billing }, { data: items }, { data: clients }, { data: engagements }, { data: leads }, { data: projects }] = await Promise.all([
    db
      .from("billing_documents")
      .select("id, doc_type, number, status, issue_date, client_name, client_id, source_quote_id")
      .neq("status", "cancelled")
      .order("issue_date", { ascending: false }),
    db.from("billing_document_items").select("document_id, name, position").order("position", { ascending: true }),
    db.from("clients").select("id, name, industry, website, address"),
    db.from("client_engagements").select("id, client_id, title, summary, status, start_date, project_id").neq("status", "cancelled"),
    db
      .from("crm_leads")
      .select("id, company, industry, city, website, interests, status, project_stage, advance_received_at, updated_at, client_id"),
    db.from("projects").select("id, source_ref").not("source_ref", "is", null),
  ]);

  const imported = new Map(((projects ?? []) as { id: string; source_ref: string }[]).map((row) => [row.source_ref, row.id]));
  const clientById = new Map(((clients ?? []) as Record<string, any>[]).map((row) => [row.id, row]));
  const itemsByDoc = new Map<string, string[]>();
  for (const item of (items ?? []) as { document_id: string; name: string }[]) {
    const list = itemsByDoc.get(item.document_id) ?? [];
    if (item.name && !list.includes(item.name)) list.push(item.name);
    itemsByDoc.set(item.document_id, list);
  }

  const docs = (billing ?? []) as Record<string, any>[];
  // An invoice raised from a quote is the same job: show the quote once, with the invoice's progress.
  const invoicedQuotes = new Map<string, Record<string, any>>();
  for (const doc of docs) if (doc.doc_type === "invoice" && doc.source_quote_id) invoicedQuotes.set(doc.source_quote_id, doc);

  const sources: WorkSource[] = [];
  for (const doc of docs) {
    if (doc.doc_type === "invoice" && doc.source_quote_id && docs.some((other) => other.id === doc.source_quote_id)) continue;
    // A draft or unanswered quote is not work done yet.
    if (doc.doc_type === "quote" && !["accepted", "partially_paid", "paid"].includes(doc.status) && !invoicedQuotes.has(doc.id)) continue;
    if (doc.doc_type === "invoice" && doc.status === "draft") continue;
    const client = doc.client_id ? clientById.get(doc.client_id) : null;
    const invoice = invoicedQuotes.get(doc.id);
    const docItems = itemsByDoc.get(doc.id) ?? (invoice ? itemsByDoc.get(invoice.id) ?? [] : []);
    sources.push({
      ref: `billing:${doc.id}`,
      sourceLabel: `${doc.doc_type === "quote" ? "Quote" : "Invoice"} ${doc.number}${invoice ? ` → invoice ${invoice.number}` : ""}`,
      title: docItems[0] ?? `${doc.doc_type === "quote" ? "Quote" : "Invoice"} ${doc.number}`,
      clientName: client?.name ?? doc.client_name,
      date: doc.issue_date,
      status: invoice ? `invoice ${invoice.status.replace("_", " ")}` : doc.status.replace("_", " "),
      items: docItems,
      industry: client?.industry ?? null,
      website: httpsOrNull(client?.website),
      city: null,
      projectId: imported.get(`billing:${doc.id}`) ?? null,
    });
  }

  for (const engagement of (engagements ?? []) as Record<string, any>[]) {
    const client = clientById.get(engagement.client_id);
    sources.push({
      ref: `engagement:${engagement.id}`,
      sourceLabel: "Client engagement",
      title: engagement.title,
      clientName: client?.name ?? "Client",
      date: engagement.start_date ?? "",
      status: String(engagement.status).replace("_", " "),
      items: [engagement.title, ...(engagement.summary ? [engagement.summary] : [])],
      industry: client?.industry ?? null,
      website: httpsOrNull(client?.website),
      city: null,
      projectId: imported.get(`engagement:${engagement.id}`) ?? engagement.project_id ?? null,
    });
  }

  for (const lead of (leads ?? []) as Record<string, any>[]) {
    if (lead.project_stage === "cancelled" || (lead.status !== "won" && !lead.project_stage)) continue;
    const interests = Array.isArray(lead.interests) ? lead.interests : (() => { try { return JSON.parse(lead.interests ?? "[]"); } catch { return []; } })();
    sources.push({
      ref: `lead:${lead.id}`,
      sourceLabel: "Won deal (CRM)",
      title: interests[0] ? String(interests[0]) : "Won deal",
      clientName: lead.company,
      date: String(lead.advance_received_at ?? lead.updated_at ?? "").slice(0, 10),
      status: lead.project_stage ? String(lead.project_stage).replace("_", " ") : "won",
      items: interests.map(String),
      industry: lead.industry ?? null,
      website: httpsOrNull(lead.website),
      city: lead.city ?? null,
      projectId: imported.get(`lead:${lead.id}`) ?? null,
    });
  }

  return sources.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}

/** A draft portfolio entry built only from facts in the source record. */
export async function draftProjectFrom(source: WorkSource) {
  const rule = classify([source.title, ...source.items]);
  const db = createAdminClient();
  const base = slugify(`${source.clientName} ${rule.label}`) || "project";
  let slug = base;
  for (let attempt = 2; attempt < 50; attempt++) {
    const { data } = await db.from("projects").select("id").eq("slug", slug).maybeSingle();
    if (!data) break;
    slug = `${base}-${attempt}`;
  }

  const scope = source.items.filter((item) => item.length <= 80).slice(0, 6);
  const about = [source.industry && `a ${source.industry.toLowerCase()} business`, source.city && `in ${source.city}`].filter(Boolean).join(" ");
  const excerpt = `${rule.label} for ${source.clientName}${about ? `, ${about}` : ""}.${scope.length > 1 ? ` Scope: ${scope.join(", ")}.` : ""}`;

  return {
    slug,
    title: `${source.clientName} — ${rule.label}`,
    status: "draft",
    kind: rule.kind,
    category: rule.category,
    site: rule.site,
    client_name: source.clientName,
    industry: source.industry,
    excerpt: excerpt.slice(0, 400),
    live_url: rule.kind === "website" || rule.kind === "landing_page" ? source.website : null,
    tags: scope,
    content: { scope },
    featured: false,
    source_ref: source.ref,
  };
}
