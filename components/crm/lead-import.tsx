"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { importLeadRows, type ImportReport, type ImportRow } from "@/app/admin/(dashboard)/crm/leads/bulk-actions";
import { parseCsv } from "@/lib/call-lists";

const FIELD = "w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm focus:border-brand-700 focus:outline-none";
const FIELDS = [
  { key: "company", label: "Business name", required: true, guess: /(business|company|firm|shop|store|organi[sz]ation|brand|restaurant|hotel|clinic|^name$)/i },
  { key: "contact_name", label: "Contact person", guess: /(contact\s*name|person|owner|full\s*name|first\s*name|customer|^contact$)/i },
  { key: "designation", label: "Role", guess: /(designation|role|position|job\s*title)/i },
  { key: "phone", label: "Phone", guess: /(phone|mobile|mob\b|contact\s*no|cell|whats\s*app|number|tel)/i },
  { key: "email", label: "Email", guess: /(e-?mail|mail\s*id)/i },
  { key: "website", label: "Website", guess: /(website|web\s*site|url|domain|site)/i },
  { key: "city", label: "City / location", guess: /(city|town|area|location|locality|district|address)/i },
  { key: "country", label: "Country", guess: /(country|nation)/i },
  { key: "industry", label: "Industry / trade", guess: /(industry|trade|category|sector|type)/i },
  { key: "priority", label: "Priority", guess: /(priority|grade|rank|tier)/i },
] as const;
type Key = (typeof FIELDS)[number]["key"];
const CHUNK = 200;

function text(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  if (typeof value === "number") return Number.isInteger(value) ? value.toFixed(0) : String(value);
  return String(value).trim();
}

