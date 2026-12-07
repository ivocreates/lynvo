"use client";

import { useFormState, useFormStatus } from "react-dom";
import { subscribe, type SubscribeState } from "@/app/actions/subscribe";

function Button() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-brand-500 disabled:opacity-60">
      {pending ? "…" : "Subscribe →"}
    </button>
  );
}

/** Footer sign-up for new blog posts, product releases and updates. */
export default function SubscribeForm() {
  const [state, action] = useFormState<SubscribeState, FormData>(subscribe, { ok: false, message: "" });
  if (state.ok) return <p className="mt-4 rounded-card border border-white/10 bg-white/5 px-4 py-3 text-sm text-text-inverse/85">{state.message}</p>;
  return (
    <form action={action} className="mt-4">
      <div className="flex items-center gap-3 rounded-card border border-white/10 bg-white/5 p-2">
        <input
          type="email"
          name="email"
          required
          aria-label="Email for updates"
          placeholder="your@email.com"
          className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm text-text-inverse placeholder:text-text-inverse/35 focus:outline-none"
        />
        <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
        <Button />
      </div>
      {state.message && <p role="alert" className="mt-2 text-xs text-error">{state.message}</p>}
    </form>
  );
}
