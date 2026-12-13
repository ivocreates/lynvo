export type DocType = "quote" | "invoice";

export type Region = "IN" | "INT";

export type Recurring = "one_time" | "monthly" | "yearly";

/** Catalogue categories, in the order they should appear on a quotation. */
export const BILLING_CATEGORIES = [
  "Website",
  "Pages",
  "UI/UX",
  "Authentication",
  "User Management",
  "Admin Panel",
  "E-Commerce",
  "Payments",
  "Shipping",
  "Communication",
  "Google Integrations",
  "SEO",
  "GEO / Local SEO",
  "Performance",
  "Security",
  "Hosting",
  "Deployment",
  "API Integrations",
  "Advanced Features",
  "AI",
  "Branding",
  "Brand Identity",
  "Stationery",
  "Graphic Design",
  "Motion & Video",
  "Content",
  "Testing",
  "Training",
  "Maintenance",
  "Support",
  "Infrastructure",
  "Package",
  "Retainer",
  "Other",
] as const;

export const CATEGORY_OPTIONS = BILLING_CATEGORIES.map((value) => ({ value, label: value }));

export const REGIONS: { value: Region; label: string; currency: string }[] = [
  { value: "IN", label: "India (INR)", currency: "INR" },
  { value: "INT", label: "International (USD)", currency: "USD" },
];

export const RECURRING_OPTIONS: { value: Recurring; label: string; suffix: string }[] = [
  { value: "one_time", label: "One-time", suffix: "" },
  { value: "monthly", label: "Monthly", suffix: "/month" },
  { value: "yearly", label: "Yearly", suffix: "/year" },
];

export function recurringSuffix(value: string | null | undefined) {
  return RECURRING_OPTIONS.find((option) => option.value === value)?.suffix ?? "";
}

export function readRegion(value: unknown): Region {
  return value === "INT" ? "INT" : "IN";
}

export function currencyForRegion(region: Region) {
  return region === "INT" ? "USD" : "INR";
}

/** Orders categories by the catalogue sequence, unknown ones last. */
export function categoryRank(category: string | null | undefined) {
  const index = BILLING_CATEGORIES.indexOf((category ?? "") as (typeof BILLING_CATEGORIES)[number]);
  return index === -1 ? BILLING_CATEGORIES.length : index;
}

export const DOC_STATUSES = [
  { value: "draft", label: "Draft" },
  { value: "sent", label: "Sent" },
  { value: "accepted", label: "Accepted" },
  { value: "partially_paid", label: "Partially paid" },
  { value: "paid", label: "Paid" },
  { value: "overdue", label: "Overdue" },
  { value: "cancelled", label: "Cancelled" },
];

/** Statuses a person may pick by hand; paid / partially paid follow recorded payments. */
export const MANUAL_STATUSES: Record<DocType, string[]> = {
  quote: ["draft", "sent", "accepted", "cancelled"],
  invoice: ["draft", "sent", "cancelled"],
};

export const STATUS_LABELS: Record<string, string> = Object.fromEntries(
  DOC_STATUSES.map((status) => [status.value, status.label])
);

export const STATUS_TONES: Record<string, string> = {
  draft: "border-border bg-canvas-warm text-text-primary/70",
  sent: "border-brand-700/40 bg-brand-700/10 text-brand-700",
  accepted: "border-success/40 bg-success/10 text-success",
  partially_paid: "border-sand-400/60 bg-sand-400/20 text-clay-500",
  paid: "border-success/40 bg-success/10 text-success",
  overdue: "border-error/40 bg-error/10 text-error",
  cancelled: "border-border bg-border/40 text-text-primary/50",
};

export type InvoiceKind = "standard" | "advance" | "milestone" | "balance" | "recurring";

export const INVOICE_KIND_LABELS: Record<InvoiceKind, string> = {
  standard: "Full invoice",
  advance: "Advance invoice",
  milestone: "Milestone invoice",
  balance: "Balance invoice",
  recurring: "Recurring invoice",
};

export const PAYMENT_METHODS = [
  { value: "bank_transfer", label: "Bank transfer / NEFT / IMPS" },
  { value: "upi", label: "UPI" },
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "cheque", label: "Cheque" },
  { value: "gateway", label: "Payment gateway" },
  { value: "other", label: "Other" },
];

