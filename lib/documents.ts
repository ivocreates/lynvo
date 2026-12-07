import { isTableSeparator, tableCells } from "@/lib/markdown";

export type DocType =
  | "contract"
  | "offer_letter"
  | "appointment"
  | "nda"
  | "policy"
  | "letter"
  | "payslip"
  | "certificate"
  | "recommendation"
  | "relieving";
export type DocStatus = "draft" | "issued" | "archived";
export type DocAudience = "individual" | "team" | "employees" | "interns";

export const DOC_TYPES: DocType[] = [
  "contract",
  "offer_letter",
  "appointment",
  "nda",
  "policy",
  "letter",
  "payslip",
  "certificate",
  "recommendation",
  "relieving",
];
export const DOC_STATUSES: DocStatus[] = ["draft", "issued", "archived"];
export const DOC_AUDIENCES: DocAudience[] = ["individual", "team", "employees", "interns"];

export const DOC_TYPE_LABELS: Record<DocType, string> = {
  contract: "Employment contract",
  offer_letter: "Offer letter",
  appointment: "Appointment letter",
  nda: "NDA",
  policy: "Policy",
  letter: "Letter",
  payslip: "Payslip",
  certificate: "Experience certificate",
  recommendation: "Letter of recommendation",
  relieving: "Relieving letter",
};

export const DOC_TYPE_HEADINGS: Record<DocType, string> = {
  contract: "EMPLOYMENT CONTRACT",
  offer_letter: "LETTER OF OFFER",
  appointment: "LETTER OF APPOINTMENT",
  nda: "NON-DISCLOSURE AGREEMENT",
  policy: "COMPANY POLICY",
  letter: "LETTER",
  payslip: "SALARY SLIP",
  certificate: "EXPERIENCE CERTIFICATE",
  recommendation: "LETTER OF RECOMMENDATION",
  relieving: "RELIEVING LETTER",
};

export const DOC_AUDIENCE_LABELS: Record<DocAudience, string> = {
  individual: "One person",
  team: "Whole team",
  employees: "Employees only",
  interns: "Interns only",
};

export type StaffDocument = {
  id: string;
  doc_type: DocType;
  status: DocStatus;
  audience: DocAudience;
  title: string;
  reference: string | null;
  body: string;
  recipient_id: string | null;
  issue_date: string;
  effective_from: string | null;
  effective_to: string | null;
  acknowledged_at: string | null;
  signature_required: boolean;
  signature_mode: SignatureMode;
  recipient_signature_url: string | null;
  recipient_signed_at: string | null;
  recipient_signature_method: SignatureMethod | null;
  recipient_signature_name: string | null;
  recipient_signature_ip: string | null;
  /** Per-document print layout (migration 0009); empty = the defaults. */
  layout?: DocLayout | null;
  created_at: string;
};

// ---------------------------------------------------------------- print layout

/** Which designated partners sign the document. */
export const SIGNATORY_OPTIONS = ["both", "first", "second", "none"] as const;
export type Signatories = (typeof SIGNATORY_OPTIONS)[number];

/**
 * Images placed over the signature area: each partner's signature and any
 * number of company stamps. Positions are CSS pixels from the top-left of the
 * partners' signature row; size is the image width. The editor and the
 * printed page use the same numbers, so what you drag is what prints.
 */
export type MarkKind = "sig1" | "sig2" | "stamp";
export type Mark = { id: string; kind: MarkKind; x: number; y: number; size: number; rotate: number };

/** Older layouts saved one stamp; still read so nothing already placed moves. */
export type StampPlacement = { show: boolean; x: number; y: number; size: number; rotate: number };

export const SIGNATURE_BLOCK = { width: 192, gap: 24, imageHeight: 56 } as const;
export const DEFAULT_STAMP: StampPlacement = { show: true, x: 120, y: -14, size: 96, rotate: -8 };
const SIGNATURE_WIDTH = 150;

