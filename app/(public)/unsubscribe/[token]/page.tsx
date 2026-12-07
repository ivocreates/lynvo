import type { Metadata } from "next";
import { createAdminClient } from "@/lib/db/server";
import { TOPICS, type Subscriber } from "@/lib/subscribers";
import { resubscribe, updatePreferences } from "@/app/actions/subscribe";

export const metadata: Metadata = { title: "Email preferences", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function UnsubscribePage({ params }: { params: { token: string } }) {
  const valid = /^[a-f0-9]{64}$/.test(params.token);
  const { data } = valid
    ? await createAdminClient().from("subscribers").select("email, status, topics").eq("token", params.token).maybeSingle()
    : { data: null };
  const subscriber = data as Pick<Subscriber, "email" | "status" | "topics"> | null;

  return (
    <section className="container-page max-w-xl py-24">
      <p className="section-stamp">EMAIL PREFERENCES</p>
      {!subscriber ? (
        <>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink-900">Link not recognised</h1>
          <p className="mt-4 text-text-primary/75">This link has expired or was copied incompletely. Reply to any of our emails and we&apos;ll remove you by hand.</p>
        </>
      ) : subscriber.status === "unsubscribed" ? (
        <>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink-900">You&apos;re unsubscribed</h1>
          <p className="mt-4 text-text-primary/75">{subscriber.email} won&apos;t get LYNVO updates any more.</p>
          <form action={resubscribe} className="mt-6">
            <input type="hidden" name="token" value={params.token} />
            <button type="submit" className="rounded-card border border-border px-4 py-2 text-sm hover:bg-surface">
              Subscribe again
            </button>
          </form>
        </>
      ) : (
        <>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink-900">What should we send you?</h1>
          <p className="mt-4 text-text-primary/75">Updates go to {subscriber.email}. Untick what you don&apos;t want.</p>
          <form action={updatePreferences} className="mt-6 space-y-3">
            <input type="hidden" name="token" value={params.token} />
            {TOPICS.map((topic) => (
              <label key={topic.value} className="flex items-center gap-3 rounded-card border border-border bg-surface px-4 py-3">
                <input type="checkbox" name="topics" value={topic.value} defaultChecked={(subscriber.topics ?? []).includes(topic.value)} className="h-4 w-4 accent-brand-700" />
                {topic.label}
              </label>
            ))}
            <div className="flex flex-wrap gap-3 pt-2">
              <button type="submit" className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900">
                Save choices
              </button>
              <button type="submit" name="all" value="1" className="rounded-card border border-border px-4 py-2 text-sm hover:bg-surface">
                Unsubscribe from everything
              </button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