export const PAYMENT_METHOD_LABELS: Record<string, string> = Object.fromEntries(
  PAYMENT_METHODS.map((method) => [method.value, method.label])
);

export const SUBSCRIPTION_CYCLES = [
  { value: "monthly", label: "Monthly", months: 1 },
  { value: "quarterly", label: "Quarterly", months: 3 },
  { value: "half_yearly", label: "Half-yearly", months: 6 },
  { value: "yearly", label: "Yearly", months: 12 },
] as const;

export type SubscriptionCycle = (typeof SUBSCRIPTION_CYCLES)[number]["value"];

export function cycleMonths(cycle: string) {
  return SUBSCRIPTION_CYCLES.find((entry) => entry.value === cycle)?.months ?? 1;
}

export function cycleLabel(cycle: string) {
  return SUBSCRIPTION_CYCLES.find((entry) => entry.value === cycle)?.label ?? cycle;
}

/** Adds whole months to an ISO date, clamping to the last day of shorter months. */
export function addMonths(isoDate: string, months: number) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const todayIso = () => new Date().toISOString().slice(0, 10);

/** Invoices past their due date with money outstanding read as overdue. */
export function effectiveStatus(doc: {
  doc_type: string;
  status: string;
  due_date: string | null;
  balance_due?: number | string | null;
}) {
  const balance = Number(doc.balance_due ?? 0);
  if (
    doc.doc_type === "invoice" &&
    ["sent", "partially_paid", "overdue"].includes(doc.status) &&
    doc.due_date &&
    doc.due_date < todayIso() &&
    balance > 0
  ) {
    return "overdue";
  }
  return doc.status;
}

/** Statuses that count as money owed to LYNVO. */
export const RECEIVABLE_STATUSES = ["sent", "partially_paid", "overdue"];

export type ConversionMode = "full" | "percent" | "amount" | "balance";

export interface ConversionInput {
  quote: {
    number: string;
    subtotal: number;
    discount_amount: number;
    tax_amount: number;
    total: number;
    currency: string;
  };
  items: LineItem[];
  mode: ConversionMode;
  /** Percentage for "percent", tax-inclusive amount for "amount". */
  value: number;
  /** Sum of totals of earlier, non-cancelled invoices raised from this quote. */
  alreadyInvoiced: number;
}

export type ConversionResult =
  | { ok: true; kind: InvoiceKind; items: LineItem[]; discount: number; summary: string }
  | { ok: false; message: string };

/**
 * Turns an accepted quote into the line items of an invoice. Partial invoices
 * become one line at the quote's blended tax rate so the tax stays consistent
 * with what the client agreed to.
 */
export function buildInvoiceFromQuote(input: ConversionInput): ConversionResult {
  const { quote, items, mode, value, alreadyInvoiced } = input;
  const oneOff = items.filter((item) => item.recurring === "one_time");
  const taxable = round(Number(quote.subtotal) - Number(quote.discount_amount));
  const blendedRate = taxable > 0 ? round((Number(quote.tax_amount) / taxable) * 100) : 0;
  const remaining = round(Number(quote.total) - alreadyInvoiced);
  const reference = `Against quotation ${quote.number} (project value ${formatMoney(Number(quote.total), quote.currency)})`;

  if (mode === "full") {
    if (alreadyInvoiced > 0) {
      return { ok: false, message: "Part of this quote is already invoiced. Use the remaining balance option instead." };
    }
    if (oneOff.length === 0) return { ok: false, message: "This quote has no one-time items to invoice." };
    return {
      ok: true,
      kind: "standard",
      items: oneOff.map((item) => ({ ...item, line_total: round(item.quantity * item.unit_price) })),
      discount: Number(quote.discount_amount),
      summary: `Full invoice for quotation ${quote.number}`,
    };
  }

  if (remaining <= 0) return { ok: false, message: "This quote has already been invoiced in full." };

  let target: number;
  let name: string;
  let kind: InvoiceKind;

  if (mode === "balance") {
    target = remaining;
    name = "Balance payment";
    kind = "balance";
  } else if (mode === "percent") {
    if (!(value > 0 && value <= 100)) return { ok: false, message: "Enter a percentage between 1 and 100." };
    target = round((Number(quote.total) * value) / 100);
    kind = alreadyInvoiced > 0 ? "milestone" : "advance";
    name = `${kind === "advance" ? "Advance payment" : "Milestone payment"} (${value}%)`;
  } else {
    if (!(value > 0)) return { ok: false, message: "Enter an amount greater than zero." };
    target = round(value);
    kind = alreadyInvoiced > 0 ? "milestone" : "advance";
    name = kind === "advance" ? "Advance payment" : "Milestone payment";
  }

  if (target > remaining + 0.01) {
    return {
      ok: false,
      message: `That is more than the ${formatMoney(remaining, quote.currency)} still to be invoiced on this quote.`,
    };
  }

  const preTax = round(target / (1 + blendedRate / 100));

  return {
    ok: true,
    kind,
    discount: 0,
    summary: `${name} for quotation ${quote.number}`,
    items: [
      {
        name,
        description: reference,
        category: "Other",
        recurring: "one_time",
        unit: "payment",
        hsn_sac: oneOff.find((item) => item.hsn_sac)?.hsn_sac ?? null,
        quantity: 1,
        unit_price: preTax,
        tax_rate: blendedRate,
        line_total: preTax,
      },
    ],
  };
}

