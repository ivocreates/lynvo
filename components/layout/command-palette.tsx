"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CornerDownLeft, Loader2, Search } from "lucide-react";
import { visibleNav, type Access, type NavIcon } from "@/lib/nav";
import { globalSearch, type SearchHit } from "@/app/actions/search";

export const OPEN_PALETTE_EVENT = "lynvo:open-palette";

type Entry = { id: string; section: string; label: string; detail?: string; href: string; icon?: NavIcon; haystack: string };

const normalise = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[^\w\s@.+-]/g, " ");

/** Every word typed must appear somewhere in the entry (any order). */
function matches(entry: Entry, words: string[]) {
  return words.every((word) => entry.haystack.includes(word));
}

/**
 * Ctrl+K / ⌘K: jump to any page, start any "new …" action, or find a lead,
 * client, invoice, chat or email by name.
 */
export default function CommandPalette({ access }: { access: Access }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [hits, setHits] = useState<SearchHit[]>([]);
  // A plain flag, not useTransition: React 18 ends an async transition before the awaited result arrives.
  const [searching, setSearching] = useState(false);
  const latest = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const base = useMemo<Entry[]>(() => {
    const { pinned, groups, actions } = visibleNav(access);
    const entries: Entry[] = [
      ...actions.map((action) => ({ id: `a:${action.href}:${action.label}`, section: "Create", label: action.label, href: action.href, icon: action.icon, haystack: normalise(`${action.label} ${action.keywords ?? ""} new create`) })),
      ...pinned.map((item) => ({ id: `p:${item.href}`, section: "Go to", label: item.label, href: item.href, icon: item.icon, haystack: normalise(`${item.label} ${item.keywords ?? ""}`) })),
      ...groups.flatMap((group) =>
        group.items.map((item) => ({ id: `g:${item.href}`, section: "Go to", label: item.label, detail: group.label, href: item.href, icon: item.icon, haystack: normalise(`${item.label} ${group.label} ${item.keywords ?? ""}`) }))
      ),
    ];
    // A page can be both pinned and in a group: list it once.
    const seen = new Set<string>();
    return entries.filter((entry) => {
      if (entry.section === "Create") return true;
      if (seen.has(entry.href)) return false;
      seen.add(entry.href);
      return true;
    });
  }, [access]);

  const words = normalise(query).split(/\s+/).filter(Boolean);
  const local = words.length ? base.filter((entry) => matches(entry, words)) : base.filter((entry) => entry.section === "Create").concat(base.filter((entry) => entry.section === "Go to").slice(0, 8));
  const remote: Entry[] = hits.map((hit, index) => ({ id: `r:${index}:${hit.href}`, section: hit.kind, label: hit.title, detail: hit.detail, href: hit.href, haystack: "" }));
  const entries = [...local.slice(0, 12), ...remote];

  // Keyboard shortcut and the sidebar / header buttons.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    const show = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, show);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, show);
    };
  }, []);

  useEffect(() => {
    // Reset on close, so nothing typed straight after Ctrl+K is lost on open.
    if (!open) {
      setQuery("");
      setHits([]);
      setSelected(0);
    }
  }, [open]);

  // Records search, debounced.
  useEffect(() => {
    const term = query.trim();
    const request = ++latest.current;
    if (!open || term.length < 2) {
      setHits([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const found = await globalSearch(term).catch(() => [] as SearchHit[]);
      // Only the newest query may write: an older, slower answer is dropped.
      if (request !== latest.current) return;
      setHits(found);
      setSearching(false);
    }, 250);
    return () => clearTimeout(timer);
  }, [query, open]);

  useEffect(() => setSelected(0), [query]);

  useEffect(() => {
    list.current?.querySelector(`[data-index="${selected}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  function go(entry: Entry | undefined) {
    if (!entry) return;
    setOpen(false);
    router.push(entry.href);
  }

  if (!open) return null;

  let lastSection = "";
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-ink-900/50 p-3 pt-[10vh] backdrop-blur-sm print:hidden" onClick={() => setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label="Search and jump" className="w-full max-w-xl overflow-hidden rounded-card border border-border bg-surface shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-border px-3">
          {searching ? <Loader2 aria-hidden className="h-4 w-4 animate-spin text-text-primary/50" /> : <Search aria-hidden className="h-4 w-4 text-text-primary/50" />}
          <input
            ref={input}
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setSelected((index) => Math.min(index + 1, entries.length - 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setSelected((index) => Math.max(index - 1, 0));
              } else if (event.key === "Enter") {
                event.preventDefault();
                go(entries[selected]);
              } else if (event.key === "Escape") setOpen(false);
            }}
            placeholder="Search pages, leads, clients, invoices, mail… or type “new”"
            aria-label="Search"
            className="h-12 w-full bg-transparent text-base text-ink-900 placeholder:text-text-primary/40 focus:outline-none sm:text-sm"
          />
          <kbd className="hidden rounded border border-border px-1.5 text-[10px] text-text-primary/50 sm:inline">Esc</kbd>
        </div>
        <ul ref={list} className="max-h-[60vh] overflow-y-auto py-1" role="listbox">
          {entries.length === 0 && <li className="px-4 py-6 text-center text-sm text-text-primary/60">{searching ? "Searching…" : "Nothing found."}</li>}
          {entries.map((entry, index) => {
            const Icon = entry.icon ?? ArrowRight;
            const heading = entry.section !== lastSection ? entry.section : "";
            lastSection = entry.section;
            return (
              <li key={entry.id}>
                {heading && <p className="px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-text-primary/45">{heading}</p>}
                <button
                  type="button"
                  data-index={index}
                  role="option"
                  aria-selected={index === selected}
                  onMouseMove={() => setSelected(index)}
                  onClick={() => go(entry)}
                  className={`flex w-full items-center gap-3 px-4 py-2 text-left text-sm ${index === selected ? "bg-brand-700 text-text-inverse" : "text-ink-900"}`}
                >
                  <Icon aria-hidden className={`h-4 w-4 shrink-0 ${index === selected ? "" : "text-text-primary/50"}`} />
                  <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                  {entry.detail && <span className={`max-w-[45%] truncate text-xs ${index === selected ? "text-text-inverse/75" : "text-text-primary/50"}`}>{entry.detail}</span>}
                  {index === selected && <CornerDownLeft aria-hidden className="h-3.5 w-3.5 shrink-0" />}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="border-t border-border px-4 py-2 text-[11px] text-text-primary/50">↑ ↓ to move · Enter to open · Ctrl K anywhere to open this</p>
      </div>
    </div>
  );
}
