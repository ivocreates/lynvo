import "server-only";

import { createAdminClient, createClient, type Client } from "@/lib/db/server";
import { getPermissions, type Permission, type Profile } from "@/lib/auth";
import { ROLE_RANK } from "@/lib/roles";
import { nextMeetingAt, type Meeting } from "@/lib/team";
import { EVENT_AUDIENCE_VALUES, EVENT_KIND_LABELS } from "@/lib/company";

/**
 * One list of everything on a person's calendar: company events they may see
 * (filtered by the calendar_events policy), their own task deadlines, the
 * recurring team meetings, sales follow-ups and meetings (sales team), client
 * milestones (client managers) and their own pay dates.
 */

export type CalendarItem = {
  id: string;
  title: string;
  kind: string;
  start: string; // ISO instant
  end: string | null;
  allDay: boolean;
  location: string | null;
  url: string | null;
  description: string | null;
  /** Set for editable calendar_events rows. */
  eventId: string | null;
  audience: string | null;
  createdBy: string | null;
  source: "event" | "task" | "meeting" | "follow_up" | "sales" | "milestone" | "pay";
};

const IST_OFFSET = "+05:30";

/** A local IST date (YYYY-MM-DD) and optional time (HH:MM) as a UTC ISO instant. */
export function istToIso(date: string, time = "00:00") {
  return new Date(`${date}T${time}:00${IST_OFFSET}`).toISOString();
}

/** UTC ISO instant -> { date, time } in IST, for form defaults and grouping. */
export function isoToIst(iso: string) {
  const shifted = new Date(Date.parse(iso) + 330 * 60_000).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

export async function getCalendarItems(
  profile: Pick<Profile, "id" | "role">,
  permissions: Permission[] | string[],
  fromDate: string,
  toDate: string,
  db: Client = createClient()
): Promise<CalendarItem[]> {
  const from = istToIso(fromDate);
  const to = istToIso(toDate);
  const isManager = ROLE_RANK[profile.role] >= ROLE_RANK.junior_partner;
  const items: CalendarItem[] = [];

  const [{ data: events }, { data: tasks }, { data: meetings }, { data: pay }] = await Promise.all([
    db.from("calendar_events").select("*").gte("starts_at", from).lt("starts_at", to).order("starts_at"),
    db
      .from("staff_tasks")
      .select("id, title, kind, due_date, status")
      .eq("assignee_id", profile.id)
      .neq("status", "approved")
      .gte("due_date", fromDate)
      .lt("due_date", toDate),
    db.from("meetings").select("*").eq("is_active", true),
    db.from("payroll_entries").select("id, label, kind, amount, pay_date, status").eq("user_id", profile.id).gte("pay_date", fromDate).lt("pay_date", toDate),
  ]);

  for (const event of (events ?? []) as Record<string, any>[]) {
    items.push({
      id: `event-${event.id}`,
      title: event.title,
      kind: event.kind,
      start: event.starts_at,
      end: event.ends_at,
      allDay: Boolean(event.all_day),
      location: event.location,
      url: event.meeting_url,
      description: event.description,
      eventId: event.id,
      audience: event.audience,
      createdBy: event.created_by,
      source: "event",
    });
  }

  for (const task of (tasks ?? []) as Record<string, any>[]) {
    items.push({
      id: `task-${task.id}`,
      title: `Due: ${task.title}`,
      kind: "deadline",
      start: istToIso(task.due_date),
      end: null,
      allDay: true,
      location: null,
      url: "/staff/tasks",
      description: null,
      eventId: null,
      audience: "private",
      createdBy: null,
      source: "task",
    });
  }

  // Recurring team meetings: interns only see "all"-audience meetings (as on the overview page).
  for (const meeting of (meetings ?? []) as Meeting[]) {
    if (!isManager && meeting.audience !== "all") continue;
    let cursor = new Date(from);
    for (let guard = 0; guard < 40; guard += 1) {
      const next = nextMeetingAt(meeting, cursor);
      if (!next || next.toISOString() >= to) break;
      items.push({
        id: `meeting-${meeting.id}-${next.toISOString()}`,
        title: meeting.title,
        kind: "meeting",
        start: next.toISOString(),
        end: new Date(next.getTime() + meeting.duration_minutes * 60_000).toISOString(),
        allDay: false,
        location: meeting.location,
        url: null,
        description: meeting.agenda,
        eventId: null,
        audience: meeting.audience,
        createdBy: null,
        source: "meeting",
      });
      if (meeting.cadence === "once") break;
      cursor = new Date(next.getTime() + 60_000);
    }
  }

  for (const entry of (pay ?? []) as Record<string, any>[]) {
    items.push({
      id: `pay-${entry.id}`,
      title: `Pay${entry.status === "paid" ? " (paid)" : ""}: ${entry.label ?? entry.kind}`,
      kind: "important",
      start: istToIso(entry.pay_date),
      end: null,
      allDay: true,
      location: null,
      url: "/staff/pay",
      description: null,
      eventId: null,
      audience: "private",
      createdBy: null,
      source: "pay",
    });
  }

  if ((permissions as string[]).includes("crm")) {
    // Sales: my follow-ups (everyone's for managers) and booked meetings with leads.
    let followUps = db.from("crm_leads").select("id, company, next_follow_up, owner_id").gte("next_follow_up", fromDate).lt("next_follow_up", toDate).not("status", "in", "(won,lost)").is("archived_at", null);
    if (!isManager) followUps = followUps.or(`owner_id.eq.${profile.id},owner_id.is.null`);
    const { data: leads } = await followUps.limit(300);
    for (const lead of (leads ?? []) as Record<string, any>[]) {
      items.push({
        id: `follow-${lead.id}`,
        title: `Follow up: ${lead.company}`,
        kind: "reminder",
        start: istToIso(lead.next_follow_up),
        end: null,
        allDay: true,
        location: null,
        url: `/admin/crm/leads/${lead.id}`,
        description: null,
        eventId: null,
        audience: "sales",
        createdBy: null,
        source: "follow_up",
      });
    }
  }

  if ((permissions as string[]).includes("clients.manage")) {
    const { data: milestones } = await db.from("client_milestones").select("id, title, due_date, engagement_id, status").gte("due_date", fromDate).lt("due_date", toDate).limit(200);
    for (const milestone of (milestones ?? []) as Record<string, any>[]) {
      items.push({
        id: `milestone-${milestone.id}`,
        title: `Milestone: ${milestone.title}`,
        kind: "deadline",
        start: istToIso(milestone.due_date),
        end: null,
        allDay: true,
        location: null,
        url: null,
        description: null,
        eventId: null,
        audience: "managers",
        createdBy: null,
        source: "milestone",
      });
    }
  }

  return items.sort((a, b) => a.start.localeCompare(b.start));
}

/** Who a calendar feed token belongs to; the feed then shows what that person can see. */
export async function profileForCalendarToken(token: string) {
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) return null;
  const { data } = await createAdminClient().from("profiles").select("id, is_active, role").eq("calendar_token", token).maybeSingle();
  if (!data || !data.is_active || data.role === "client") return null;
  return data as { id: string; role: string };
}