export type SettingGroup = {
  title: string;
  description: string;
  keys: { key: string; label: string; type: "text" | "textarea" | "image"; help?: string }[];
};

export const BILLING_SETTING_GROUPS: SettingGroup[] = [
  {
    title: "Letterhead",
    description: "Shown in the header of every quote and invoice.",
    keys: [
      { key: "billing_brand_name", label: "Brand name", type: "text" },
      { key: "billing_legal_name", label: "Registered LLP name", type: "text" },
      { key: "billing_logo_url", label: "Logo URL", type: "text", help: "Public image URL. Leave blank to print the brand name instead." },
      { key: "billing_registered_address", label: "Registered address", type: "textarea" },
      { key: "billing_email", label: "Email", type: "text" },
      { key: "billing_phone", label: "Phone", type: "text" },
      { key: "billing_website", label: "Website", type: "text" },
      { key: "billing_tagline", label: "Tagline", type: "text", help: "Printed under the footer, e.g. Launch your next venture online." },
    ],
  },
  {
    title: "Statutory identifiers",
    description: "Printed alongside the letterhead for compliance.",
    keys: [
      { key: "billing_llpin", label: "LLPIN", type: "text" },
      { key: "billing_gstin", label: "GSTIN", type: "text" },
      { key: "billing_pan", label: "PAN", type: "text" },
    ],
  },
  {
    title: "Signature & stamp",
    description: "Printed on quotes and invoices.",
    keys: [
      { key: "billing_signature_url", label: "Billing signature", type: "image", help: "Transparent PNG of the billing signatory signature." },
      { key: "billing_stamp_url", label: "Billing stamp / seal", type: "image", help: "Transparent PNG of the LLP stamp." },
    ],
  },
  {
    title: "Document defaults",
    description: "Applied to new documents and used to build numbers.",
    keys: [
      { key: "billing_currency", label: "Currency code", type: "text", help: "ISO code, e.g. INR or USD." },
      { key: "billing_quote_prefix", label: "Quote number prefix", type: "text" },
      { key: "billing_invoice_prefix", label: "Invoice number prefix", type: "text" },
      { key: "billing_quote_header_note", label: "Quote header note", type: "text", help: "Short line printed under the QUOTATION heading." },
      { key: "billing_invoice_header_note", label: "Invoice header note", type: "text", help: "Short line printed under the INVOICE heading." },
      { key: "billing_quote_terms", label: "Default quote terms", type: "textarea" },
      { key: "billing_invoice_terms", label: "Default invoice terms", type: "textarea" },
      { key: "billing_bank_details", label: "Bank / payment details", type: "textarea" },
      { key: "billing_upi_id", label: "UPI ID", type: "text", help: "e.g. lynvo@okaxis. Clients allowed to pay by UPI see it with a tap-to-pay link." },
      { key: "billing_cheque_payee", label: "Cheques payable to", type: "text", help: "Defaults to the registered LLP name." },
      { key: "billing_payment_terms", label: "Default payment schedule", type: "textarea", help: "Printed on quotations, e.g. 40% advance / 60% before deployment." },
      { key: "billing_advance_percent", label: "Default advance %", type: "text", help: "Pre-filled when converting an accepted quote into an advance invoice." },
      { key: "billing_receipt_note", label: "Payment receipt note", type: "textarea", help: "Printed at the foot of payment receipts." },
      { key: "billing_support_policy", label: "Post-delivery support policy", type: "textarea" },
      { key: "billing_third_party_note", label: "Third-party cost note", type: "textarea" },
    ],
  },
  {
    title: "Footer",
    description: "Legal wording printed at the bottom of every page.",
    keys: [{ key: "billing_footer_legal", label: "Footer legal text", type: "textarea" }],
  },
];

