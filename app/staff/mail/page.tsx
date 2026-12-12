import { Search } from "lucide-react";
import { requireTeamMember } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { mailboxesFor, type MailMessage } from "@/lib/mail";
import { isMailView, mailHref, parseMailQuery, type MailView } from "@/lib/mail-search";
import ThreadList, { type ThreadRow } from "@/components/mail/thread-list";

export const metadata = { title: "Mail" };

const PER_PAGE = 50;
const SCAN = 800;

const VIEW_LABEL: Record<MailView, string> = { inbox: "Inbox", starred: "Starred", unread: "Unread", sent: "Sent", archive: "Archive", spam: "Spam", trash: "Trash" };

function shortDate(iso: string) {
  const date = new Date(iso);
  const now = new Date();
  const ist = (value: Date) => value.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
  if (ist(date) === ist(now)) return date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  if (date.getFullYear() === now.getFullYear()) return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit", timeZone: "Asia/Kolkata" });
}

const firstName = (message: Pick<MailMessage, "from_name" | "from_address">) => {
  const name = (message.from_name ?? "").replace(/["']/g, "").trim();
  return name ? name.split(/\s+/)[0] : message.from_address.split("@")[0];
};

export default async function MailPage({ searchParams }: { searchParams: { box?: string; folder?: string; q?: string; page?: string } }) {
  const profile = await requireTeamMember();
  const mailboxes = await mailboxesFor(profile);

  if (mailboxes.length === 0) {
    return (
      <div>
        <p className="section-stamp">MAIL</p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-ink-900">Mail</h1>
        <p className="mt-4 max-w-xl rounded-card border border-dashed border-border p-6 text-sm text-text-primary/75">
          You don&apos;t have a LYNVO mailbox yet. Ask a partner to create one for you under LYNVO OS → Mailboxes.
        </p>
      </div>
    );
  }

  const rail = mailboxes.map((entry) => ({ id: entry.id, unread: entry.unread, display_name: entry.display_name, mine: entry.kind === "personal" && entry.owner_id === profile.id }));
  const fallbackBox = mailboxes.length > 1 ? "all" : mailboxes[0].id;
  const box = searchParams.box === "all" ? "all" : mailboxes.some((entry) => entry.id === searchParams.box) ? searchParams.box! : fallbackBox;
  const rawQuery = (searchParams.q ?? "").slice(0, 200);
  const search = parseMailQuery(rawQuery);
  const view: MailView = search.folder ?? (isMailView(searchParams.folder) ? searchParams.folder : "inbox");
  const ids = box === "all" ? mailboxes.map((entry) => entry.id) : [box];
  const names = new Map(rail.map((entry) => [entry.id, entry.mine ? "Me" : entry.display_name]));

  let query = createAdminClient()
    .from("mail_messages")
    .select("id, mailbox_id, thread_id, direction, folder, from_address, from_name, to_addresses, subject, snippet, received_at, read_at, starred, attachments")
    .in("mailbox_id", ids);
  if (view === "starred") query = query.eq("starred", true).in("folder", ["inbox", "sent", "archive"]);
  else if (view === "unread") query = query.eq("folder", "inbox").eq("direction", "in").is("read_at", null);
  else query = query.eq("folder", view);
  if (search.unread) query = query.eq("direction", "in").is("read_at", null);
  if (search.starred) query = query.eq("starred", true);
  for (const value of search.from) query = query.or(`from_address.ilike.%${value}%,from_name.ilike.%${value}%`);
  for (const value of search.to) query = query.ilike("to_addresses", `%${value}%`);
  for (const value of search.subject) query = query.ilike("subject", `%${value}%`);
  for (const value of search.words) query = query.or(`subject.ilike.%${value}%,from_address.ilike.%${value}%,from_name.ilike.%${value}%,text_body.ilike.%${value}%`);
  const { data } = await query.order("received_at", { ascending: false }).limit(SCAN);

  let messages = (data ?? []) as MailMessage[];
  if (search.attachment) messages = messages.filter((message) => message.attachments.length > 0);

  // One row per conversation, newest first (the order of each thread's latest message).
  const threads = new Map<string, MailMessage[]>();
  for (const message of messages) {
    const key = `${message.mailbox_id}:${message.thread_id ?? message.id}`;
    const list = threads.get(key) ?? [];
    list.push(message);
    threads.set(key, list);
  }
  const all = [...threads.entries()];
  const pageCount = Math.max(1, Math.ceil(all.length / PER_PAGE));
  const page = Math.min(Math.max(1, Number(searchParams.page) || 1), pageCount);
  const listParams = `${rawQuery ? `&q=${encodeURIComponent(rawQuery)}` : ""}`;
  const context = `box=${box}&folder=${view}${listParams}${page > 1 ? `&page=${page}` : ""}`;

  const rows: ThreadRow[] = all.slice((page - 1) * PER_PAGE, page * PER_PAGE).map(([key, list]) => {
    const latest = list[0];
    // Like Gmail: one person shows in full, several by first name ("Priya, me").
    const senders = [...list].reverse().map((message) => (message.direction === "out" ? null : message));
    const distinct = new Set(senders.map((message) => (message ? message.from_address.toLowerCase() : "me")));
    const people: string[] = [];
    for (const message of senders) {
      const name = !message
        ? view === "sent"
          ? `To: ${list[0].to_addresses[0] ?? ""}`
          : "me"
        : distinct.size === 1
          ? (message.from_name ?? "").replace(/["']/g, "").trim() || message.from_address
          : firstName(message);
      if (!people.includes(name)) people.push(name);
    }
    return {
      key,
      ids: list.map((message) => message.id),
      href: `/staff/mail/${latest.id}?${context}`,
      participants: people.slice(-3).join(", "),
      count: list.length,
      subject: latest.subject || "(no subject)",
      snippet: (latest.snippet ?? "").slice(0, 140),
      date: shortDate(latest.received_at),
      dateTitle: new Date(latest.received_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full", timeStyle: "short" }),
      unread: list.some((message) => message.direction === "in" && !message.read_at),
      starred: list.some((message) => message.starred),
      attachment: list.some((message) => message.attachments.length > 0),
      mailbox: box === "all" && mailboxes.length > 1 ? names.get(latest.mailbox_id) ?? null : null,
      outgoing: latest.direction === "out",
    };
  });

  const first = all.length ? (page - 1) * PER_PAGE + 1 : 0;
  const last = Math.min(page * PER_PAGE, all.length);
  const total = all.length ? `${first}–${last} of ${messages.length >= SCAN ? "many" : all.length}` : "";
  const unreadTotal = box === "all" ? rail.reduce((sum, entry) => sum + entry.unread, 0) : rail.find((entry) => entry.id === box)?.unread ?? 0;
  const boxName = box === "all" ? (mailboxes.length > 1 ? "All mailboxes" : "") : names.get(box) === "Me" ? "My mailbox" : names.get(box);
  const heading = rawQuery ? `Search results` : `${VIEW_LABEL[view]}${boxName && mailboxes.length > 1 ? ` · ${boxName}` : ""}`;

  const searchBox = (
    <form action="/staff/mail" role="search" className="relative">
      <input type="hidden" name="box" value={box} />
      <input type="hidden" name="folder" value={view} />
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-primary/50" />
      <input
        id="mail-search"
        name="q"
        type="search"
        defaultValue={rawQuery}
        placeholder="Search mail   (from:  subject:  is:unread  has:attachment)"
        aria-label="Search mail"
        className="w-full rounded-full border border-transparent bg-canvas-warm py-2.5 pl-10 pr-4 text-base focus:border-brand-700 focus:bg-surface focus:outline-none sm:text-sm"
      />
    </form>
  );

  return (
    <>
      <ThreadList
        threads={rows}
        view={view}
        heading={heading}
        unreadTotal={unreadTotal}
        page={page}
        pageCount={pageCount}
        total={total}
        pageHref={{
          prev: page > 1 ? mailHref(box, view, `${listParams}&page=${page - 1}`) : null,
          next: page < pageCount ? mailHref(box, view, `${listParams}&page=${page + 1}`) : null,
        }}
        searchBox={searchBox}
        emptyText={
          rawQuery
            ? "No messages match that search. Press ? to see the search operators."
            : view === "inbox"
              ? "You're all caught up. Nothing in the inbox."
              : view === "unread"
                ? "No unread mail."
                : view === "starred"
                  ? "Nothing starred. Star a conversation to keep it here."
                  : `Nothing in ${VIEW_LABEL[view]}.`
        }
      />
    </>
  );
}
