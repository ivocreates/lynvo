"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, RotateCcw, Tag, X } from "lucide-react";
import { assignChat, setChatNote, setChatStatus, setChatTags } from "@/app/admin/(dashboard)/growth/whatsapp/actions";

/** Who owns the chat, open/done, tags and an internal note (wacrm-style team inbox). */
export default function ChatPanel({
  contactId,
  assignedTo,
  status,
  tags,
  note,
  team,
  knownTags,
}: {
  contactId: string;
  assignedTo: string | null;
  status: string;
  tags: string[];
  note: string | null;
  team: { id: string; name: string }[];
  knownTags: string[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [tagInput, setTagInput] = useState("");
  const [draftNote, setDraftNote] = useState(note ?? "");
  const run = (task: () => Promise<unknown>) =>
    start(async () => {
      await task();
      router.refresh();
    });

  const addTag = (value: string) => {
    const tag = value.trim().toLowerCase();
    if (!tag || tags.includes(tag)) return;
    run(() => setChatTags(contactId, [...tags, tag]));
    setTagInput("");
  };

  return (
    <div className={`flex flex-wrap items-center gap-2 border-b border-border bg-canvas-warm/50 px-3 py-2 text-xs ${pending ? "opacity-70" : ""}`}>
      <label className="flex items-center gap-1">
        <span className="text-text-primary/60">Assigned to</span>
        <select value={assignedTo ?? ""} onChange={(event) => run(() => assignChat(contactId, event.target.value || null))} className="rounded-card border border-border bg-surface px-2 py-1">
          <option value="">Nobody</option>
          {team.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
      </label>

      {status === "done" ? (
        <button type="button" onClick={() => run(() => setChatStatus(contactId, "open"))} className="inline-flex items-center gap-1 rounded-card border border-border bg-surface px-2 py-1 hover:bg-canvas-warm">
          <RotateCcw aria-hidden className="h-3 w-3" /> Reopen
        </button>
      ) : (
        <button type="button" onClick={() => run(() => setChatStatus(contactId, "done"))} className="inline-flex items-center gap-1 rounded-card border border-border bg-surface px-2 py-1 hover:bg-canvas-warm">
          <CheckCircle2 aria-hidden className="h-3 w-3 text-success" /> Mark done
        </button>
      )}

      <span className="flex flex-wrap items-center gap-1">
        <Tag aria-hidden className="h-3 w-3 text-text-primary/60" />
        {tags.map((tag) => (
          <span key={tag} className="inline-flex items-center gap-0.5 rounded-full bg-brand-700/10 px-2 py-0.5 text-brand-700">
            {tag}
            <button type="button" aria-label={`Remove ${tag}`} onClick={() => run(() => setChatTags(contactId, tags.filter((entry) => entry !== tag)))}>
              <X aria-hidden className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          list={`tags-${contactId}`}
          value={tagInput}
          onChange={(event) => setTagInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addTag(tagInput);
            }
          }}
          onBlur={() => tagInput && addTag(tagInput)}
          placeholder="+ tag"
          className="w-20 rounded-card border border-transparent bg-transparent px-1 py-0.5 focus:border-border focus:bg-surface focus:outline-none"
        />
        <datalist id={`tags-${contactId}`}>
          {knownTags.filter((tag) => !tags.includes(tag)).map((tag) => (
            <option key={tag} value={tag} />
          ))}
        </datalist>
      </span>

      <details className="w-full">
        <summary className="cursor-pointer text-text-primary/60">{note ? `Note: ${note.slice(0, 80)}${note.length > 80 ? "…" : ""}` : "Add an internal note (the customer never sees it)"}</summary>
        <div className="mt-2 flex gap-2">
          <textarea value={draftNote} onChange={(event) => setDraftNote(event.target.value)} rows={2} className="min-w-0 flex-1 rounded-card border border-border bg-surface px-2 py-1 text-sm" />
          <button type="button" onClick={() => run(() => setChatNote(contactId, draftNote))} className="self-start rounded-card bg-brand-700 px-3 py-1.5 text-text-inverse hover:bg-ink-900">
            Save
          </button>
        </div>
      </details>
    </div>
  );
}
