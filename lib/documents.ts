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
  created_at: string;
};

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
