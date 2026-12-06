import Link from "next/link";

/**
 * Shown where case studies would go while none are published. Honest on
 * purpose: the work exists, but clients haven't approved showing it yet.
 */
export default function WorkPending({ contactHref = "/contact", tone = "light" }: { contactHref?: string; tone?: "light" | "dark" }) {
  const dark = tone === "dark";
  return (
    <div
      className={`rounded-card border border-dashed p-8 sm:p-10 ${
        dark ? "border-white/20 bg-white/5 text-text-inverse" : "border-border bg-surface text-text-primary"
      }`}
    >
      <p className={`font-mono text-xs uppercase tracking-[0.22em] ${dark ? "text-sage-500" : "text-brand-700"}`}>Case studies · coming soon</p>
      <h3 className={`mt-3 max-w-2xl font-display text-2xl font-semibold ${dark ? "text-text-inverse" : "text-ink-900"}`}>
        The work is real. Permission to show it is still on its way.
      </h3>
      <p className={`mt-3 max-w-2xl text-sm leading-6 ${dark ? "text-text-inverse/75" : "text-text-primary/75"}`}>
        Most of what we&apos;ve built is under NDA or waiting for the client&apos;s go-ahead to be published, and we won&apos;t put up
        mock-ups and call them case studies. We&apos;ll add each project here as clients sign off. Until then, ask us on a call and
        we&apos;ll walk you through relevant work privately.
      </p>
      <Link
        href={contactHref}
        className={`mt-6 inline-flex rounded-card px-5 py-3 text-sm font-medium ${
          dark ? "bg-sage-500 text-ink-900 hover:bg-text-inverse" : "bg-ink-900 text-text-inverse hover:bg-brand-700"
        }`}
      >
        Ask to see our work
      </Link>
    </div>
  );
}
