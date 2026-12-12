import Link from "next/link";
import { QUICK_ACTIONS, canSee, type Access } from "@/lib/nav";

/** One row of "start something" buttons; the first is the one used most. */
export default function QuickActions({ access, limit = 8 }: { access: Access; limit?: number }) {
  const actions = QUICK_ACTIONS.filter((action) => canSee(action, access)).slice(0, limit);
  if (!actions.length) return null;
  return (
    <nav aria-label="Quick actions" className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
      {actions.map((action, index) => {
        const Icon = action.icon;
        return (
          <Link
            key={action.href}
            href={action.href}
            className={`inline-flex shrink-0 items-center gap-2 rounded-card px-3.5 py-2.5 text-sm font-medium ${
              index === 0 ? "bg-brand-700 text-text-inverse hover:bg-ink-900" : "border border-border bg-surface text-ink-900 hover:bg-canvas-warm"
            }`}
          >
            <Icon aria-hidden className="h-4 w-4" />
            {action.label}
          </Link>
        );
      })}
      <span className="hidden shrink-0 items-center px-2 text-xs text-text-primary/50 sm:inline-flex">
        or press <kbd className="mx-1 rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px]">Ctrl K</kbd> to find anything
      </span>
    </nav>
  );
}
