"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/db/server";
import { recordAudit, requirePermission } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/env";
import { PAY_KIND_LABELS, PAY_KIND_VALUES, PAY_STATUS_VALUES, PAY_TYPE_VALUES, isIsoDate, periodLabel } from "@/lib/company";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERIOD = /^\d{4}-\d{2}$/;

const money = (value: FormDataEntryValue | null) => {
  const number = Number(String(value ?? "").replace(/[,\s₹]/g, ""));
  return Number.isFinite(number) && number >= 0 ? Math.round(number * 100) / 100 : null;
};

function refresh(period?: string) {
  revalidatePath("/admin/payroll");
  revalidatePath("/staff/pay");
  if (period) revalidatePath(`/admin/payroll?period=${period}`);
}

function back(period: string, flag: string) {
  redirect(`/admin/payroll?period=${PERIOD.test(period) ? period : ""}&${flag}`);
}

/** Pay setup lives on the profile. Checked here, then written with the system client (a non-manager accounts user can't update profiles). */
export async function savePaySetup(formData: FormData) {
  await requirePermission("accounts");
  const id = String(formData.get("user_id") ?? "");
  const period = String(formData.get("period") ?? "");
  if (!UUID.test(id)) return;
  const payType = String(formData.get("pay_type") ?? "none");
  const rate = money(formData.get("commission_rate"));
  const day = Number(formData.get("pay_day") ?? 0);

  await createAdminClient()
    .from("profiles")
    .update({
      pay_type: PAY_TYPE_VALUES.includes(payType) ? payType : "none",
      pay_amount: money(formData.get("pay_amount")),
      commission_rate: rate !== null ? Math.min(rate, 100) : null,
      pay_day: day >= 1 && day <= 31 ? Math.round(day) : null,
      pay_notes: String(formData.get("pay_notes") ?? "").trim().slice(0, 1000) || null,
    })
    .eq("id", id);
  await recordAudit("update", "profiles", id, { fields: ["pay setup"] });
  refresh();
  back(period, "saved=setup");
}

export async function saveEntry(formData: FormData) {
  const actor = await requirePermission("accounts");
  const id = String(formData.get("id") ?? "");
  const userId = String(formData.get("user_id") ?? "");
  const period = String(formData.get("period") ?? "");
  const kind = String(formData.get("kind") ?? "salary");
  const status = String(formData.get("status") ?? "pending");
  const amount = money(formData.get("amount"));
  const payDate = String(formData.get("pay_date") ?? "");
  if (!UUID.test(userId) || !PERIOD.test(period) || amount === null) back(period, "error=entry");

  const values = {
    user_id: userId,
    period,
    kind: PAY_KIND_VALUES.includes(kind) ? kind : "salary",
    label: String(formData.get("label") ?? "").trim().slice(0, 160) || null,
    amount: amount as number,
    status: PAY_STATUS_VALUES.includes(status) ? status : "pending",
    pay_date: isIsoDate(payDate) ? payDate : null,
    notes: String(formData.get("notes") ?? "").trim().slice(0, 2000) || null,
    reference: String(formData.get("reference") ?? "").trim().slice(0, 120) || null,
    paid_at: status === "paid" ? new Date().toISOString() : null,
  };

  const db = createClient();
  if (UUID.test(id)) {
    await db.from("payroll_entries").update(values).eq("id", id);
    await recordAudit("update", "payroll_entries", id, { status: values.status, amount: values.amount });
  } else {
    const { data } = await db.from("payroll_entries").insert({ ...values, created_by: actor.id }).select("id").maybeSingle();
    if (data) await recordAudit("create", "payroll_entries", (data as { id: string }).id, { kind: values.kind, amount: values.amount });
  }
  refresh(period);
  back(period, "saved=entry");
}

/** Quick status change, e.g. Scheduled -> Paid. Emails the person when money goes out. */
export async function setEntryStatus(formData: FormData) {
  await requirePermission("accounts");
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  const period = String(formData.get("period") ?? "");
  if (!UUID.test(id) || !PAY_STATUS_VALUES.includes(status)) return;

  const db = createClient();
  const { data } = await db
    .from("payroll_entries")
    .update({ status, paid_at: status === "paid" ? new Date().toISOString() : null })
    .eq("id", id)
    .select("user_id, kind, label, amount, currency, period")
    .maybeSingle();
  const entry = data as { user_id: string; kind: string; label: string | null; amount: number; currency: string; period: string } | null;
  await recordAudit("status", "payroll_entries", id, { status });

  if (entry && status === "paid") {
    const { data: person } = await createAdminClient().from("profiles").select("email, display_name").eq("id", entry.user_id).maybeSingle();
    if (person?.email) {
      await sendEmail({
        to: String(person.email),
        subject: `Paid: ${entry.label ?? PAY_KIND_LABELS[entry.kind]} (${periodLabel(entry.period)})`,
        text: `Hi ${String(person.display_name ?? "").split(" ")[0] || "there"},\n\n${entry.currency} ${entry.amount.toLocaleString("en-IN")} for ${entry.label ?? PAY_KIND_LABELS[entry.kind]} (${periodLabel(entry.period)}) has been marked as paid.\n\nSee your pay history: ${getAppUrl()}/staff/pay`,
      });
    }
  }
  refresh(period);
}

export async function deleteEntry(formData: FormData) {
  await requirePermission("accounts");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const db = createClient();
  await db.from("payroll_entries").delete().eq("id", id);
  await recordAudit("delete", "payroll_entries", id);
  refresh(String(formData.get("period") ?? ""));
}

/** Adds this month's salary / stipend for everyone on a fixed pay, skipping anyone who already has one. */
export async function generateSalaries(formData: FormData) {
  const actor = await requirePermission("accounts");
  const period = String(formData.get("period") ?? "");
  if (!PERIOD.test(period)) return;

  const system = createAdminClient();
  const db = createClient();
  const [{ data: people }, { data: existing }] = await Promise.all([
    system.from("profiles").select("id, pay_type, pay_amount, pay_day").eq("is_active", true).in("pay_type", ["salary", "stipend", "salary_commission"]),
    db.from("payroll_entries").select("user_id, kind").eq("period", period).in("kind", ["salary", "stipend"]),
  ]);
  const have = new Set(((existing ?? []) as { user_id: string }[]).map((row) => row.user_id));
  const [year, month] = period.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  // Pay for a month goes out the next month on the person's pay day (default: the 5th).
  const payMonth = new Date(Date.UTC(year, month, 1));

  const rows = ((people ?? []) as { id: string; pay_type: string; pay_amount: number | null; pay_day: number | null }[])
    .filter((person) => !have.has(person.id) && Number(person.pay_amount) > 0)
    .map((person) => {
      const day = Math.min(person.pay_day ?? 5, 28);
      const payDate = new Date(Date.UTC(payMonth.getUTCFullYear(), payMonth.getUTCMonth(), day)).toISOString().slice(0, 10);
      const kind = person.pay_type === "stipend" ? "stipend" : "salary";
      return {
        user_id: person.id,
        period,
        kind,
        label: `${kind === "stipend" ? "Stipend" : "Salary"} · ${periodLabel(period)}`,
        amount: Number(person.pay_amount),
        status: "scheduled",
        pay_date: payDate,
        notes: `For 1–${lastDay} ${periodLabel(period)}.`,
        created_by: actor.id,
      };
    });
  if (rows.length) await db.from("payroll_entries").insert(rows);
  await recordAudit("generate", "payroll_entries", null, { period, count: rows.length });
  refresh(period);
  back(period, `generated=${rows.length}`);
}