/** Parts of the letterhead that can be switched off. */
export const LAYOUT_PARTS = [
  { key: "logo", label: "Logo / brand name", area: "Header" },
  { key: "legal_name", label: "Registered name under the logo", area: "Header" },
  { key: "address", label: "Registered address", area: "Header" },
  { key: "contacts", label: "Email · phone · website", area: "Header" },
  { key: "identifiers", label: "LLPIN · GSTIN", area: "Header" },
  { key: "type_heading", label: "Document type heading (e.g. LETTER OF OFFER)", area: "Header" },
  { key: "header_note", label: "Header note", area: "Header" },
  { key: "dates", label: "Reference and dates", area: "Header" },
  { key: "recipient", label: "\u201cTo\u201d block with the recipient", area: "Body" },
  { key: "title", label: "Document title", area: "Body" },
  { key: "signer_company", label: "Company name under each signature", area: "Signatures" },
  { key: "footer", label: "Footer", area: "Footer" },
] as const;
export type LayoutPart = (typeof LAYOUT_PARTS)[number]["key"];
const PART_KEYS = new Set<string>(LAYOUT_PARTS.map((part) => part.key));

/** Saved on a document. Every field is optional: a missing one falls back to the default. */
export type DocLayout = {
  signatories?: Signatories;
  marks?: Mark[];
  /** Legacy single stamp (before marks). */
  stamp?: StampPlacement;
  hide?: LayoutPart[];
};

export type ResolvedLayout = { signatories: Signatories; marks: Mark[]; hide: Set<LayoutPart> };

const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : fallback;
};

export function cleanStamp(value: unknown, fallback: StampPlacement = DEFAULT_STAMP): StampPlacement {
  if (!value || typeof value !== "object") return fallback;
  const raw = value as Record<string, unknown>;
  return {
    show: raw.show === undefined ? fallback.show : Boolean(raw.show),
    x: clamp(raw.x, -200, 640, fallback.x),
    y: clamp(raw.y, -160, 160, fallback.y),
    size: clamp(raw.size, 40, 220, fallback.size),
    rotate: clamp(raw.rotate, -45, 45, fallback.rotate),
  };
}

const MARK_KINDS = new Set<string>(["sig1", "sig2", "stamp"]);

export function cleanMarks(value: unknown): Mark[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && MARK_KINDS.has(String((item as Record<string, unknown>).kind)))
    .slice(0, 12)
    .map((item, index) => ({
      id: String(item.id ?? `m${index}`).replace(/[^\w-]/g, "").slice(0, 40) || `m${index}`,
      kind: item.kind as MarkKind,
      x: clamp(item.x, -300, 700, 0),
      y: clamp(item.y, -220, 220, 0),
      size: clamp(item.size, 30, 320, item.kind === "stamp" ? DEFAULT_STAMP.size : SIGNATURE_WIDTH),
      rotate: clamp(item.rotate, -45, 45, 0),
    }));
}

const isSignatories = (value: unknown): value is Signatories => (SIGNATORY_OPTIONS as readonly unknown[]).includes(value);

const parseJson = (value: unknown) => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

/** Cleans a layout posted by a form or read from the database. */
export function cleanLayout(value: unknown): DocLayout {
  const raw = parseJson(value);
  if (!raw || typeof raw !== "object") return {};
  const input = raw as Record<string, unknown>;
  const layout: DocLayout = {};
  if (isSignatories(input.signatories)) layout.signatories = input.signatories;
  const marks = cleanMarks(input.marks);
  if (marks) layout.marks = marks;
  else if (input.stamp && typeof input.stamp === "object") layout.stamp = cleanStamp(input.stamp);
  if (Array.isArray(input.hide)) layout.hide = input.hide.filter((key): key is LayoutPart => PART_KEYS.has(String(key)));
  return layout;
}

/** Which partner sits in which block of the row. */
export function signerKinds(signatories: Signatories): ("sig1" | "sig2")[] {
  if (signatories === "none") return [];
  if (signatories === "first") return ["sig1"];
  if (signatories === "second") return ["sig2"];
  return ["sig1", "sig2"];
}

/** Each signature above its partner's line. */
export function defaultSignatureMarks(signatories: Signatories): Mark[] {
  return signerKinds(signatories).map((kind, index) => ({
    id: kind,
    kind,
    x: index * (SIGNATURE_BLOCK.width + SIGNATURE_BLOCK.gap),
    y: 0,
    size: SIGNATURE_WIDTH,
    rotate: 0,
  }));
}

const stampMark = (stamp: StampPlacement, id = "stamp1"): Mark => ({ id, kind: "stamp", x: stamp.x, y: stamp.y, size: stamp.size, rotate: stamp.rotate });

/** Signatures for these signatories plus the given stamps. */
export function marksFor(signatories: Signatories, stamps: Mark[]): Mark[] {
  return [...defaultSignatureMarks(signatories), ...stamps.filter((mark) => mark.kind === "stamp")];
}

