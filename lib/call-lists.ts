/** Client-safe constants for Excel call lists (migration 0012). */

export const MARKERS = [
  { value: "new", label: "Not called", short: "New", tone: "border-border bg-canvas-warm text-text-primary/70", key: "1" },
  { value: "no_answer", label: "No answer", short: "No answer", tone: "border-sand-400/60 bg-sand-400/20 text-clay-500", key: "2" },
  { value: "called", label: "Spoke, not decided", short: "Called", tone: "border-brand-500/40 bg-brand-500/10 text-brand-700", key: "3" },
  { value: "interested", label: "Interested", short: "Interested", tone: "border-success/40 bg-success/10 text-success", key: "4" },
  { value: "follow_up", label: "Call back later", short: "Follow-up", tone: "border-warning/40 bg-warning/10 text-warning", key: "5" },
  { value: "not_interested", label: "Not interested", short: "No", tone: "border-error/30 bg-error/5 text-error", key: "6" },
  { value: "wrong_number", label: "Wrong number", short: "Wrong no.", tone: "border-error/30 bg-error/5 text-error", key: "7" },
  { value: "converted", label: "Added to CRM", short: "Lead", tone: "border-brand-700/40 bg-brand-700/15 text-brand-700", key: "8" },
] as const;

export type Marker = (typeof MARKERS)[number]["value"];
export const MARKER_VALUES = MARKERS.map((marker) => marker.value) as Marker[];
export const MARKER_LABELS = Object.fromEntries(MARKERS.map((marker) => [marker.value, marker.label])) as Record<string, string>;
export const MARKER_TONES = Object.fromEntries(MARKERS.map((marker) => [marker.value, marker.tone])) as Record<string, string>;
/** Rows that still need a call. */
export const OPEN_MARKERS: Marker[] = ["new", "no_answer", "follow_up", "called"];

export const MAPPED_FIELDS = ["name", "company", "phone", "email", "city"] as const;
export type MappedField = (typeof MAPPED_FIELDS)[number];
export const FIELD_LABELS: Record<MappedField, string> = { name: "Person's name", company: "Business name", phone: "Phone", email: "Email", city: "City / area" };

/** Header words that usually mean each field, for auto-detecting columns. */
const GUESSES: Record<MappedField, RegExp> = {
  phone: /(phone|mobile|mob\b|contact\s*no|cell|whats\s*app|number|tel)/i,
  email: /(e-?mail|mail\s*id)/i,
  company: /(company|business|firm|shop|store|organi[sz]ation|brand|restaurant|hotel|clinic|title)/i,
  name: /(^name$|contact\s*name|person|owner|full\s*name|first\s*name|customer|client\s*name)/i,
  city: /(city|town|area|location|locality|district|address)/i,
};

export function guessMapping(headers: string[]): Record<MappedField, string> {
  const used = new Set<string>();
  const mapping = { name: "", company: "", phone: "", email: "", city: "" } as Record<MappedField, string>;
  for (const field of ["email", "phone", "company", "name", "city"] as MappedField[]) {
    const match = headers.find((header) => !used.has(header) && GUESSES[field].test(header));
    if (match) {
      mapping[field] = match;
      used.add(match);
    }
  }
  return mapping;
}

/** A tiny CSV parser (quoted fields, commas, newlines, "" escapes, ; or tab separators). */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.slice(0, clean.indexOf("\n") === -1 ? undefined : clean.indexOf("\n"));
  const separator = [",", ";", "\t"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < clean.length; index += 1) {
    const char = clean[index];
    if (quoted) {
      if (char === '"' && clean[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === separator) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && clean[index + 1] === "\n") index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

/** Escape one CSV cell (also defuses spreadsheet formulas). */
export function csvCell(value: unknown) {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
