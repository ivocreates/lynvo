import { NextResponse } from "next/server";
import { can, getCurrentProfile, hasRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { MARKER_LABELS, csvCell } from "@/lib/call-lists";

/** The list as CSV: the original columns plus marker, note and call-back date. */
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const profile = await getCurrentProfile();
  if (!profile || !(await can(profile, "call_lists")) || !/^[0-9a-f-]{36}$/i.test(params.id)) return new NextResponse("Not found", { status: 404 });
  const db = createAdminClient();
  const { data } = await db.from("call_lists").select("*").eq("id", params.id).maybeSingle();
  const list = data as { id: string; name: string; columns: string[]; assigned_to: string | null; created_by: string | null } | null;
  if (!list || !(hasRole(profile, "junior_partner") || list.assigned_to === profile.id || list.created_by === profile.id)) return new NextResponse("Not found", { status: 404 });

  const { data: rows } = await db.from("call_list_rows").select("data, status, note, follow_up_on, lead_id").eq("list_id", list.id).order("position", { ascending: true }).limit(5000);
  const columns = Array.isArray(list.columns) ? list.columns : [];
  const lines = [[...columns, "Marker", "Note", "Call back on", "In CRM"].map(csvCell).join(",")];
  for (const row of (rows ?? []) as { data: Record<string, string>; status: string; note: string | null; follow_up_on: string | null; lead_id: string | null }[]) {
    lines.push([...columns.map((column) => row.data?.[column] ?? ""), MARKER_LABELS[row.status] ?? row.status, row.note ?? "", row.follow_up_on ?? "", row.lead_id ? "Yes" : ""].map(csvCell).join(","));
  }
  const filename = `${list.name.replace(/[^\w\- ]+/g, "").trim() || "call-list"}.csv`;
  return new NextResponse(`﻿${lines.join("\r\n")}`, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${filename}"`, "cache-control": "no-store" },
  });
}