export const HR_DOCUMENT_SETTING_GROUPS: SettingGroup[] = [
  {
    title: "First designated partner",
    description: "Signs HR documents, letters and agreements. Also used on certificates unless they have their own.",
    keys: [
      { key: "doc_signatory_name", label: "Name", type: "text", help: "Default Ivo Pereira." },
      { key: "doc_signatory_title", label: "Title", type: "text", help: "Default Founder & Designated Partner." },
      { key: "doc_signature_url", label: "Signature", type: "image", help: "Transparent PNG. Falls back to the billing signature if blank." },
    ],
  },
  {
    title: "Second designated partner",
    description: "Choose per document whether one or both partners sign.",
    keys: [
      { key: "doc_second_signatory_name", label: "Name", type: "text", help: "Default Pritesh Naik." },
      { key: "doc_second_signatory_title", label: "Title", type: "text", help: "Default Designated Partner." },
      { key: "doc_second_signature_url", label: "Signature", type: "image" },
    ],
  },
  {
    title: "Company stamp",
    description: "Placed over the partners' signatures. Drag it into position under Default layout below.",
    keys: [{ key: "doc_stamp_url", label: "Stamp / seal", type: "image", help: "Transparent PNG. Falls back to the billing stamp if blank." }],
  },
  {
    title: "HR document text",
    description: "Numbering and the small print on contracts, offer letters, NDAs and policies.",
    keys: [
      { key: "doc_reference_prefix", label: "Reference prefix", type: "text", help: "References look like PREFIX/OFR/2026/001. Default LYNVO/HR." },
      { key: "doc_header_note", label: "Header note", type: "text", help: "Short line under the document type heading, top right (e.g. Private & confidential)." },
      { key: "doc_footer_note", label: "Footer note", type: "textarea", help: "Printed at the bottom of the page. Leave blank for no footer text." },
    ],
  },
  {
    title: "Company letters",
    description: "Bank, telecom and other letters written under Documents & letters → Company letters. Signatures and the stamp come from the partners above.",
    keys: [
      { key: "letter_reference_prefix", label: "Letter reference prefix", type: "text", help: "Letters are numbered PREFIX/YEAR/001. Default LYNVO/LTR." },
      { key: "letter_footer_note", label: "Letter footer note", type: "textarea", help: "Optional line under the LLPIN / GSTIN in the letter footer." },
    ],
  },
  {
    title: "Legal templates",
    description: "Used when generating client agreements and HR letters from templates.",
    keys: [
      { key: "legal_jurisdiction", label: "Jurisdiction (city, state)", type: "text", help: "Printed as \"the courts at …\" in every agreement, e.g. Panaji, Goa." },
      { key: "legal_reference_prefix", label: "Agreement reference prefix", type: "text", help: "e.g. LYNVO/LGL" },
    ],
  },
];

export const CERTIFICATE_SETTING_GROUPS: SettingGroup[] = [
  {
    title: "Certificates",
    description: "Controls certificate wording, layout, seals, and partner signatures.",
    keys: [
      { key: "certificate_layout", label: "Layout style", type: "text", help: "Use classic or compact." },
      { key: "certificate_intro", label: "Certificate intro line", type: "text" },
      { key: "certificate_body_template", label: "Certificate body", type: "textarea", help: "Supports {{recipient_name}}, {{role_title}}, {{department}}, {{brand}}, and {{period}}." },
      { key: "certificate_content_stamp", label: "Content stamp text", type: "text", help: "Large faint text behind the certificate body." },
      { key: "certificate_stamp_url", label: "Certificate stamp / seal (optional)", type: "image", help: "Leave blank to use the company stamp from Letterhead & signatures." },
      { key: "certificate_signature_url", label: "First partner signature (optional)", type: "image", help: "Leave blank to use the first designated partner's signature." },
      { key: "certificate_partner_name", label: "First partner name (optional)", type: "text", help: "Leave blank to use the first designated partner." },
      { key: "certificate_partner_title", label: "First partner title (optional)", type: "text" },
      { key: "certificate_second_signature_url", label: "Second partner signature (optional)", type: "image", help: "Leave blank to use the second designated partner's signature." },
      { key: "certificate_second_partner_name", label: "Second partner name (optional)", type: "text" },
      { key: "certificate_second_partner_title", label: "Second partner title (optional)", type: "text" },
      { key: "certificate_note", label: "Certificate verification note", type: "textarea" },
    ],
  },
];

