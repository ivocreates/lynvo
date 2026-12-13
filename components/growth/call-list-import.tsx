"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { appendCallListRows, createCallList, finishImport } from "@/app/admin/(dashboard)/growth/lists/actions";
import { FIELD_LABELS, MAPPED_FIELDS, guessMapping, parseCsv, type MappedField } from "@/lib/call-lists";

const FIELD = "w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm focus:border-brand-700 focus:outline-none";
const MAX_ROWS = 5000;
const CHUNK = 1000;

type Sheet = { name: string; rows: string[][] };

function text(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  // Excel stores phone numbers as numbers: 9876543210 must not become 9.87e9.
  if (typeof value === "number") return Number.isInteger(value) ? value.toFixed(0) : String(value);
  return String(value).trim();
}

/** Column names, with blanks filled and repeats numbered so every column keeps its own value. */
function headersOf(row: string[], width: number) {
  const seen = new Map<string, number>();
  return Array.from({ length: Math.max(width, row.length) }, (_, index) => {
    const base = (row[index] || `Column ${index + 1}`).slice(0, 200);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base} (${count})`;
  });
}

export default function CallListImport({ team, me }: { team: { id: string; name: string }[]; me: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState("");
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<Record<MappedField, string>>({ name: "", company: "", phone: "", email: "", city: "" });
  const [name, setName] = useState("");
  const [assignee, setAssignee] = useState(me);
  const [status, setStatus] = useState<{ busy: boolean; message: string }>({ busy: false, message: "" });

  const sheet = sheets[sheetIndex];
  const headers = sheet ? headersOf(sheet.rows[headerRow] ?? [], Math.max(...sheet.rows.slice(0, 50).map((row) => row.length))) : [];
  const body = sheet ? sheet.rows.slice(headerRow + 1) : [];

  function load(next: Sheet[], fileName: string) {
    const usable = next.map((entry) => ({ ...entry, rows: entry.rows.filter((row) => row.some((value) => value !== "")) })).filter((entry) => entry.rows.length > 1);
    if (!usable.length) {
      setStatus({ busy: false, message: "That file looks empty. It needs a header row and at least one row of data." });
      return;
    }
    setSheets(usable);
    setSheetIndex(0);
    setHeaderRow(0);
    setMapping(guessMapping(headersOf(usable[0].rows[0], usable[0].rows[0].length)));
    setName(fileName.replace(/\.(xlsx|csv|txt)$/i, ""));
    setStatus({ busy: false, message: "" });
  }

  async function pick(chosen: File | undefined) {
    if (!chosen) return;
    if (chosen.size > 15 * 1024 * 1024) {
      setStatus({ busy: false, message: "That file is over 15 MB. Split it into smaller files." });
      return;
    }
    setFile(chosen.name);
    setStatus({ busy: true, message: "Reading the file…" });
    try {
      if (/\.xlsx$/i.test(chosen.name)) {
        const { default: readXlsxFile } = await import("read-excel-file/browser");
        const result = await readXlsxFile(chosen);
        load(result.map((entry) => ({ name: entry.sheet, rows: entry.data.map((row) => row.map(text)) })), chosen.name);
      } else if (/\.(csv|txt)$/i.test(chosen.name)) {
        load([{ name: "Sheet 1", rows: parseCsv(await chosen.text()).map((row) => row.map((value) => value.trim())) }], chosen.name);
      } else {
        setStatus({ busy: false, message: "Use an .xlsx or .csv file. Old .xls files: open in Excel or Google Sheets and save as .xlsx first." });
      }
    } catch {
      setStatus({ busy: false, message: "Couldn't read that file. Open it in Excel or Google Sheets, save as .xlsx, and try again." });
    }
  }

  function changeHeaderRow(index: number) {
    setHeaderRow(index);
    if (sheet) setMapping(guessMapping(headersOf(sheet.rows[index] ?? [], 0)));
  }

  async function save() {
    if (!sheet) return;
    if (!mapping.phone && !mapping.email) {
      setStatus({ busy: false, message: "Pick which column has the phone number (or email)." });
      return;
    }
    const rows = body.slice(0, MAX_ROWS).map((row) => {
      const data: Record<string, string> = {};
      headers.forEach((header, index) => {
        if (row[index]) data[header.slice(0, 200)] = String(row[index]).slice(0, 2000);
      });
      const get = (field: MappedField) => {
        const column = mapping[field];
        if (!column) return null;
        const value = row[headers.indexOf(column)];
        return value ? String(value).slice(0, 2000) : null;
      };
      return { data, name: get("name"), company: get("company"), phone: get("phone"), email: get("email"), city: get("city") };
    });
    setStatus({ busy: true, message: `Saving ${rows.length} rows…` });
    const first = await createCallList({ name: name || file, sourceFile: file, columns: headers.slice(0, 60), assignedTo: assignee || null, rows: rows.slice(0, CHUNK) });
    if (!first.ok || !first.id) {
      setStatus({ busy: false, message: first.message });
      return;
    }
    for (let offset = CHUNK; offset < rows.length; offset += CHUNK) {
      setStatus({ busy: true, message: `Saving rows ${offset + 1}–${Math.min(rows.length, offset + CHUNK)} of ${rows.length}…` });
      const result = await appendCallListRows(first.id, offset, rows.slice(offset, offset + CHUNK));
      if (!result.ok) {
        setStatus({ busy: false, message: `Saved the first ${offset} rows. ${result.message}` });
        break;
      }
    }
    await finishImport(first.id);
    router.push(`/admin/growth/lists/${first.id}`);
  }

  if (!sheet) {
    return (
      <div
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          pick(event.dataTransfer.files[0]);
        }}
        className="flex flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed border-border bg-surface p-8 text-center"
      >
        <FileSpreadsheet aria-hidden className="h-10 w-10 text-brand-700" />
        <div>
          <p className="font-medium text-ink-900">Drop an Excel or CSV file here</p>
          <p className="mt-1 text-sm text-text-primary/70">First row = column names (Name, Phone, Business, City…). Up to {MAX_ROWS.toLocaleString("en-IN")} rows.</p>
        </div>
        <input ref={input} type="file" accept=".xlsx,.csv,.txt" className="hidden" onChange={(event) => pick(event.target.files?.[0])} />
        <button type="button" onClick={() => input.current?.click()} disabled={status.busy} className="inline-flex items-center gap-2 rounded-card bg-ink-900 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50">
          {status.busy ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Upload aria-hidden className="h-4 w-4" />} Choose file
        </button>
        {status.message && <p role="status" className="text-sm text-text-primary/80">{status.message}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-card border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <FileSpreadsheet aria-hidden className="h-4 w-4 text-brand-700" />
        <span className="font-medium text-ink-900">{file}</span>
        <span className="text-text-primary/60">· {body.length.toLocaleString("en-IN")} rows{body.length > MAX_ROWS ? ` (only the first ${MAX_ROWS} will be imported)` : ""}</span>
        <button type="button" onClick={() => setSheets([])} className="ml-auto text-xs text-text-primary/60 hover:underline">Choose another file</button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {sheets.length > 1 && (
          <label className="text-xs text-text-primary/70">
            Sheet
            <select value={sheetIndex} onChange={(event) => { const next = Number(event.target.value); setSheetIndex(next); setHeaderRow(0); setMapping(guessMapping(headersOf(sheets[next].rows[0], 0))); }} className={`${FIELD} mt-1`}>
              {sheets.map((entry, index) => <option key={entry.name} value={index}>{entry.name}</option>)}
            </select>
          </label>
        )}
        <label className="text-xs text-text-primary/70">
          Column names are in row
          <select value={headerRow} onChange={(event) => changeHeaderRow(Number(event.target.value))} className={`${FIELD} mt-1`}>
            {sheet.rows.slice(0, 10).map((row, index) => <option key={index} value={index}>Row {index + 1}: {row.filter(Boolean).slice(0, 3).join(", ").slice(0, 50)}</option>)}
          </select>
        </label>
      </div>

      <fieldset>
        <legend className="text-sm font-medium text-ink-900">Which column is which?</legend>
        <p className="text-xs text-text-primary/60">We guessed. Every other column is kept too and shown on each row.</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-5">
          {MAPPED_FIELDS.map((field) => (
            <label key={field} className="text-xs text-text-primary/70">
              {FIELD_LABELS[field]}
              <select value={mapping[field]} onChange={(event) => setMapping({ ...mapping, [field]: event.target.value })} className={`${FIELD} mt-1`}>
                <option value="">—</option>
                {headers.map((header) => <option key={header} value={header}>{header}</option>)}
              </select>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="overflow-x-auto rounded-card border border-border">
        <table className="min-w-full text-xs">
          <thead className="bg-canvas-warm">
            <tr>{headers.map((header) => <th key={header} className="whitespace-nowrap px-2 py-1.5 text-left font-medium">{header}</th>)}</tr>
          </thead>
          <tbody>
            {body.slice(0, 5).map((row, index) => (
              <tr key={index} className="border-t border-border">{headers.map((header, column) => <td key={header} className="max-w-[16rem] truncate whitespace-nowrap px-2 py-1.5">{row[column]}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="text-xs text-text-primary/70">List name<input value={name} onChange={(event) => setName(event.target.value)} className={`${FIELD} mt-1`} /></label>
        <label className="text-xs text-text-primary/70">
          Give it to
          <select value={assignee} onChange={(event) => setAssignee(event.target.value)} className={`${FIELD} mt-1`}>
            <option value="">Nobody yet</option>
            {team.map((person) => <option key={person.id} value={person.id}>{person.id === me ? `${person.name} (me)` : person.name}</option>)}
          </select>
        </label>
        <button type="button" onClick={save} disabled={status.busy} className="inline-flex items-center justify-center gap-2 rounded-card bg-ink-900 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50">
          {status.busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Create list
        </button>
      </div>
      {status.message && <p role="status" className="text-sm text-text-primary/80">{status.message}</p>}
    </div>
  );
}
