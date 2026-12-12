"use client";

import { useEffect, useRef, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { Paperclip, Send, Trash2, X } from "lucide-react";
import { sendMail, type SendState } from "@/app/staff/mail/actions";

export type ComposeMailbox = { id: string; address: string; display_name: string };
export type ComposeDefaults = { mailboxId: string; to?: string; cc?: string; bcc?: string; subject?: string; body?: string };
export type ForwardFile = { key: string; filename: string; size: number };

type Draft = Required<Omit<ComposeDefaults, "mailboxId">> & { mailboxId: string };

const MAX_BYTES = 5 * 1024 * 1024;
const LINE = "flex items-center gap-2 border-b border-border px-3";
const INPUT = "min-w-0 flex-1 bg-transparent py-2 text-base focus:outline-none sm:text-sm";

const kb = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

function readDraft(key: string | undefined): Partial<Draft> | null {
  if (!key) return null;
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as Partial<Draft> | null;
  } catch {
    return null;
  }
}

function SendButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex items-center gap-2 rounded-full bg-brand-700 px-5 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900 disabled:opacity-60"
      title="Send (Ctrl+Enter)"
    >
      <Send aria-hidden className="h-4 w-4" /> {pending ? "Sending…" : "Send"}
    </button>
  );
}

/**
 * Gmail-style compose: From, To, Cc/Bcc on demand, subject, body, files.
 * The draft is saved in this browser as you type (draftKey), and Ctrl+Enter sends.
 */
