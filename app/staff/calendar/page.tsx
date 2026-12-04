import Link from "next/link";
import { ChevronLeft, ChevronRight, CalendarPlus, Smartphone } from "lucide-react";
import { getPermissions, hasRole, requireTeamMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { allowedAudiences, getCalendarItems, isoToIst, type CalendarItem } from "@/lib/calendar";
import { EVENT_AUDIENCES, EVENT_AUDIENCE_LABELS, EVENT_KINDS, EVENT_KIND_COLORS, EVENT_KIND_LABELS, addDays } from "@/lib/company";
import { getAppUrl } from "@/lib/env";
import Flash from "@/components/admin/flash";
import SubmitButton from "@/components/admin/submit-button";
import CopyButton from "@/components/admin/copy-button";
import ConfirmSubmit from "@/components/admin/confirm-submit";
import { deleteEvent, rotateCalendarToken, saveEvent } from "./actions";

export const metadata = { title: "Calendar" };

const FIELD = "mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";
const LABEL = "block text-[11px] uppercase tracking-[0.18em] text-text-primary/60";
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function monthBounds(month: string) {
  const [year, index] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, index - 1, 1));
  const gridStart = new Date(first);
  gridStart.setUTCDate(1 - ((first.getUTCDay() + 6) % 7));
  const next = new Date(Date.UTC(year, index, 1));
  const gridEnd = new Date(next);
  gridEnd.setUTCDate(next.getUTCDate() + ((7 - ((next.getUTCDay() + 6) % 7)) % 7));
  return { first: first.toISOString().slice(0, 10), next: next.toISOString().slice(0, 10), gridStart: gridStart.toISOString().slice(0, 10), gridEnd: gridEnd.toISOString().slice(0, 10) };
}

function shiftMonth(month: string, delta: number) {
  const [year, index] = month.split("-").map(Number);
  return new Date(Date.UTC(year, index - 1 + delta, 1)).toISOString().slice(0, 7);
}

const timeOf = (item: CalendarItem) => (item.allDay ? "All day" : isoToIst(item.start).time);

function ItemChip({ item, month }: { item: CalendarItem; month: string }) {
  const body = (
    <>
      <span className={`mr-1 inline-block h-2 w-2 shrink-0 rounded-full ${EVENT_KIND_COLORS[item.kind] ?? "bg-ink-900"}`} aria-hidden />
      {!item.allDay && <span className="mr-1 font-mono text-[10px] text-text-primary/60">{isoToIst(item.start).time}</span>}
      <span className="truncate">{item.title}</span>
    </>
  );
  const className = "flex items-center rounded px-1 py-0.5 text-[11px] leading-tight text-ink-900 hover:bg-canvas-warm";
  if (item.eventId) return <Link href={`?month=${month}&edit=${item.eventId}#event-form`} scroll={false} className={className}>{body}</Link>;
  if (item.url?.startsWith("/")) return <Link href={item.url} className={className}>{body}</Link>;
  return <span className={className}>{body}</span>;
}