// ---------------------------------------------------------------- ICS

const icsEscape = (value: string) => value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, (match) => `\\${match}`);
const icsStamp = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsDate = (iso: string) => isoToIst(iso).date.replace(/-/g, "");

/** Folds lines to 75 octets as RFC 5545 asks (approximated by characters). */
function fold(line: string) {
  const parts: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    parts.push(rest.slice(0, 74));
    rest = ` ${rest.slice(74)}`;
  }
  parts.push(rest);
  return parts.join("\r\n");
}

export function toIcs(items: CalendarItem[], name: string, baseUrl: string) {
  const now = icsStamp(new Date().toISOString());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LYNVO//Company calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(name)}`,
    "X-WR-TIMEZONE:Asia/Kolkata",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const item of items) {
    lines.push("BEGIN:VEVENT", `UID:${item.id}@lynvo.studio`, `DTSTAMP:${now}`);
    if (item.allDay) {
      const start = icsDate(item.start);
      const next = new Date(Date.parse(item.start) + 86_400_000).toISOString();
      lines.push(`DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${icsDate(next)}`);
    } else {
      lines.push(`DTSTART:${icsStamp(item.start)}`, `DTEND:${icsStamp(item.end ?? new Date(Date.parse(item.start) + 30 * 60_000).toISOString())}`);
    }
    lines.push(`SUMMARY:${icsEscape(item.title)}`);
    const description = [EVENT_KIND_LABELS[item.kind] ?? item.kind, item.description].filter(Boolean).join("\n\n");
    if (description) lines.push(`DESCRIPTION:${icsEscape(description)}`);
    if (item.location) lines.push(`LOCATION:${icsEscape(item.location)}`);
    if (item.url) lines.push(`URL:${item.url.startsWith("/") ? baseUrl + item.url : item.url}`);
    // Phone reminder: 30 minutes before timed events, 9 AM on the day for all-day ones.
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(item.title)}`, item.allDay ? "TRIGGER:PT9H" : "TRIGGER:-PT30M", "END:VALARM");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Audiences a person may post to: only ones they can see themselves. */
export async function allowedAudiences(profile: Profile) {
  const permissions = await getPermissions(profile);
  const rank = ROLE_RANK[profile.role];
  return EVENT_AUDIENCE_VALUES.filter((audience) => {
    if (audience === "staff") return rank >= ROLE_RANK.employee;
    if (audience === "sales") return rank >= ROLE_RANK.junior_partner || permissions.includes("crm");
    if (audience === "managers") return rank >= ROLE_RANK.junior_partner;
    return true;
  });
}

