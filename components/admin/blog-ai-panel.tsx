"use client";

import { useState, useTransition } from "react";
import { Check, Copy, Loader2, Sparkles, Undo2, X } from "lucide-react";
import { blogAiEdit, blogAiSeo } from "@/app/admin/(dashboard)/[resource]/blog-ai-actions";
import Markdown from "@/components/ui/markdown";

/**
 * AI writing help inside the blog editor. Write in your own words, then:
 * fix grammar, improve the wording, improve & extend, or make the post easy
 * for Google and AI assistants to quote. Works on the selected text, or the
 * whole post when nothing is selected. Nothing changes until you press
 * "Use this", and one Undo puts your text back.
 */

const MODES = [
  { value: "grammar", label: "Fix grammar", hint: "Spelling, grammar and punctuation only. Your words stay." },
  { value: "improve", label: "Improve wording", hint: "Clearer, smoother sentences. Same points, same length." },
  { value: "extend", label: "Improve & extend", hint: "Fuller article: intro, headings, practical steps, conclusion." },
  { value: "answer", label: "Make it answer-ready", hint: "Summary up top, question headings and an FAQ, so Google and AI assistants can quote it." },
] as const;

type Range = { start: number; end: number };
type Suggestion = { text: string; changes: string[]; range: Range | null; mode: string };
type SeoSuggestion = { title: string; seo_title: string; seo_description: string; excerpt: string; slug: string; tags: string[] };

const SEO_FIELDS: { key: keyof SeoSuggestion; label: string }[] = [
  { key: "title", label: "Title" },
  { key: "seo_title", label: "SEO title" },
  { key: "seo_description", label: "SEO description" },
  { key: "excerpt", label: "Excerpt" },
  { key: "slug", label: "Slug" },
  { key: "tags", label: "Tags" },
];

