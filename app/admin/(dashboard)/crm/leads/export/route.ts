import { NextResponse } from "next/server";
import { can, getCurrentProfile, recordAudit } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { csvCell } from "@/lib/call-lists";
import { LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS, OPEN_STATUSES } from "@/lib/crm";
import { applyLeadFilters, readLeadFilters } from "@/lib/lead-filters";

const COLUMNS = [
  ["company", "Business"],
  ["contact_name", "Contact"],
  ["designation", "Role"],
  ["phone", "Phone"],
  ["email", "Email"],
  ["website", "Website"],
  ["social_url", "Social"],
  ["city", "City"],
  ["country", "Country"],
  ["industry", "Industry"],
  ["status", "Stage"],
  ["priority", "Priority"],
  ["source", "Source"],
  ["site", "Brand"],
  ["next_follow_up", "Follow-up"],
  ["last_contacted_at", "Last contacted"],
  ["notes", "Notes"],
  ["created_at", "Added"],
] as const;

/** The leads matching the page's filters, as CSV. Policies apply, so people only get the leads they can see. */
export async function GET(request: Request) {
  const profile = await getCurrentProfile();
  if (!profile || !(await can(profile, "crm"))) return new NextResponse("Not found", { status: 404 });
  const filters = readLeadFilters(Object.fromEntries(new URL(request.url).searchParams));
  const query = createClient()
    .from("crm_leads")
    .select(COLUMNS.map(([key]) => key).join(", "))
    .limit(5000);
  const { data } = await applyLeadFilters(query, filters, { me: profile.id, today: new Date().toISOString().slice(0, 10), openStatuses: OPEN_STATUSES });
  const rows = (data ?? []) as unknown as Record<string, string | null>[];
  const lines = [COLUMNS.map(([, label]) => label).map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(
      COLUMNS.map(([key]) => {
        const value = row[key];
        if (key === "status") return LEAD_STATUS_LABELS[value ?? ""] ?? value;
        if (key === "source") return LEAD_SOURCE_LABELS[value ?? ""] ?? value;
        return value;
      })
        .map(csvCell)
        .join(","),
    );
  }
  await recordAudit("export", "crm_leads", null, { count: rows.length });
  return new NextResponse(`﻿${lines.join("\r\n")}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="lynvo-leads-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