/** Defaults from settings (doc_default_signatories, doc_marks, doc_hidden_parts; doc_stamp_layout is the legacy single stamp). */
export function defaultLayout(settings: Record<string, string | undefined>): ResolvedLayout {
  const hidden = cleanLayout({ hide: parseJson(settings.doc_hidden_parts ?? "[]") }).hide ?? [];
  const signatories = isSignatories(settings.doc_default_signatories) ? settings.doc_default_signatories : "both";
  const saved = cleanMarks(parseJson(settings.doc_marks ?? ""));
  let marks: Mark[];
  if (saved) marks = saved;
  else {
    const legacy = cleanStamp(parseJson(settings.doc_stamp_layout ?? ""));
    marks = marksFor(signatories, legacy.show ? [stampMark(legacy)] : []);
  }
  return { signatories, marks, hide: new Set(hidden) };
}

export function resolveLayout(layout: DocLayout | null | undefined, settings: Record<string, string | undefined>): ResolvedLayout {
  const base = defaultLayout(settings);
  const own = cleanLayout(layout ?? {});
  const signatories = own.signatories ?? base.signatories;
  let marks: Mark[];
  if (own.marks) marks = own.marks;
  else if (own.stamp) marks = marksFor(signatories, own.stamp.show ? [stampMark(own.stamp)] : []);
  // Same signers as the default: use the default positions as they are. Otherwise the
  // signatures move to the right blocks and the default stamps stay where they were.
  else marks = signatories === base.signatories ? base.marks : marksFor(signatories, base.marks);
  return { signatories, marks, hide: own.hide ? new Set(own.hide) : base.hide };
}

export type PartnerSignature = { url: string; name: string; title: string };

/** Both designated partners from settings, in order (first, second). */
export function partnerSignatures(settings: Record<string, string | undefined>): [PartnerSignature, PartnerSignature] {
  return [
    {
      url: settings.doc_signature_url || settings.billing_signature_url || "",
      name: settings.doc_signatory_name || "Ivo Pereira",
      title: settings.doc_signatory_title || "Founder & Designated Partner",
    },
    {
      url: settings.doc_second_signature_url || "",
      name: settings.doc_second_signatory_name || "Pritesh Naik",
      title: settings.doc_second_signatory_title || "Designated Partner",
    },
  ];
}

/** How the recipient may sign (migration 0005). Only used when signature_required. */
export const SIGNATURE_MODES = ["esign", "upload", "any"] as const;
export type SignatureMode = (typeof SIGNATURE_MODES)[number];
export type SignatureMethod = "upload" | "draw" | "type";

/** Options the admin picks from; "none" maps to signature_required = false. */
export const SIGNATURE_OPTIONS: { value: SignatureMode | "none"; label: string; description: string }[] = [
  { value: "none", label: "No signature", description: "The recipient only reads and acknowledges the document." },
  { value: "esign", label: "E-sign on screen", description: "Draw or type a signature, confirm full name and consent. Time and IP are recorded." },
  { value: "upload", label: "Upload signature", description: "The recipient uploads a photo or scan of their handwritten signature (PNG or JPG)." },
  { value: "any", label: "Signer chooses", description: "The recipient can either e-sign on screen or upload an image." },
];

export const SIGNATURE_METHOD_LABELS: Record<SignatureMethod, string> = {
  upload: "uploaded signature image",
  draw: "e-signed (drawn)",
  type: "e-signed (typed)",
};

export const isSignatureMode = (value: string): value is SignatureMode => (SIGNATURE_MODES as readonly string[]).includes(value);

export type Recipient = {
  display_name: string | null;
  email: string;
  title: string | null;
  department: string | null;
  employment_type: string | null;
  joined_on: string | null;
  ends_on: string | null;
};