export default function ComposeForm({
  mailboxes,
  defaults,
  replyToId,
  forward,
  draftKey,
  preferDraft = true,
  autoFocus = "to",
  bodyRows = 12,
  onSent,
  onDiscard,
}: {
  mailboxes: ComposeMailbox[];
  defaults: ComposeDefaults;
  replyToId?: string;
  forward?: { id: string; files: ForwardFile[] };
  draftKey?: string;
  /** Use a saved draft over the defaults (false when the link itself says what to write). */
  preferDraft?: boolean;
  autoFocus?: "to" | "body" | "none";
  bodyRows?: number;
  onSent?: (state: SendState) => void;
  onDiscard?: () => void;
}) {
  const [initial] = useState<Draft>(() => {
    const saved = preferDraft ? readDraft(draftKey) : null;
    const base = { mailboxId: defaults.mailboxId, to: defaults.to ?? "", cc: defaults.cc ?? "", bcc: defaults.bcc ?? "", subject: defaults.subject ?? "", body: defaults.body ?? "" };
    if (!saved) return base;
    const mailboxId = mailboxes.some((box) => box.id === saved.mailboxId) ? saved.mailboxId! : base.mailboxId;
    return { ...base, ...saved, mailboxId };
  });
  const [showCc, setShowCc] = useState(Boolean(initial.cc || initial.bcc));
  const [files, setFiles] = useState<File[]>([]);
  const [keepForwarded, setKeepForwarded] = useState<Set<string>>(() => new Set(forward?.files.map((file) => file.key) ?? []));
  const [error, setError] = useState("");
  const [state, dispatch] = useFormState<SendState, FormData>(sendMail, { ok: false, message: "" });
  const formRef = useRef<HTMLFormElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const onSentRef = useRef(onSent);
  onSentRef.current = onSent;

  useEffect(() => {
    if (!state.message) return;
    if (state.ok) {
      if (draftKey) localStorage.removeItem(draftKey);
      onSentRef.current?.(state);
    } else setError(state.message);
  }, [state, draftKey]);

  useEffect(() => {
    const form = formRef.current;
    if (!form || autoFocus === "none") return;
    const field = form.elements.namedItem(autoFocus === "to" && !initial.to ? "to" : "body") as HTMLInputElement | HTMLTextAreaElement | null;
    field?.focus();
    if (field instanceof HTMLTextAreaElement) field.setSelectionRange(0, 0);
  }, [autoFocus, initial.to]);

  useEffect(() => () => clearTimeout(saveTimer.current), []);

  function saveDraft() {
    if (!draftKey) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const form = formRef.current;
      if (!form) return;
      const value = (name: string) => String((form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? "");
      const draft: Draft = { mailboxId: value("mailbox_id"), to: value("to"), cc: value("cc"), bcc: value("bcc"), subject: value("subject"), body: value("body") };
      if (draft.to || draft.subject || draft.body.trim()) localStorage.setItem(draftKey, JSON.stringify(draft));
    }, 600);
  }

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files, ...Array.from(list)].slice(0, 10);
    const total = next.reduce((sum, file) => sum + file.size, 0);
    if (total > MAX_BYTES) {
      setError("Attachments can be up to 5 MB in total. Share a Drive link for bigger files.");
      return;
    }
    setError("");
    setFiles(next);
  }

  function submit(formData: FormData) {
    setError("");
    formData.delete("files");
    for (const file of files) formData.append("files", file);
    for (const key of keepForwarded) formData.append("forward_attachment", key);
    dispatch(formData);
  }

  function discard() {
    if (draftKey) localStorage.removeItem(draftKey);
    onDiscard?.();
  }

  return (
    <form
      ref={formRef}
      action={submit}
      onChange={saveDraft}
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          formRef.current?.requestSubmit();
        }
        if (event.key === "Escape" && onDiscard) event.stopPropagation();
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        addFiles(event.dataTransfer.files);
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      {replyToId && <input type="hidden" name="reply_to_id" value={replyToId} />}
      {forward && <input type="hidden" name="forward_id" value={forward.id} />}

      {mailboxes.length > 1 && !replyToId ? (
        <label className={LINE}>
          <span className="w-12 shrink-0 text-sm text-text-primary/60">From</span>
          <select name="mailbox_id" defaultValue={initial.mailboxId} className={`${INPUT} cursor-pointer`}>
            {mailboxes.map((box) => (
              <option key={box.id} value={box.id}>
                {box.display_name} &lt;{box.address}&gt;
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="mailbox_id" value={initial.mailboxId} />
      )}

      <div className={LINE}>
        <label htmlFor={`${draftKey ?? "mail"}-to`} className="w-12 shrink-0 text-sm text-text-primary/60">
          To
        </label>
        <input id={`${draftKey ?? "mail"}-to`} name="to" required defaultValue={initial.to} placeholder="name@company.com" autoComplete="email" className={INPUT} />
        {!showCc && (
          <button type="button" onClick={() => setShowCc(true)} className="shrink-0 text-sm text-text-primary/60 hover:text-ink-900">
            Cc Bcc
          </button>
        )}
      </div>
      {showCc && (
        <>
          <label className={LINE}>
            <span className="w-12 shrink-0 text-sm text-text-primary/60">Cc</span>
            <input name="cc" defaultValue={initial.cc} className={INPUT} />
          </label>
          <label className={LINE}>
            <span className="w-12 shrink-0 text-sm text-text-primary/60">Bcc</span>
            <input name="bcc" defaultValue={initial.bcc} className={INPUT} />
          </label>
        </>
      )}
      <label className={LINE}>
        <span className="sr-only">Subject</span>
        <input name="subject" defaultValue={initial.subject} maxLength={250} placeholder="Subject" className={INPUT} />
      </label>

      <label className="flex min-h-0 flex-1 px-3">
        <span className="sr-only">Message</span>
        <textarea name="body" required rows={bodyRows} defaultValue={initial.body} className="min-h-[8rem] w-full flex-1 resize-none bg-transparent py-3 text-base leading-6 focus:outline-none sm:text-sm" />
      </label>

      {(files.length > 0 || (forward?.files.length ?? 0) > 0) && (
        <ul className="flex flex-wrap gap-2 px-3 pb-2">
          {forward?.files.map((file) => (
            <li key={file.key}>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-card border border-border bg-canvas-warm px-2 py-1 text-xs">
                <input
                  type="checkbox"
                  checked={keepForwarded.has(file.key)}
                  onChange={(event) =>
                    setKeepForwarded((current) => {
                      const next = new Set(current);
                      if (event.target.checked) next.add(file.key);
                      else next.delete(file.key);
                      return next;
                    })
                  }
                />
                <Paperclip aria-hidden className="h-3.5 w-3.5" /> {file.filename} · {kb(file.size)}
              </label>
            </li>
          ))}
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="inline-flex items-center gap-1.5 rounded-card border border-border bg-canvas-warm px-2 py-1 text-xs">
              <Paperclip aria-hidden className="h-3.5 w-3.5" /> {file.name} · {kb(file.size)}
              <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((_, other) => other !== index))} className="text-text-primary/60 hover:text-error">
                <X aria-hidden className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p role="alert" className="mx-3 mb-2 rounded-card bg-error/10 px-3 py-2 text-sm text-error">
          {error}
        </p>
      )}

      <div className="flex items-center gap-2 border-t border-border px-3 py-2.5">
        <SendButton />
        <label className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-text-primary/70 hover:bg-canvas-warm" title="Attach files (up to 5 MB)">
          <Paperclip aria-hidden className="h-4 w-4" />
          <span className="sr-only">Attach files</span>
          <input type="file" multiple className="sr-only" onChange={(event) => (addFiles(event.target.files), (event.target.value = ""))} />
        </label>
        <p className="hidden text-xs text-text-primary/50 sm:block">Signature added automatically · Ctrl+Enter to send</p>
        {onDiscard && (
          <button type="button" onClick={discard} className="ml-auto inline-flex h-9 w-9 items-center justify-center rounded-full text-text-primary/70 hover:bg-canvas-warm hover:text-error" title="Discard draft">
            <Trash2 aria-hidden className="h-4 w-4" />
            <span className="sr-only">Discard draft</span>
          </button>
        )}
      </div>
    </form>
  );
}