function headersOf(row: string[], width: number) {
  const seen = new Map<string, number>();
  return Array.from({ length: Math.max(width, row.length) }, (_, index) => {
    const base = (row[index] || `Column ${index + 1}`).slice(0, 120);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base} (${count})`;
  });
}

function guess(headers: string[]) {
  const used = new Set<string>();
  const mapping = {} as Record<Key, string>;
  for (const field of [...FIELDS].sort((a, b) => (a.key === "company" ? 1 : b.key === "company" ? -1 : 0))) {
    const match = headers.find((header) => !used.has(header) && field.guess.test(header));
    mapping[field.key] = match ?? "";
    if (match) used.add(match);
  }
  return mapping;
}

type Sheet = { name: string; rows: string[][] };

export default function LeadImport({ sources, owners, me }: { sources: { value: string; label: string }[]; owners: { id: string; label: string }[]; me: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState("");
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  const [mapping, setMapping] = useState<Record<Key, string>>({} as Record<Key, string>);
  const [keepRest, setKeepRest] = useState(true);
  const [source, setSource] = useState("other");
  const [site, setSite] = useState("studio");
  const [owner, setOwner] = useState(me);
  const [status, setStatus] = useState({ busy: false, message: "" });
  const [report, setReport] = useState<ImportReport | null>(null);

  // Sheets whose first row looks like the same kind of table are imported together.
  const first = sheets[picked[0] ?? 0];
  const headers = first ? headersOf(first.rows[0] ?? [], Math.max(...first.rows.slice(0, 30).map((row) => row.length))) : [];
  const total = picked.reduce((sum, index) => sum + Math.max(0, (sheets[index]?.rows.length ?? 1) - 1), 0);

  function load(next: Sheet[], name: string) {
    const usable = next.map((sheet) => ({ ...sheet, rows: sheet.rows.filter((row) => row.some(Boolean)) })).filter((sheet) => sheet.rows.length > 1);
    if (!usable.length) return setStatus({ busy: false, message: "That file looks empty." });
    setSheets(usable);
    setPicked([0]);
    setMapping(guess(headersOf(usable[0].rows[0], usable[0].rows[0].length)));
    setFile(name);
    setReport(null);
    setStatus({ busy: false, message: "" });
  }

  async function pick(chosen: File | undefined) {
    if (!chosen) return;
    setStatus({ busy: true, message: "Reading…" });
    try {
      if (/\.xlsx$/i.test(chosen.name)) {
        const { default: readXlsxFile } = await import("read-excel-file/browser");
        const result = await readXlsxFile(chosen);
        load(result.map((sheet) => ({ name: sheet.sheet, rows: sheet.data.map((row) => row.map(text)) })), chosen.name);
      } else if (/\.(csv|txt)$/i.test(chosen.name)) {
        load([{ name: "Sheet 1", rows: parseCsv(await chosen.text()) }], chosen.name);
      } else setStatus({ busy: false, message: "Use an .xlsx or .csv file." });
    } catch {
      setStatus({ busy: false, message: "Couldn't read that file. Save it as .xlsx and try again." });
    }
  }

  function rowsFor(sheet: Sheet): ImportRow[] {
    const sheetHeaders = headersOf(sheet.rows[0] ?? [], Math.max(...sheet.rows.slice(0, 30).map((row) => row.length)));
    const sheetMapping = sheet === first ? mapping : guess(sheetHeaders);
    const mapped = new Set(Object.values(sheetMapping).filter(Boolean));
    return sheet.rows.slice(1).map((row) => {
      const get = (key: Key) => {
        const column = sheetMapping[key];
        const index = column ? sheetHeaders.indexOf(column) : -1;
        return index >= 0 ? row[index] || null : null;
      };
      const extra = keepRest
        ? sheetHeaders
            .map((header, index) => (!mapped.has(header) && row[index] && !/^#$/.test(header) ? `${header}: ${row[index]}` : ""))
            .filter(Boolean)
            .join("\n")
        : "";
      return {
        company: get("company") ?? "",
        contact_name: get("contact_name"),
        designation: get("designation"),
        phone: get("phone"),
        email: get("email"),
        website: get("website"),
        city: get("city"),
        country: get("country"),
        industry: get("industry"),
        priority: get("priority"),
        notes: [`Imported from ${file}${sheets.length > 1 ? ` (${sheet.name})` : ""}.`, extra].filter(Boolean).join("\n").slice(0, 4000),
      };
    });
  }

  async function save() {
    if (!mapping.company) return setStatus({ busy: false, message: "Pick the column with the business name." });
    const rows = picked.flatMap((index) => rowsFor(sheets[index])).filter((row) => row.company || row.contact_name);
    const combined: ImportReport = { ok: true, message: "", created: 0, merged: [], failed: 0 };
    for (let offset = 0; offset < rows.length; offset += CHUNK) {
      setStatus({ busy: true, message: `Importing ${Math.min(rows.length, offset + CHUNK)} of ${rows.length}…` });
      const result = await importLeadRows(rows.slice(offset, offset + CHUNK), { source, site, owner });
      combined.created += result.created;
      combined.merged.push(...result.merged);
      combined.failed += result.failed;
    }
    setReport(combined);
    setStatus({ busy: false, message: "" });
    router.refresh();
  }

  if (report) {
    return (
      <div className="rounded-card border border-border bg-surface p-4 text-sm">
        <p className="font-medium text-ink-900">
          {report.created} new lead{report.created === 1 ? "" : "s"} added
          {report.merged.length ? `, ${report.merged.length} matched existing records` : ""}
          {report.failed ? `, ${report.failed} skipped` : ""}.
        </p>
        {report.merged.length > 0 && (
          <details className="mt-2">
            <summary className="cursor-pointer text-text-primary/70">Which ones were already in the CRM</summary>
            <ul className="mt-1 list-disc pl-5 text-xs text-text-primary/70">
              {report.merged.slice(0, 100).map((entry, index) => (
                <li key={index}>
                  {entry.company} <span className="text-text-primary/50">(same {entry.matchedOn === "domain" ? "website" : entry.matchedOn === "name" ? "name and town" : entry.matchedOn})</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        <button type="button" onClick={() => (setReport(null), setSheets([]))} className="mt-3 rounded-card border border-border px-3 py-1.5 hover:bg-canvas-warm">
          Import another file
        </button>
      </div>
    );
  }

  if (!first) {
    return (
      <div
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          pick(event.dataTransfer.files[0]);
        }}
        className="flex flex-col items-center gap-3 rounded-card border-2 border-dashed border-border bg-surface p-6 text-center"
      >
        <FileSpreadsheet aria-hidden className="h-8 w-8 text-brand-700" />
        <p className="text-sm text-text-primary/80">Drop an Excel (.xlsx) or CSV file. Each business is added once: rows matching an existing lead update it instead.</p>
        <input ref={input} type="file" accept=".xlsx,.csv,.txt" className="hidden" onChange={(event) => pick(event.target.files?.[0])} />
        <button type="button" onClick={() => input.current?.click()} disabled={status.busy} className="inline-flex items-center gap-2 rounded-card bg-ink-900 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
          {status.busy ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Upload aria-hidden className="h-4 w-4" />} Choose file
        </button>
        {status.message && <p role="status" className="text-sm">{status.message}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-card border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <FileSpreadsheet aria-hidden className="h-4 w-4 text-brand-700" />
        <span className="font-medium text-ink-900">{file}</span>
        <span className="text-text-primary/60">· {total} rows</span>
        <button type="button" onClick={() => setSheets([])} className="ml-auto text-xs text-text-primary/60 hover:underline">
          Choose another file
        </button>
      </div>
      {sheets.length > 1 && (
        <fieldset>
          <legend className="text-xs text-text-primary/70">Sheets to import (tick the ones that are lists of businesses)</legend>
          <div className="mt-1 flex flex-wrap gap-3 text-sm">
            {sheets.map((sheet, index) => (
              <label key={sheet.name} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={picked.includes(index)}
                  onChange={() => {
                    const next = picked.includes(index) ? picked.filter((value) => value !== index) : [...picked, index].sort();
                    setPicked(next.length ? next : [index]);
                    if (!picked.includes(index) && !picked.length) setMapping(guess(headersOf(sheet.rows[0], sheet.rows[0].length)));
                  }}
                />
                {sheet.name} <span className="text-text-primary/50">({sheet.rows.length - 1})</span>
              </label>
            ))}
          </div>
          {picked.length > 1 && <p className="mt-1 text-[11px] text-text-primary/60">Other sheets use their own column names, matched automatically.</p>}
        </fieldset>
      )}
      <div className="grid gap-3 sm:grid-cols-5">
        {FIELDS.map((field) => (
          <label key={field.key} className="text-xs text-text-primary/70">
            {field.label}
            {"required" in field && field.required && " *"}
            <select value={mapping[field.key] ?? ""} onChange={(event) => setMapping({ ...mapping, [field.key]: event.target.value })} className={`${FIELD} mt-1`}>
              <option value="">—</option>
              {headers.map((header) => <option key={header} value={header}>{header}</option>)}
            </select>
          </label>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={keepRest} onChange={(event) => setKeepRest(event.target.checked)} />
        Keep every other column (notes, email drafts, sources…) in the lead&apos;s research notes
      </label>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <label className="text-xs text-text-primary/70">
          Source
          <select value={source} onChange={(event) => setSource(event.target.value)} className={`${FIELD} mt-1`}>
            {sources.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}
          </select>
        </label>
        <label className="text-xs text-text-primary/70">
          Brand
          <select value={site} onChange={(event) => setSite(event.target.value)} className={`${FIELD} mt-1`}>
            <option value="studio">lynvo.studio</option>
            <option value="tech">lynvo.tech</option>
          </select>
        </label>
        <label className="text-xs text-text-primary/70">
          Owner
          <select value={owner} onChange={(event) => setOwner(event.target.value)} className={`${FIELD} mt-1`}>
            {owners.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select>
        </label>
        <button type="button" onClick={save} disabled={status.busy} className="inline-flex items-center justify-center gap-2 rounded-card bg-ink-900 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50">
          {status.busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Import {total} rows
        </button>
      </div>
      {status.message && <p role="status" className="text-sm text-text-primary/80">{status.message}</p>}
    </div>
  );
}
