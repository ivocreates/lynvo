import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import PageHeader from "@/components/admin/page-header";
import Flash from "@/components/admin/flash";
import SubmitButton from "@/components/admin/submit-button";
import ConfirmSubmit from "@/components/admin/confirm-submit";
import { ALL_TOPICS, TOPICS, isTopic, pendingAnnouncements, type Subscriber, type Topic } from "@/lib/subscribers";
import { addSubscriber, importClients, sendSubscriberUpdate, setSubscriberStatus, skipAnnouncement } from "./actions";

export const metadata = { title: "Updates & subscribers" };

const FIELD = "mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm focus:border-brand-700 focus:outline-none";
const LABEL = "block text-xs uppercase tracking-[0.18em] text-text-primary/60";

type Tab = "send" | "people" | "history";
type Draft = { topic: Topic; subject: string; body: string; link: string | null; linkLabel: string | null; sourceRef: string | null };

function tabClass(active: boolean) {
  return `inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm transition-colors ${
    active ? "border-ink-900 bg-ink-900 text-text-inverse" : "border-border bg-surface hover:border-ink-900/40"
  }`;
}

const topicLabel = (topic: string) => TOPICS.find((entry) => entry.value === topic)?.label ?? topic;

export default async function SubscribersPage({
  searchParams,
}: {
  searchParams: { tab?: string; announce?: string; draft?: string; error?: string; sent?: string; tested?: string; saved?: string; skipped?: string; imported?: string; q?: string };
}) {
  const profile = await requirePermission("website");
  const tab: Tab = searchParams.tab === "people" || searchParams.tab === "history" ? searchParams.tab : "send";

  const db = createAdminClient();
  const [{ data: subscriberRows }, { data: sendRows }, announcements] = await Promise.all([
    db.from("subscribers").select("*").order("created_at", { ascending: false }).limit(2000),
    db.from("subscriber_sends").select("id, topic, subject, link_url, recipients, delivered, source_ref, created_at").order("created_at", { ascending: false }).limit(100),
    pendingAnnouncements(),
  ]);
  const subscribers = (subscriberRows ?? []) as Subscriber[];
  const active = subscribers.filter((row) => row.status === "active");
  const perTopic = Object.fromEntries(ALL_TOPICS.map((topic) => [topic, active.filter((row) => (row.topics ?? ALL_TOPICS).includes(topic)).length])) as Record<Topic, number>;
  const clientsSubscribed = active.filter((row) => row.client_id).length;

  // Prefill the composer from an announcement or a draft that came back with an error.
  let draft: Draft = { topic: "updates", subject: "", body: "", link: null, linkLabel: null, sourceRef: null };
  const announcement = announcements.find((entry) => entry.key === searchParams.announce);
  if (announcement) {
    draft = { topic: announcement.topic, subject: announcement.subject, body: announcement.body, link: announcement.link, linkLabel: announcement.linkLabel, sourceRef: announcement.key };
  } else if (searchParams.draft) {
    try {
      const parsed = JSON.parse(searchParams.draft) as Partial<Draft>;
      draft = { ...draft, ...parsed, topic: isTopic(parsed.topic) ? parsed.topic : "updates" };
    } catch {
      // Ignore a malformed draft.
    }
  }

  const term = (searchParams.q ?? "").trim().toLowerCase();
  const listed = term ? subscribers.filter((row) => row.email.includes(term) || row.name?.toLowerCase().includes(term)) : subscribers;
  const success = searchParams.sent
    ? `Sent to ${searchParams.sent} subscriber${searchParams.sent === "1" ? "" : "s"}.`
    : searchParams.tested
      ? `Test sent to ${searchParams.tested}. Check it, then send to subscribers.`
      : searchParams.imported
        ? `${searchParams.imported} client contact${searchParams.imported === "1" ? "" : "s"} added. People who unsubscribed before were left out.`
        : searchParams.skipped
          ? "Marked as not announced."
          : searchParams.saved
            ? "Saved."
            : null;

  return (
    <div>
      <PageHeader
        stamp="WEBSITES"
        title="Updates & subscribers"
        description="Email clients and website subscribers about new blog posts, product releases and company news."
      />
      <Flash success={success} error={searchParams.error && searchParams.error !== "missing" ? searchParams.error : searchParams.error ? "That item no longer exists." : null} />

      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <div className="archive-card p-5">
          <p className="section-stamp">SUBSCRIBED</p>
          <p className="mt-2 font-display text-2xl font-semibold text-ink-900">{active.length}</p>
          <p className="text-xs text-text-primary/60">{clientsSubscribed} are clients</p>
        </div>
        {TOPICS.map((topic) => (
          <div key={topic.value} className="archive-card p-5">
            <p className="section-stamp">{topic.label.toUpperCase()}</p>
            <p className="mt-2 font-display text-2xl font-semibold text-ink-900">{perTopic[topic.value]}</p>
          </div>
        ))}
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        <Link href="/admin/subscribers" className={tabClass(tab === "send")}>
          Send an update {announcements.length > 0 && <span className="rounded-full bg-clay-500 px-1.5 text-[11px] text-white">{announcements.length}</span>}
        </Link>
        <Link href="/admin/subscribers?tab=people" className={tabClass(tab === "people")}>
          Subscribers <span className="opacity-70">{subscribers.length}</span>
        </Link>
        <Link href="/admin/subscribers?tab=history" className={tabClass(tab === "history")}>
          Sent <span className="opacity-70">{((sendRows ?? []) as { delivered: number }[]).filter((row) => row.delivered > 0).length}</span>
        </Link>
      </div>

      {tab === "send" && (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
          <section>
            <h2 className="font-display text-lg font-semibold text-ink-900">Ready to announce</h2>
            <p className="mt-1 text-sm text-text-primary/65">Published blog posts and products that haven&apos;t gone out by email yet.</p>
            {announcements.length === 0 ? (
              <p className="mt-4 rounded-card border border-dashed border-border p-6 text-center text-sm text-text-primary/65">
                Nothing new. Publish a <Link href="/admin/blog" className="text-brand-700 underline">blog post</Link> or a{" "}
                <Link href="/admin/products" className="text-brand-700 underline">product</Link>, or write a company update.
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {announcements.map((entry) => (
                  <li key={entry.key} className={`rounded-card border bg-surface p-4 ${entry.key === searchParams.announce ? "border-brand-700" : "border-border"}`}>
                    <p className="section-stamp">
                      {topicLabel(entry.topic)}
                      {entry.date && ` · ${entry.date}`}
                    </p>
                    <p className="mt-1 font-medium text-ink-900">{entry.subject}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <Link href={`/admin/subscribers?announce=${encodeURIComponent(entry.key)}`} className="rounded-card bg-brand-700 px-3 py-1.5 text-sm font-medium text-text-inverse hover:bg-ink-900">
                        Write the email
                      </Link>
                      <form action={skipAnnouncement}>
                        <input type="hidden" name="key" value={entry.key} />
                        <button type="submit" className="text-sm text-text-primary/60 underline">
                          Don&apos;t announce
                        </button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-card border border-border bg-surface p-5">
            <h2 className="font-display text-lg font-semibold text-ink-900">{announcement ? "Announce it" : "Write an update"}</h2>
            <p className="mt-1 text-sm text-text-primary/65">Sent in the LYNVO email design with each person&apos;s own unsubscribe link. Send a test to yourself first.</p>
            <form action={sendSubscriberUpdate} className="mt-4 space-y-4" key={searchParams.announce ?? "custom"}>
              <input type="hidden" name="source_ref" value={draft.sourceRef ?? ""} />
              <div>
                <label htmlFor="topic" className={LABEL}>
                  Goes to
                </label>
                <select id="topic" name="topic" defaultValue={draft.topic} className={FIELD}>
                  {TOPICS.map((topic) => (
                    <option key={topic.value} value={topic.value}>
                      Subscribers of {topic.label.toLowerCase()} ({perTopic[topic.value]})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="subject" className={LABEL}>
                  Subject
                </label>
                <input id="subject" name="subject" required defaultValue={draft.subject} className={FIELD} />
              </div>
              <div>
                <label htmlFor="body" className={LABEL}>
                  Message
                </label>
                <textarea
                  id="body"
                  name="body"
                  required
                  rows={8}
                  defaultValue={draft.body}
                  placeholder={"What's new, in a few short paragraphs.\n\nLeave a blank line between paragraphs. “Hi {first name},” is added for you."}
                  className={FIELD}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-[1.6fr_1fr]">
                <div>
                  <label htmlFor="link" className={LABEL}>
                    Button link (optional)
                  </label>
                  <input id="link" name="link" type="url" defaultValue={draft.link ?? ""} placeholder="https://lynvo.studio/blog/…" className={FIELD} />
                </div>
                <div>
                  <label htmlFor="link_label" className={LABEL}>
                    Button text
                  </label>
                  <input id="link_label" name="link_label" defaultValue={draft.linkLabel ?? ""} placeholder="Read more" className={FIELD} />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
                <button type="submit" name="test" value="1" className="rounded-card border border-border px-4 py-2 text-sm hover:bg-canvas-warm">
                  Send a test to {profile.email}
                </button>
                <ConfirmSubmit
                  label="Send to subscribers"
                  message="Send this email to every subscriber of the chosen topic now? This can't be undone."
                  className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900"
                />
              </div>
            </form>
          </section>
        </div>
      )}

      {tab === "people" && (
        <div className="space-y-6">
          <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
            <form action={addSubscriber} className="rounded-card border border-border bg-surface p-5">
              <h2 className="font-display text-lg font-semibold text-ink-900">Add someone</h2>
              <p className="mt-1 text-xs text-text-primary/60">Only people who agreed to hear from LYNVO. Anyone who unsubscribed isn&apos;t added back.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="add-email" className={LABEL}>
                    Email
                  </label>
                  <input id="add-email" name="email" type="email" required className={FIELD} />
                </div>
                <div>
                  <label htmlFor="add-name" className={LABEL}>
                    Name
                  </label>
                  <input id="add-name" name="name" className={FIELD} />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-4 text-sm">
                {TOPICS.map((topic) => (
                  <label key={topic.value} className="inline-flex items-center gap-2">
                    <input type="checkbox" name="topics" value={topic.value} defaultChecked className="h-4 w-4 accent-brand-700" />
                    {topic.label}
                  </label>
                ))}
              </div>
              <div className="mt-4">
                <SubmitButton>Add subscriber</SubmitButton>
              </div>
            </form>
            <form action={importClients} className="rounded-card border border-border bg-canvas-warm p-5">
              <h2 className="font-display text-lg font-semibold text-ink-900">Clients</h2>
              <p className="mt-1 text-sm text-text-primary/70">
                Subscribe every client contact and client-portal login to all topics. Clients can choose topics or unsubscribe from any email.
              </p>
              <div className="mt-4">
                <SubmitButton variant="ghost" pendingLabel="Adding…">
                  Add all client contacts
                </SubmitButton>
              </div>
            </form>
          </div>

          <form className="flex gap-2" action="/admin/subscribers">
            <input type="hidden" name="tab" value="people" />
            <input name="q" defaultValue={searchParams.q ?? ""} placeholder="Search email or name…" aria-label="Search subscribers" className="w-full max-w-xs rounded-card border border-border bg-surface px-3 py-2 text-sm" />
            <button type="submit" className="rounded-card border border-border px-3 py-2 text-sm hover:bg-surface">
              Search
            </button>
          </form>

          {listed.length === 0 ? (
            <p className="rounded-card border border-dashed border-border p-10 text-center text-sm text-text-primary/70">No subscribers yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-card border border-border bg-surface">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-canvas-warm">
                  <tr>
                    <th className="px-4 py-3 font-medium text-ink-900">Subscriber</th>
                    <th className="px-4 py-3 font-medium text-ink-900">Topics</th>
                    <th className="px-4 py-3 font-medium text-ink-900">From</th>
                    <th className="px-4 py-3 text-right font-medium text-ink-900">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {listed.map((row) => (
                    <tr key={row.id} className="border-b border-border last:border-0">
                      <td className="px-4 py-3">
                        <p className="font-medium text-ink-900">{row.email}</p>
                        <p className="text-xs text-text-primary/60">
                          {row.name ?? "—"}
                          {row.status === "unsubscribed" && <span className="ml-2 rounded-full bg-border/60 px-2 py-0.5 text-text-primary/70">Unsubscribed</span>}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-text-primary/75">{(row.topics ?? []).map(topicLabel).join(", ") || "—"}</td>
                      <td className="px-4 py-3 capitalize text-text-primary/75">
                        {row.source}
                        <span className="block text-xs normal-case text-text-primary/50">{row.created_at.slice(0, 10)}</span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-3">
                          <form action={setSubscriberStatus}>
                            <input type="hidden" name="id" value={row.id} />
                            <input type="hidden" name="action" value={row.status === "active" ? "unsubscribe" : "activate"} />
                            <button type="submit" className="text-sm text-brand-700 underline">
                              {row.status === "active" ? "Unsubscribe" : "Reactivate"}
                            </button>
                          </form>
                          <form action={setSubscriberStatus}>
                            <input type="hidden" name="id" value={row.id} />
                            <input type="hidden" name="action" value="delete" />
                            <ConfirmSubmit message={`Remove ${row.email} completely?`} label="Remove" />
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "history" &&
        ((sendRows ?? []).length === 0 ? (
          <p className="rounded-card border border-dashed border-border p-10 text-center text-sm text-text-primary/70">Nothing sent yet.</p>
        ) : (
          <ul className="space-y-2">
            {((sendRows ?? []) as { id: string; topic: string; subject: string; link_url: string | null; recipients: number; delivered: number; created_at: string }[]).map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-ink-900">{row.subject}</p>
                  <p className="text-xs text-text-primary/60">
                    {topicLabel(row.topic)} · {new Date(row.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </p>
                </div>
                <p className="text-text-primary/75">{row.delivered > 0 ? `Sent to ${row.delivered} of ${row.recipients}` : "Not announced"}</p>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