export default async function CalendarPage({ searchParams }: { searchParams: { month?: string; edit?: string; date?: string; saved?: string; error?: string; subscribe?: string } }) {
  const profile = await requireTeamMember();
  const permissions = await getPermissions(profile);
  const isAdmin = hasRole(profile, "admin");
  const todayIst = isoToIst(new Date().toISOString()).date;
  const month = /^\d{4}-\d{2}$/.test(searchParams.month ?? "") ? (searchParams.month as string) : todayIst.slice(0, 7);
  const bounds = monthBounds(month);

  const db = createClient();
  const [items, audiences, { data: peopleRows }, { data: me }, editing] = await Promise.all([
    getCalendarItems(profile, permissions, bounds.gridStart, bounds.gridEnd),
    allowedAudiences(profile),
    db.from("profiles").select("id, display_name, email").eq("is_active", true).neq("role", "client").order("display_name"),
    db.from("profiles").select("calendar_token").eq("id", profile.id).maybeSingle(),
    searchParams.edit ? db.from("calendar_events").select("*").eq("id", searchParams.edit).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const people = (peopleRows ?? []) as { id: string; display_name: string | null; email: string }[];
  const event = editing.data as Record<string, any> | null;
  const canEdit = event && (event.created_by === profile.id || isAdmin);
  const token = (me as { calendar_token?: string | null } | null)?.calendar_token ?? null;
  const feed = token ? `${getAppUrl()}/api/calendar/${token}.ics` : null;
  const webcal = feed?.replace(/^https?:/, "webcal:");

  const byDay = new Map<string, CalendarItem[]>();
  for (const item of items) {
    // Multi-day all-day events appear on each day they cover.
    const startDay = isoToIst(item.start).date;
    const endDay = item.end ? isoToIst(new Date(Date.parse(item.end) - 1).toISOString()).date : startDay;
    for (let day = startDay, guard = 0; day <= endDay && guard < 62; day = addDays(day, 1), guard += 1) {
      byDay.set(day, [...(byDay.get(day) ?? []), item]);
    }
  }
  const days: string[] = [];
  for (let day = bounds.gridStart; day < bounds.gridEnd; day = addDays(day, 1)) days.push(day);
  const agendaDays = days.filter((day) => day >= (month === todayIst.slice(0, 7) ? todayIst : bounds.first) && day < bounds.next && byDay.has(day));
  const monthName = new Date(`${bounds.first}T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

  const start = event ? isoToIst(event.starts_at) : null;
  const end = event?.ends_at ? isoToIst(event.ends_at) : null;
  const defaultDate = start?.date ?? (searchParams.date && /^\d{4}-\d{2}-\d{2}$/.test(searchParams.date) ? searchParams.date : todayIst);

  return (
    <div>
      <p className="section-stamp">COMPANY CALENDAR</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold text-ink-900 sm:text-3xl">{monthName}</h1>
        <div className="flex items-center gap-2">
          <Link href={`?month=${shiftMonth(month, -1)}`} aria-label="Previous month" className="inline-flex h-10 w-10 items-center justify-center rounded-card border border-border bg-surface hover:bg-canvas-warm">
            <ChevronLeft aria-hidden className="h-4 w-4" />
          </Link>
          <Link href="?" className="rounded-card border border-border bg-surface px-3 py-2 text-sm hover:bg-canvas-warm">
            Today
          </Link>
          <Link href={`?month=${shiftMonth(month, 1)}`} aria-label="Next month" className="inline-flex h-10 w-10 items-center justify-center rounded-card border border-border bg-surface hover:bg-canvas-warm">
            <ChevronRight aria-hidden className="h-4 w-4" />
          </Link>
          <a href="#event-form" className="inline-flex items-center gap-1 rounded-card bg-brand-700 px-3 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900">
            <CalendarPlus aria-hidden className="h-4 w-4" /> Add
          </a>
        </div>
      </div>

      <Flash
        success={searchParams.saved ? "Saved to the calendar." : null}
        error={searchParams.error === "denied" ? "Only the person who added it, or an admin, can change that." : searchParams.error ? "Check the title, date and time." : null}
      />

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-primary/70">
        {EVENT_KINDS.map((kind) => (
          <span key={kind.value} className="inline-flex items-center gap-1">
            <span className={`h-2 w-2 rounded-full ${kind.color}`} aria-hidden /> {kind.label}
          </span>
        ))}
      </div>

      {/* Month grid: tablets and up. */}
      <div className="mt-4 hidden overflow-hidden rounded-card border border-border bg-surface md:block">
        <div className="grid grid-cols-7 border-b border-border bg-canvas-warm text-center text-xs font-medium text-text-primary/70">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-2">
              {day}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day) => {
            const list = byDay.get(day) ?? [];
            const inMonth = day >= bounds.first && day < bounds.next;
            return (
              <div key={day} className={`min-h-[7.5rem] border-b border-r border-border p-1 ${inMonth ? "" : "bg-canvas-warm/60"}`}>
                <Link
                  href={`?month=${month}&date=${day}#event-form`}
                  scroll={false}
                  className={`mb-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${day === todayIst ? "bg-brand-700 font-semibold text-text-inverse" : inMonth ? "text-ink-900 hover:bg-canvas-warm" : "text-text-primary/40"}`}
                  aria-label={`Add on ${day}`}
                >
                  {Number(day.slice(8))}
                </Link>
                <div className="space-y-0.5">
                  {list.slice(0, 4).map((item) => (
                    <ItemChip key={item.id} item={item} month={month} />
                  ))}
                  {list.length > 4 && <p className="px-1 text-[11px] text-text-primary/60">+{list.length - 4} more</p>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Agenda: phones. */}
      <div className="mt-4 space-y-4 md:hidden">
        {agendaDays.length === 0 ? (
          <p className="rounded-card border border-dashed border-border p-8 text-center text-sm text-text-primary/70">Nothing coming up this month.</p>
        ) : (
          agendaDays.map((day) => (
            <section key={day}>
              <p className={`sticky top-14 z-10 bg-canvas-warm py-1 text-xs font-semibold uppercase tracking-[0.16em] ${day === todayIst ? "text-brand-700" : "text-text-primary/70"}`}>
                {day === todayIst ? "Today · " : ""}
                {new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" })}
              </p>
              <ul className="mt-1 space-y-2">
                {(byDay.get(day) ?? []).map((item) => (
                  <li key={item.id} className="flex gap-3 rounded-card border border-border bg-surface p-3">
                    <span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${EVENT_KIND_COLORS[item.kind] ?? "bg-ink-900"}`} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink-900">{item.title}</p>
                      <p className="text-xs text-text-primary/60">
                        {timeOf(item)} · {EVENT_KIND_LABELS[item.kind] ?? item.kind}
                        {item.location ? ` · ${item.location}` : ""}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-3 text-xs">
                        {item.url && /^https?:/.test(item.url) && (
                          <a href={item.url} target="_blank" rel="noreferrer" className="text-brand-700 underline">
                            Join link
                          </a>
                        )}
                        {item.url?.startsWith("/") && (
                          <Link href={item.url} className="text-brand-700 underline">
                            Open
                          </Link>
                        )}
                        {item.eventId && (item.createdBy === profile.id || isAdmin) && (
                          <Link href={`?month=${month}&edit=${item.eventId}#event-form`} className="text-brand-700 underline">
                            Edit
                          </Link>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section id="event-form" className="scroll-mt-20 rounded-card border border-border bg-surface p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-ink-900">{event ? (canEdit ? "Edit event" : event.title) : "Add to the calendar"}</h2>
            {event && (
              <Link href={`?month=${month}`} className="text-sm text-brand-700 underline">
                New instead
              </Link>
            )}
          </div>
          {event && !canEdit ? (
            <div className="mt-3 space-y-1 text-sm text-text-primary/80">
              <p>
                {start?.date} {event.all_day ? "(all day)" : start?.time} · {EVENT_KIND_LABELS[event.kind]}
              </p>
              {event.location && <p>{event.location}</p>}
              {event.description && <p className="whitespace-pre-wrap">{event.description}</p>}
              <p className="text-xs text-text-primary/50">Visible to: {EVENT_AUDIENCE_LABELS[event.audience]}</p>
            </div>
          ) : (
            <form action={saveEvent} className="mt-4 grid gap-3 sm:grid-cols-2">
              {event && <input type="hidden" name="id" value={event.id} />}
              <input type="hidden" name="back" value={`/staff/calendar?month=${month}`} />
              <div className="sm:col-span-2">
                <label htmlFor="ev-title" className={LABEL}>
                  Title
                </label>
                <input id="ev-title" name="title" required minLength={2} maxLength={200} defaultValue={event?.title ?? ""} className={FIELD} placeholder="e.g. Client call — Sharma Bakery" />
              </div>
              <div>
                <label htmlFor="ev-kind" className={LABEL}>
                  Type
                </label>
                <select id="ev-kind" name="kind" defaultValue={event?.kind ?? "event"} className={FIELD}>
                  {EVENT_KINDS.map((kind) => (
                    <option key={kind.value} value={kind.value}>
                      {kind.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ev-aud" className={LABEL}>
                  Who can see it
                </label>
                <select id="ev-aud" name="audience" defaultValue={event?.audience ?? "everyone"} className={FIELD}>
                  {EVENT_AUDIENCES.filter((audience) => audiences.includes(audience.value)).map((audience) => (
                    <option key={audience.value} value={audience.value}>
                      {audience.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ev-date" className={LABEL}>
                  Date
                </label>
                <input id="ev-date" name="date" type="date" required defaultValue={defaultDate} className={FIELD} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="ev-start" className={LABEL}>
                    From
                  </label>
                  <input id="ev-start" name="start_time" type="time" defaultValue={event && !event.all_day ? start?.time : "11:00"} className={FIELD} />
                </div>
                <div>
                  <label htmlFor="ev-end" className={LABEL}>
                    To
                  </label>
                  <input id="ev-end" name="end_time" type="time" defaultValue={end && !event?.all_day ? end.time : ""} className={FIELD} />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-text-primary/80">
                <input type="checkbox" name="all_day" value="1" defaultChecked={Boolean(event?.all_day)} /> All day (deadline, holiday…)
              </label>
              <div>
                <label htmlFor="ev-enddate" className={LABEL}>
                  Ends on (multi-day)
                </label>
                <input id="ev-enddate" name="end_date" type="date" defaultValue={end?.date ?? ""} className={FIELD} />
              </div>
              <div>
                <label htmlFor="ev-loc" className={LABEL}>
                  Place
                </label>
                <input id="ev-loc" name="location" defaultValue={event?.location ?? ""} className={FIELD} placeholder="Office, client site, phone…" />
              </div>
              <div>
                <label htmlFor="ev-url" className={LABEL}>
                  Meeting link
                </label>
                <input id="ev-url" name="meeting_url" type="url" defaultValue={event?.meeting_url ?? ""} className={FIELD} placeholder="https://meet.google.com/…" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="ev-desc" className={LABEL}>
                  Notes / agenda
                </label>
                <textarea id="ev-desc" name="description" rows={3} defaultValue={event?.description ?? ""} className={FIELD} />
              </div>
              <fieldset className="sm:col-span-2">
                <legend className={LABEL}>People (for meetings or &ldquo;only the people I pick&rdquo;)</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {people.map((person) => (
                    <label key={person.id} className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm has-[:checked]:border-brand-700 has-[:checked]:bg-brand-700/10">
                      <input type="checkbox" name="attendee_ids" value={person.id} defaultChecked={(event?.attendee_ids ?? []).includes(person.id)} className="h-3.5 w-3.5" />
                      {(person.display_name ?? person.email).split(" ")[0]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="flex items-center gap-2 text-sm text-text-primary/80 sm:col-span-2">
                <input type="checkbox" name="notify" value="1" defaultChecked={!event} /> Email the people I picked
              </label>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <SubmitButton>{event ? "Save changes" : "Add event"}</SubmitButton>
              </div>
            </form>
          )}
          {event && canEdit && (
            <form action={deleteEvent} className="mt-3">
              <input type="hidden" name="id" value={event.id} />
              <ConfirmSubmit message="Delete this event for everyone?" label="Delete event" />
            </form>
          )}
        </section>

        <aside className="space-y-4">
          <section className="rounded-card border border-border bg-surface p-4 sm:p-5 text-sm">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ink-900">
              <Smartphone aria-hidden className="h-5 w-5" /> On your phone
            </h2>
            <p className="mt-2 text-text-primary/75">
              Add this calendar to Google Calendar or your iPhone to get reminders: 30 minutes before meetings and at 9 AM on deadline days. It
              shows only what you can see here.
            </p>
            {feed ? (
              <div className="mt-3 space-y-2">
                <a
                  href={`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal ?? feed)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="block rounded-card bg-brand-700 px-4 py-2.5 text-center font-medium text-text-inverse hover:bg-ink-900"
                >
                  Add to Google Calendar
                </a>
                <a href={webcal} className="block rounded-card border border-border px-4 py-2.5 text-center font-medium text-ink-900 hover:bg-canvas-warm">
                  Add to iPhone / Mac / Outlook
                </a>
                <div className="flex items-center gap-2 rounded-card bg-canvas-warm p-2">
                  <code className="min-w-0 flex-1 truncate text-xs">{feed}</code>
                  <CopyButton value={feed} label="Copy" />
                </div>
                <p className="text-xs text-text-primary/60">
                  Keep this link private: anyone with it can read your calendar. Google refreshes subscribed calendars every few hours; events
                  added here still show in the app straight away.
                </p>
                <form action={rotateCalendarToken}>
                  <button type="submit" className="text-xs text-error underline">
                    Reset link (stops the old one working)
                  </button>
                </form>
              </div>
            ) : (
              <form action={rotateCalendarToken} className="mt-3">
                <SubmitButton pendingLabel="Creating…">Create my calendar link</SubmitButton>
              </form>
            )}
          </section>
          <section className="rounded-card border border-border bg-surface p-4 text-xs text-text-primary/70">
            <p className="font-medium text-ink-900">Who sees what</p>
            <p className="mt-1">
              Sales meetings are visible to the sales team and partners only; interns see company-wide events, their own deadlines and anything they&apos;re
              invited to. Admins can edit or remove any shared event.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
