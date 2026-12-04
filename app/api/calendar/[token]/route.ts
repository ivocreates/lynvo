import { NextResponse } from "next/server";
import { contextForUser, createClientForUser } from "@/lib/db/server";
import { getCalendarItems, profileForCalendarToken, toIcs } from "@/lib/calendar";
import { addDays } from "@/lib/company";
import { holdsAllPermissions, PERMISSION_KEYS } from "@/lib/permissions";
import { getAppUrl } from "@/lib/env";
import type { Role } from "@/lib/roles";

/**
 * Personal calendar feed (ICS) for Google Calendar, Apple / iPhone Calendar
 * and Outlook. The token in the URL is the only credential: it shows what its
 * owner can see in the app, nothing more, and can be rotated from the
 * calendar page. Covers 60 days back to 180 days ahead.
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: { token: string } }) {
  const token = params.token.replace(/\.ics$/i, "");
  const owner = await profileForCalendarToken(token);
  if (!owner) return new NextResponse("Not found", { status: 404 });

  const ctx = await contextForUser(owner.id);
  if (!ctx.isActive || !ctx.role) return new NextResponse("Not found", { status: 404 });
  const permissions = holdsAllPermissions(ctx.role) ? [...PERMISSION_KEYS] : [...ctx.permissions];

  const today = new Date().toISOString().slice(0, 10);
  const items = await getCalendarItems({ id: owner.id, role: owner.role as Role }, permissions, addDays(today, -60), addDays(today, 180), await createClientForUser(owner.id));

  return new NextResponse(toIcs(items, "LYNVO", getAppUrl()), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="lynvo.ics"',
      "Cache-Control": "private, max-age=900",
      "X-Robots-Tag": "noindex",
    },
  });
}