export default function BlogAiPanel({
  value,
  setValue,
  getSelection,
  form,
  onClose,
}: {
  value: string;
  setValue: (next: string) => void;
  getSelection: () => Range | null;
  form: () => HTMLFormElement | null;
  onClose: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [seo, setSeo] = useState<SeoSuggestion | null>(null);
  const [applied, setApplied] = useState<string[]>([]);
  const [previous, setPrevious] = useState<string | null>(null);

  const field = (name: string) => form()?.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
  const selection = getSelection();
  const scope = selection ? `the selected text (${value.slice(selection.start, selection.end).split(/\s+/).filter(Boolean).length} words)` : "the whole post";

  function run(mode: string) {
    const range = getSelection();
    const text = range ? value.slice(range.start, range.end) : value;
    setError("");
    setSeo(null);
    setRunning(mode);
    startTransition(async () => {
      const result = await blogAiEdit({ mode, text, title: field("title")?.value ?? "", wholePost: !range });
      setRunning(null);
      if (!result.ok) return setError(result.message);
      setSuggestion({ text: result.data.text.trim(), changes: result.data.changes, range, mode });
    });
  }

  function runSeo() {
    setError("");
    setSuggestion(null);
    setRunning("seo");
    startTransition(async () => {
      const result = await blogAiSeo({ title: field("title")?.value ?? "", content: value });
      setRunning(null);
      if (!result.ok) return setError(result.message);
      setSeo({ ...result.data, slug: result.data.slug.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") });
      setApplied([]);
    });
  }

  function use(where: "replace" | "below") {
    if (!suggestion) return;
    setPrevious(value);
    const { range, text } = suggestion;
    if (!range) setValue(where === "replace" ? text : `${value.trimEnd()}\n\n${text}\n`);
    else if (where === "replace") setValue(`${value.slice(0, range.start)}${text}${value.slice(range.end)}`);
    else setValue(`${value.slice(0, range.end)}\n\n${text}\n\n${value.slice(range.end)}`);
    setSuggestion(null);
  }

  function applySeo(key: keyof SeoSuggestion) {
    if (!seo) return;
    const input = field(key);
    if (!input) return;
    input.value = key === "tags" ? seo.tags.join(", ") : String(seo[key]);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    setApplied((list) => [...new Set([...list, key])]);
  }

  return (
    <div className="border-b border-border bg-brand-500/5 px-3 py-3">
      <div className="flex items-start gap-2">
        <Sparkles aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink-900">AI writing help</p>
          <p className="text-xs text-text-primary/70">
            Write in your own words, then let AI polish it. Works on {scope}. Select a paragraph first to change only that part.
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close AI help" className="text-text-primary/60 hover:text-ink-900">
          <X aria-hidden className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {MODES.map((mode) => (
          <button
            key={mode.value}
            type="button"
            disabled={pending}
            onClick={() => run(mode.value)}
            title={mode.hint}
            className="rounded-card border border-border bg-surface px-3 py-2 text-left text-xs hover:border-brand-700 disabled:opacity-60"
          >
            <span className="flex items-center gap-1.5 font-semibold text-ink-900">
              {running === mode.value && <Loader2 aria-hidden className="h-3 w-3 animate-spin" />}
              {mode.label}
            </span>
            <span className="mt-0.5 block text-[11px] leading-4 text-text-primary/60">{mode.hint}</span>
          </button>
        ))}
        <button
          type="button"
          disabled={pending}
          onClick={runSeo}
          className="rounded-card border border-border bg-surface px-3 py-2 text-left text-xs hover:border-brand-700 disabled:opacity-60"
        >
          <span className="flex items-center gap-1.5 font-semibold text-ink-900">
            {running === "seo" && <Loader2 aria-hidden className="h-3 w-3 animate-spin" />}
            Suggest SEO fields
          </span>
          <span className="mt-0.5 block text-[11px] leading-4 text-text-primary/60">Title, search snippet, excerpt, slug and tags from the post.</span>
        </button>
      </div>

      {pending && <p className="mt-2 text-xs text-text-primary/60">Working on it… longer posts take up to a minute.</p>}
      {error && <p className="mt-2 rounded-card border border-error/40 bg-error/10 px-3 py-2 text-xs text-error">{error}</p>}
      {previous !== null && !suggestion && (
        <button
          type="button"
          onClick={() => {
            setValue(previous);
            setPrevious(null);
          }}
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
        >
          <Undo2 aria-hidden className="h-3.5 w-3.5" /> Undo the AI change
        </button>
      )}

      {suggestion && (
        <div className="mt-3 overflow-hidden rounded-card border border-brand-700/40 bg-surface">
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
            <p className="text-xs font-semibold text-ink-900">
              Suggestion: {MODES.find((mode) => mode.value === suggestion.mode)?.label} · {suggestion.range ? "selected text" : "whole post"}
            </p>
            <div className="ml-auto flex flex-wrap gap-1.5">
              <button type="button" onClick={() => use("replace")} className="inline-flex items-center gap-1 rounded-card bg-brand-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-ink-900">
                <Check aria-hidden className="h-3.5 w-3.5" /> Use this
              </button>
              <button type="button" onClick={() => use("below")} className="rounded-card border border-border px-3 py-1.5 text-xs hover:bg-canvas-warm">
                Add below mine
              </button>
              <button type="button" onClick={() => navigator.clipboard?.writeText(suggestion.text)} className="inline-flex items-center gap-1 rounded-card border border-border px-3 py-1.5 text-xs hover:bg-canvas-warm">
                <Copy aria-hidden className="h-3.5 w-3.5" /> Copy
              </button>
              <button type="button" onClick={() => setSuggestion(null)} className="rounded-card px-2 py-1.5 text-xs text-text-primary/60 hover:text-ink-900">
                Discard
              </button>
            </div>
          </div>
          {suggestion.changes.length > 0 && (
            <ul className="list-disc border-b border-border bg-canvas-warm/50 py-2 pl-8 pr-3 text-xs text-text-primary/75">
              {suggestion.changes.map((change, index) => (
                <li key={index}>{change}</li>
              ))}
            </ul>
          )}
          <div className="max-h-[28rem] overflow-y-auto px-5 py-4">
            <Markdown source={suggestion.text} />
          </div>
          <p className="border-t border-border px-3 py-1.5 text-[11px] text-text-primary/60">
            Read it before you publish: check facts, names and numbers. AI can be wrong.
          </p>
        </div>
      )}

      {seo && (
        <div className="mt-3 rounded-card border border-brand-700/40 bg-surface">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <p className="text-xs font-semibold text-ink-900">Suggested SEO fields</p>
            <button
              type="button"
              onClick={() => SEO_FIELDS.forEach((entry) => applySeo(entry.key))}
              className="rounded-card bg-brand-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-ink-900"
            >
              Use all
            </button>
          </div>
          <dl className="divide-y divide-border text-xs">
            {SEO_FIELDS.map((entry) => {
              const text = entry.key === "tags" ? seo.tags.join(", ") : String(seo[entry.key]);
              return (
                <div key={entry.key} className="flex items-start gap-3 px-3 py-2">
                  <dt className="w-28 shrink-0 text-text-primary/60">{entry.label}</dt>
                  <dd className="min-w-0 flex-1 text-ink-900">
                    {text}
                    {(entry.key === "seo_title" || entry.key === "seo_description") && <span className="ml-1 text-text-primary/50">({text.length} chars)</span>}
                  </dd>
                  <button type="button" onClick={() => applySeo(entry.key)} className="shrink-0 text-brand-700 hover:underline">
                    {applied.includes(entry.key) ? "Applied ✓" : "Use"}
                  </button>
                </div>
              );
            })}
          </dl>
          <p className="border-t border-border px-3 py-1.5 text-[11px] text-text-primary/60">Applied values go into the fields below; press Save to keep them.</p>
        </div>
      )}
    </div>
  );
}
