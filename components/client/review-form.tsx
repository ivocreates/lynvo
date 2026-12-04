"use client";

import { useState, useTransition } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { Loader2, Sparkles, Star } from "lucide-react";
import { draftReviewText } from "@/app/client/actions";

type ReviewState = { ok: boolean; message: string };

const initialState: ReviewState = { ok: false, message: "" };
const FIELD = "mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";
const LABEL = "block text-xs uppercase tracking-[0.18em] text-text-primary/60";
const WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="rounded-card bg-brand-700 px-5 py-2.5 text-sm font-medium text-text-inverse hover:bg-ink-900 disabled:opacity-60">
      {pending ? "Submitting..." : "Submit review"}
    </button>
  );
}

export default function ReviewForm({ action, projects = [] }: { action: (state: ReviewState, formData: FormData) => Promise<ReviewState>; projects?: string[] }) {
  const [state, formAction] = useFormState(action, initialState);
  const [rating, setRating] = useState(5);
  const [hover, setHover] = useState(0);
  const [project, setProject] = useState(projects[0] ?? "");
  const [content, setContent] = useState("");
  const [helper, setHelper] = useState<{ ok: boolean; message: string } | null>(null);
  const [drafting, startDraft] = useTransition();
  const shown = hover || rating;

  if (state.ok) {
    return (
      <p role="status" className="mt-4 rounded-card border border-success/40 bg-success/10 p-5 text-sm text-success">
        {state.message}
      </p>
    );
  }

  return (
    <form action={formAction} className="mt-4 space-y-4 rounded-card border border-border bg-surface p-5">
      <fieldset>
        <legend className={LABEL}>Your rating</legend>
        <input type="hidden" name="rating" value={rating} />
        <div className="mt-2 flex items-center gap-1" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setRating(value)}
              onMouseEnter={() => setHover(value)}
              aria-label={`${value} star${value === 1 ? "" : "s"}`}
              aria-pressed={rating === value}
              className="rounded p-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700"
            >
              <Star aria-hidden className={`h-8 w-8 transition-colors ${value <= shown ? "fill-warning text-warning" : "text-border"}`} />
            </button>
          ))}
          <span className="ml-2 text-sm text-text-primary/70">{WORDS[shown]}</span>
        </div>
      </fieldset>

      <div>
        <label htmlFor="project_label" className={LABEL}>
          What we worked on (optional)
        </label>
        <input id="project_label" name="project_label" list="review-projects" value={project} onChange={(event) => setProject(event.target.value)} maxLength={120} className={FIELD} placeholder="e.g. Website and logo" />
        <datalist id="review-projects">
          {projects.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </div>

      <div>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <label htmlFor="content" className={LABEL}>
            Your review
          </label>
          <button
            type="button"
            disabled={drafting}
            onClick={() =>
              startDraft(async () => {
                const result = await draftReviewText({ points: content, rating, project });
                setHelper({ ok: result.ok, message: result.message });
                if (result.ok && result.text) setContent(result.text);
              })
            }
            className="inline-flex items-center gap-1.5 rounded-card border border-brand-700/40 px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-700/5 disabled:opacity-60"
          >
            {drafting ? <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" /> : <Sparkles aria-hidden className="h-3.5 w-3.5" />}
            {drafting ? "Writing…" : "Help me write it"}
          </button>
        </div>
        <textarea
          id="content"
          name="content"
          required
          minLength={10}
          maxLength={2000}
          rows={5}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="A few words is enough — e.g. “fast, understood what we needed, website brought new enquiries”. Then tap “Help me write it” if you like."
          className={FIELD}
        />
        {helper && <p className={`mt-1 text-xs ${helper.ok ? "text-success" : "text-error"}`}>{helper.message}</p>}
        <p className="mt-1 text-xs text-text-primary/60">The helper only uses what you write. Your review is published after a quick check.</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton />
        {state.message && (
          <p role="status" className={`text-sm ${state.ok ? "text-success" : "text-error"}`}>
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
