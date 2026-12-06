import Link from "next/link";
import { Paperclip, PenSquare, Star } from "lucide-react";
import { requireTeamMember } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { FOLDERS, isFolder, mailboxesFor, type MailMessage } from "@/lib/mail";

export const metadata = { title: "Mail" };

function when(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  return date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })
    : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

export default async function MailPage({ searchParams }: { searchParams: { box?: string; folder?: string; q?: string; sent?: string } }) {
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

  const box = mailboxes.find((entry) => entry.id === searchParams.box) ?? mailboxes[0];
  const folder = isFolder(searchParams.folder) ? searchParams.folder : "inbox";
  let query = createAdminClient()
    .from("mail_messages")
    .select("id, direction, from_address, from_name, to_addresses, subject, snippet, received_at, read_at, starred, attachments")
    .eq("mailbox_id", box.id)
    .eq("folder", folder)
    .order("received_at", { ascending: false })
    .limit(150);
  const term = (searchParams.q ?? "").replace(/[%,()]/g, "").trim();
  if (term) query = query.or(`subject.ilike.%${term}%,from_address.ilike.%${term}%,from_name.ilike.%${term}%,snippet.ilike.%${term}%`);
  const { data } = await query;
  const messages = (data ?? []) as MailMessage[];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="section-stamp">MAIL</p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink-900">{box.display_name}</h1>
          <p className="mt-1 break-all text-sm text-text-primary/70">{box.address}</p>
        </div>
        <Link
          href={`/staff/mail/compose?box=${box.id}`}
          className="inline-flex items-center gap-2 rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900"
        >
          <PenSquare aria-hidden className="h-4 w-4" /> New message
        </Link>
      </div>

      {searchParams.sent && <p className="mt-4 rounded-card border border-success/40 bg-success/10 px-4 py-2 text-sm text-success">Sent.</p>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[16rem_1fr]">
        <nav aria-label="Mailboxes" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0">
          {mailboxes.map((entry) => (
            <Link
              key={entry.id}
              href={`/staff/mail?box=${entry.id}`}
              aria-current={entry.id === box.id ? "page" : undefined}
              className={`flex shrink-0 items-center justify-between gap-3 rounded-card border px-3 py-2 text-sm lg:shrink ${
                entry.id === box.id ? "border-ink-900 bg-ink-900 text-text-inverse" : "border-border bg-surface hover:border-ink-900"
              }`}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{entry.kind === "personal" && entry.owner_id === profile.id ? "My mailbox" : entry.display_name}</span>
                <span className={`block truncate text-xs ${entry.id === box.id ? "text-text-inverse/70" : "text-text-primary/60"}`}>{entry.address}</span>
              </span>
              {entry.unread > 0 && (
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${entry.id === box.id ? "bg-text-inverse text-ink-900" : "bg-brand-700 text-text-inverse"}`}>
                  {entry.unread}
                </span>
              )}
            </Link>
          ))}
        </nav>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {FOLDERS.map((entry) => (
              <Link
                key={entry.value}
                href={`/staff/mail?box=${box.id}&folder=${entry.value}`}
                className={`rounded-full border px-3 py-1 text-sm ${folder === entry.value ? "border-ink-900 bg-ink-900 text-text-inverse" : "border-border hover:border-ink-900"}`}
              >
                {entry.label}
              </Link>
            ))}
            <form className="ml-auto w-full sm:w-64" action="/staff/mail">
              <input type="hidden" name="box" value={box.id} />
              <input type="hidden" name="folder" value={folder} />
              <input
                name="q"
                defaultValue={searchParams.q ?? ""}
                placeholder="Search this folder"
                aria-label="Search mail"
                className="w-full rounded-card border border-border bg-surface px-3 py-1.5 text-base focus:border-brand-700 focus:outline-none sm:text-sm"
              />
            </form>
          </div>

          {messages.length === 0 ? (
            <p className="mt-4 rounded-card border border-dashed border-border p-10 text-center text-sm text-text-primary/60">
              {term ? "Nothing matches that search." : folder === "inbox" ? "No mail yet." : `Nothing in ${folder}.`}
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
              {messages.map((message) => {
                const unread = message.direction === "in" && !message.read_at;
                const who = message.direction === "out" ? `To: ${message.to_addresses.join(", ")}` : message.from_name || message.from_address;
                return (
                  <li key={message.id}>
                    <Link href={`/staff/mail/${message.id}`} className={`block px-4 py-3 hover:bg-canvas-warm ${unread ? "bg-brand-500/5" : ""}`}>
                      <div className="flex items-baseline justify-between gap-3">
                        <p className={`min-w-0 truncate text-sm ${unread ? "font-semibold text-ink-900" : "text-text-primary/80"}`}>
                          {unread && <span aria-label="Unread" className="mr-2 inline-block h-2 w-2 rounded-full bg-brand-700" />}
                          {who}
                        </p>
                        <span className="flex shrink-0 items-center gap-1.5 text-xs text-text-primary/60">
                          {message.starred && <Star aria-label="Starred" className="h-3.5 w-3.5 fill-warning text-warning" />}
                          {message.attachments.length > 0 && <Paperclip aria-label="Has attachments" className="h-3.5 w-3.5" />}
                          {when(message.received_at)}
                        </span>
                      </div>
                      <p className={`mt-0.5 truncate text-sm ${unread ? "font-medium text-ink-900" : "text-ink-900"}`}>{message.subject}</p>
                      {message.snippet && <p className="mt-0.5 truncate text-xs text-text-primary/60">{message.snippet}</p>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