function formatDate(value: string | null | undefined) {
  if (!value) return "";
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export const PLACEHOLDERS = [
  "{{name}}",
  "{{email}}",
  "{{title}}",
  "{{department}}",
  "{{employment_type}}",
  "{{joined_on}}",
  "{{ends_on}}",
  "{{issue_date}}",
  "{{effective_from}}",
  "{{effective_to}}",
  "{{reference}}",
  "{{today}}",
];

/** Replaces {{token}} placeholders with recipient and document values. */
export function applyPlaceholders(
  body: string,
  doc: Pick<StaffDocument, "issue_date" | "effective_from" | "effective_to" | "reference">,
  recipient?: Recipient | null
) {
  const values: Record<string, string> = {
    name: recipient?.display_name ?? recipient?.email ?? "",
    email: recipient?.email ?? "",
    title: recipient?.title ?? "",
    department: recipient?.department ?? "",
    employment_type: recipient?.employment_type ?? "",
    joined_on: formatDate(recipient?.joined_on),
    ends_on: formatDate(recipient?.ends_on),
    issue_date: formatDate(doc.issue_date),
    effective_from: formatDate(doc.effective_from),
    effective_to: formatDate(doc.effective_to),
    reference: doc.reference ?? "",
    today: formatDate(new Date().toISOString().slice(0, 10)),
  };

  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) =>
    key in values ? values[key] : match
  );
}

export type DocBlock =
  | { kind: "heading"; text: string }
  | { kind: "subheading"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "ordered"; items: string[] }
  | { kind: "pagebreak" }
  | { kind: "table"; rows: string[][] }
  | { kind: "paragraph"; text: string };

/** Marker an author types on its own line to start a new printed page. */
export const PAGE_BREAK_MARKER = "---";
const PAGE_BREAK_PATTERN = /^(-{3,}|={3,}|\[\[\s*page(?:\s*break)?\s*\]\])$/i;

/**
 * Parses the pasted body into blocks. Text is never treated as HTML, so an
 * author cannot inject markup into the rendered document. Inline Markdown in
 * block text is rendered by DocumentBody via the shared parser in lib/markdown.
 */
export function parseDocumentBody(body: string): DocBlock[] {
  const blocks: DocBlock[] = [];
  let list: string[] | null = null;
  let ordered: string[] | null = null;
  let table: string[][] | null = null;

  const flush = () => {
    if (list) blocks.push({ kind: "list", items: list });
    if (ordered) blocks.push({ kind: "ordered", items: ordered });
    if (table) blocks.push({ kind: "table", rows: table });
    list = null;
    ordered = null;
    table = null;
  };

  for (const rawLine of body.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trim();

    if (!line) {
      flush();
      continue;
    }

    if (PAGE_BREAK_PATTERN.test(line)) {
      flush();
      blocks.push({ kind: "pagebreak" });
      continue;
    }

    // | cell | cell | rows form a table; |---| separator rows are skipped.
    if (line.startsWith("|")) {
      if (list || ordered) flush();
      const cells = tableCells(line);
      if (isTableSeparator(cells)) continue;
      table = table ?? [];
      table.push(cells);
      continue;
    }
    if (table) flush();

    // # heading; ## and deeper are subheadings. Trailing #s are dropped.
    const heading = /^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: heading[1].length === 1 ? "heading" : "subheading", text: heading[2] });
      continue;
    }
    if (/^[-*+]\s+/.test(line)) {
      if (ordered) flush();
      list = list ?? [];
      list.push(line.replace(/^[-*+]\s+/, ""));
      continue;
    }
    if (/^\d+[.)]\s+/.test(line)) {
      if (list) flush();
      ordered = ordered ?? [];
      ordered.push(line.replace(/^\d+[.)]\s+/, ""));
      continue;
    }

    flush();
    blocks.push({ kind: "paragraph", text: line });
  }

  flush();
  return blocks;
}

export function suggestReference(prefix: string, doc_type: DocType, sequence: number) {
  const codes: Record<DocType, string> = {
    contract: "CON",
    offer_letter: "OFR",
    appointment: "APT",
    nda: "NDA",
    policy: "POL",
    letter: "LTR",
    payslip: "PAY",
    certificate: "EXP",
    recommendation: "LOR",
    relieving: "REL",
  };
  return `${prefix || "LYNVO/HR"}/${codes[doc_type]}/${new Date().getFullYear()}/${String(sequence).padStart(3, "0")}`;
}

/** What the layout editor needs: both partners, the stamp image and the defaults. */
export function layoutContext(settings: Record<string, string | undefined>) {
  const defaults = defaultLayout(settings);
  return {
    partners: partnerSignatures(settings),
    stampUrl: settings.doc_stamp_url || settings.billing_stamp_url || "",
    companyName: settings.billing_legal_name || "LYNVO LLP",
    defaults: { signatories: defaults.signatories, marks: defaults.marks, hide: [...defaults.hide] },
  };
}
