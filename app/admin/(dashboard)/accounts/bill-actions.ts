"use server";

import { requirePermission, recordAudit } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { getAiBinding, getMediaBucket } from "@/lib/db/cloudflare";
import { AiUnavailable, extractBill } from "@/lib/ai";
import { EXPENSE_CATEGORIES, GST_RATES, INCOME_CATEGORIES } from "@/lib/accounts";
import { PAYMENT_METHODS, todayIso } from "@/lib/admin/billing";

const TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const BILL_KEY = /^private\/bills\/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/;
const MAX_BYTES = 5 * 1024 * 1024;

export type BillPrefill = {
  entry_type: "income" | "expense";
  entry_date: string;
  category: string;
  party_name: string;
  party_gstin: string;
  bill_number: string;
  amount: number;
  gst_rate: number;
  gst_amount: number;
  tds_amount: number;
  currency: string;
  payment_method: string;
  reference: string;
  description: string;
};

export type ScanResult =
  | { ok: true; attachmentKey: string; attachmentName: string; fields: BillPrefill | null; warning: string | null }
  | { ok: false; error: string };

/** Pulls the text out of a PDF (its text layer) or a photo of a bill (a vision model). */
async function readText(file: File, bytes: ArrayBuffer) {
  const ai = getAiBinding();
  if (!ai?.toMarkdown) return "";
  const result = (await ai.toMarkdown([{ name: file.name || "bill.pdf", blob: new Blob([bytes], { type: file.type }) }])) as
    | { data?: string; format?: string }[]
    | { data?: string; format?: string };
  const list = Array.isArray(result) ? result : [result];
  return list
    .filter((item) => item?.format !== "error")
    .map((item) => String(item?.data ?? ""))
    .join("\n")
    .trim();
}

const clean = (value: string, max: number) => value.replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Step 1 of "Add from a bill": keep the file privately in R2 and let the AI
 * read it. Nothing is written to the books; the person checks the
 * pre-filled form and saves it.
 */
export async function scanBill(formData: FormData): Promise<ScanResult> {
  await requirePermission("accounts");
  const file = formData.get("bill");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a PDF or a photo of the bill." };
  const ext = TYPES[file.type];
  if (!ext) return { ok: false, error: "Upload a PDF, JPG, PNG or WebP file." };
  if (file.size > MAX_BYTES) return { ok: false, error: "That file is over 5 MB. Compress it or upload a smaller scan." };

  const bytes = await file.arrayBuffer();
  const attachmentKey = `private/bills/${crypto.randomUUID()}.${ext}`;
  const attachmentName = clean(file.name || `bill.${ext}`, 160);
  try {
    await getMediaBucket().put(attachmentKey, bytes, { httpMetadata: { contentType: file.type } });
  } catch {
    return { ok: false, error: "Could not store the file. Please try again." };
  }
  await recordAudit("upload", "ledger_bills", null, { key: attachmentKey });

  let text = "";
  try {
    text = await readText(file, bytes);
  } catch {
    text = "";
  }
  if (text.replace(/[^a-z0-9]/gi, "").length < 20) {
    return {
      ok: true,
      attachmentKey,
      attachmentName,
      fields: null,
      warning: "The file is saved, but no text could be read from it (it may be a scanned image inside a PDF). Fill the details below by hand.",
    };
  }

  const categories = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];
  try {
    const bill = await extractBill(text, { categories, paymentMethods: PAYMENT_METHODS.map((method) => method.value), today: todayIso() });
    const isIncome = bill.is_income === true;
    const category = categories.includes(bill.category as (typeof categories)[number]) ? bill.category : isIncome ? "Other income" : "Other expense";
    const gstin = clean(bill.vendor_gstin, 20).toUpperCase();
    const total = Math.max(0, Math.round(Number(bill.total || 0) * 100) / 100);
    const gst = Math.min(total, Math.max(0, Math.round(Number(bill.gst_amount || 0) * 100) / 100));
    return {
      ok: true,
      attachmentKey,
      attachmentName,
      warning: null,
      fields: {
        entry_type: isIncome ? "income" : "expense",
        entry_date: /^\d{4}-\d{2}-\d{2}$/.test(bill.bill_date) && bill.bill_date <= todayIso() ? bill.bill_date : todayIso(),
        category,
        party_name: clean(bill.vendor, 160),
        party_gstin: /^[0-9A-Z]{15}$/.test(gstin) ? gstin : "",
        bill_number: clean(bill.bill_number, 80),
        amount: total,
        gst_rate: GST_RATES.includes(Number(bill.gst_rate)) ? Number(bill.gst_rate) : 0,
        gst_amount: gst,
        tds_amount: Math.max(0, Math.round(Number(bill.tds_amount || 0) * 100) / 100),
        currency: /^[A-Za-z]{3}$/.test(bill.currency) ? bill.currency.toUpperCase() : "INR",
        payment_method: PAYMENT_METHODS.some((method) => method.value === bill.payment_method) ? bill.payment_method : "bank_transfer",
        reference: clean(bill.reference, 120),
        description: clean(bill.description, 500),
      },
    };
  } catch (error) {
    return {
      ok: true,
      attachmentKey,
      attachmentName,
      fields: null,
      warning: `The file is saved, but the AI couldn't read it${error instanceof AiUnavailable ? `: ${error.message}` : "."} Fill the details below by hand.`,
    };
  }
}

/** Throws away an uploaded bill the person decided not to save. */
export async function discardBill(attachmentKey: string) {
  await requirePermission("accounts");
  if (!BILL_KEY.test(attachmentKey)) return;
  // Never delete a bill that a saved entry already points to.
  const { data } = await createClient().from("ledger_entries").select("id").eq("attachment_key", attachmentKey).limit(1);
  if ((data ?? []).length > 0) return;
  await getMediaBucket().delete(attachmentKey).catch(() => undefined);
}