export const BILLING_SETTING_KEYS = BILLING_SETTING_GROUPS.flatMap((group) =>
  group.keys.map((entry) => entry.key)
);

export const HR_DOCUMENT_SETTING_KEYS = HR_DOCUMENT_SETTING_GROUPS.flatMap((group) =>
  group.keys.map((entry) => entry.key)
);

export const CERTIFICATE_SETTING_KEYS = CERTIFICATE_SETTING_GROUPS.flatMap((group) =>
  group.keys.map((entry) => entry.key)
);

/** Default HR document layout, edited with the visual layout editor (lib/documents.ts). */
export const HR_LAYOUT_SETTING_KEYS = ["doc_default_signatories", "doc_marks", "doc_hidden_parts"];

export const PRINT_SETTING_KEYS = [
  ...BILLING_SETTING_KEYS,
  ...HR_DOCUMENT_SETTING_KEYS,
  ...HR_LAYOUT_SETTING_KEYS,
  // Read only: the single stamp position saved before doc_marks.
  "doc_stamp_layout",
  ...CERTIFICATE_SETTING_KEYS,
];

export type BillingSettings = Record<string, string>;

export interface LineItem {
  name: string;
  description: string | null;
  category: string | null;
  recurring: Recurring;
  unit: string | null;
  hsn_sac: string | null;
  quantity: number;
  unit_price: number;
  tax_rate: number;
  line_total: number;
}

/** Groups line items into the category blocks printed on a quotation. */
export function groupByCategory<T extends { category: string | null }>(items: T[]) {
  const groups = new Map<string, T[]>();

  for (const item of items) {
    const key = item.category?.trim() || "Other";
    const bucket = groups.get(key);
    if (bucket) bucket.push(item);
    else groups.set(key, [item]);
  }

  return [...groups.entries()]
    .map(([category, entries]) => ({ category, items: entries }))
    .sort((a, b) => categoryRank(a.category) - categoryRank(b.category));
}

function round(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateTotals(items: LineItem[], discountAmount: number) {
  // Recurring services are quoted separately from the one-off project total.
  const oneOff = items.filter((item) => item.recurring === "one_time");
  const subtotal = round(oneOff.reduce((sum, item) => sum + item.quantity * item.unit_price, 0));
  const discount = round(Math.min(Math.max(discountAmount, 0), subtotal));
  // Discount is spread across lines proportionally so tax stays consistent.
  const discountRatio = subtotal > 0 ? discount / subtotal : 0;

  const taxAmount = round(
    oneOff.reduce((sum, item) => {
      const gross = item.quantity * item.unit_price;
      return sum + gross * (1 - discountRatio) * (item.tax_rate / 100);
    }, 0)
  );

  return { subtotal, discount, taxAmount, total: round(subtotal - discount + taxAmount) };
}

/** Totals per billing cycle for the "recurring services" block. */
export function recurringTotals(items: LineItem[]) {
  return RECURRING_OPTIONS.filter((option) => option.value !== "one_time")
    .map((option) => ({
      cycle: option.value,
      suffix: option.suffix,
      label: option.label,
      amount: round(
        items
          .filter((item) => item.recurring === option.value)
          .reduce((sum, item) => sum + item.quantity * item.unit_price * (1 + item.tax_rate / 100), 0)
      ),
    }))
    .filter((entry) => entry.amount > 0);
}

/** Reads `items[n][field]` rows out of the submitted form. */
export function parseLineItems(formData: FormData): LineItem[] {
  const items: LineItem[] = [];

  for (let index = 0; ; index += 1) {
    const name = formData.get(`items[${index}][name]`);
    if (name === null) break;

    const label = String(name).trim();
    if (!label) continue;

    const quantity = Number(formData.get(`items[${index}][quantity]`) ?? 0) || 0;
    const unitPrice = Number(formData.get(`items[${index}][unit_price]`) ?? 0) || 0;
    const taxRate = Number(formData.get(`items[${index}][tax_rate]`) ?? 0) || 0;

    const text = (field: string) => {
      const value = String(formData.get(`items[${index}][${field}]`) ?? "").trim();
      return value || null;
    };

    const recurring = String(formData.get(`items[${index}][recurring]`) ?? "one_time");

    items.push({
      name: label,
      description: text("description"),
      category: text("category"),
      recurring: (RECURRING_OPTIONS.some((option) => option.value === recurring)
        ? recurring
        : "one_time") as Recurring,
      unit: text("unit"),
      hsn_sac: text("hsn_sac"),
      quantity,
      unit_price: unitPrice,
      tax_rate: taxRate,
      line_total: round(quantity * unitPrice),
    });
  }

  return items;
}

export function formatMoney(value: number, currency: string) {
  const code = currency || "INR";
  try {
    return new Intl.NumberFormat(code === "INR" ? "en-IN" : "en-US", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${code} ${value.toFixed(2)}`;
  }
}

/**
 * Builds the next document number as `PREFIX/FY/SEQ`, where the sequence is
 * derived from the highest existing number sharing the same prefix and year.
 */
export function nextDocumentNumber(prefix: string, existing: string[], date = new Date()) {
  const year = date.getFullYear();
  const base = `${prefix.replace(/\/+$/, "")}/${year}`;
  const pattern = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/(\\d+)$`, "i");

  const highest = existing.reduce((max, value) => {
    const match = pattern.exec(value.trim());
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);

  return `${base}/${String(highest + 1).padStart(4, "0")}`;
}

// ---------------------------------------------------------------------------
// Offers & discounts
// ---------------------------------------------------------------------------

export interface Offer {
  id: string;
  code: string;
  title: string;
  description: string | null;
  kind: "percent" | "flat";
  value: number;
  categories: string[];
  min_subtotal: number;
  region: "all" | Region;
  valid_from: string | null;
  valid_until: string | null;
  active: boolean;
}

export type OfferCheck = { ok: true; discount: number; base: number } | { ok: false; reason: string };

/**
 * Works out what an offer is worth on a set of lines. Percent offers apply to
 * the one-time lines in the offer's categories (or all one-time lines); flat
 * offers never exceed that base.
 */
export function evaluateOffer(offer: Offer, items: LineItem[], region: Region, today = todayIso()): OfferCheck {
  if (!offer.active) return { ok: false, reason: "This offer is switched off." };
  if (offer.valid_from && today < offer.valid_from) return { ok: false, reason: `Starts on ${offer.valid_from}.` };
  if (offer.valid_until && today > offer.valid_until) return { ok: false, reason: `Expired on ${offer.valid_until}.` };
  if (offer.region !== "all" && offer.region !== region) {
    return { ok: false, reason: offer.region === "IN" ? "India pricing only." : "International pricing only." };
  }

  const oneOff = items.filter((item) => item.recurring === "one_time");
  const subtotal = oneOff.reduce((sum, item) => sum + item.quantity * item.unit_price, 0);
  if (subtotal < Number(offer.min_subtotal)) {
    return { ok: false, reason: `Needs a subtotal of at least ${formatMoney(Number(offer.min_subtotal), region === "INT" ? "USD" : "INR")}.` };
  }

  const scoped = offer.categories.length
    ? oneOff.filter((item) => offer.categories.includes(item.category ?? ""))
    : oneOff;
  const base = round(scoped.reduce((sum, item) => sum + item.quantity * item.unit_price, 0));
  if (base <= 0) return { ok: false, reason: `Add an item from ${offer.categories.join(", ")} to use this offer.` };

  const discount = offer.kind === "percent" ? round((base * Number(offer.value)) / 100) : Math.min(base, Number(offer.value));
  return { ok: true, discount: round(discount), base };
}

/** Savings shown on package cards: "worth ₹X — save Y%". */
export function packageSavings(price: number, compare: number | null | undefined) {
  if (!compare || compare <= price) return null;
  return { amount: round(compare - price), percent: Math.round(((compare - price) / compare) * 100) };
}
