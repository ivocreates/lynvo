"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bot, BotOff, FileText, Loader2, Send } from "lucide-react";
import { markChatRead, sendWhatsApp, sendWhatsAppTemplate, setChatBot, summariseChatToLead } from "@/app/admin/(dashboard)/growth/actions";

const FIELD = "w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";

export type QuickReply = { shortcut: string; title: string; body: string };
export type TemplateOption = { name: string; language: string; body: string; variables: number };

export default function WhatsAppComposer(props: {
  contactId: string;
  windowOpen: boolean;
  botPaused: boolean;
  optedOut: boolean;
  hasLead: boolean;
  unread: number;
  quickReplies: QuickReply[];
  templates: TemplateOption[];
  templatesError: string | null;
  contactName: string | null;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [template, setTemplate] = useState({ name: "", language: "en", params: "" });
  const [values, setValues] = useState<string[]>([]);
  const chosen = props.templates.find((entry) => `${entry.name}|${entry.language}` === `${template.name}|${template.language}`) ?? null;
  // "/" at the start opens the quick replies, filtered by what follows.
  const slash = text.startsWith("/") && !text.includes(" ") ? text.slice(1).toLowerCase() : null;
  const matches = slash === null ? [] : props.quickReplies.filter((reply) => reply.shortcut.includes(slash) || reply.title.toLowerCase().includes(slash)).slice(0, 6);
  const fill = (body: string) => body.replace(/\{\{\s*first_name\s*\}\}/gi, (props.contactName ?? "").split(/\s+/)[0] || "there").replace(/\{\{\s*name\s*\}\}/gi, props.contactName || "there");
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (props.unread > 0) markChatRead(props.contactId).then(() => router.refresh());
    // Poll for new messages while the chat is open.
    const timer = setInterval(() => router.refresh(), 15_000);
    return () => clearInterval(timer);
  }, [props.contactId, props.unread, router]);

  const run = (task: () => Promise<{ ok: boolean; message: string } | void>, after?: () => void) =>
    start(async () => {
      const result = await task();
      if (result) setStatus(result);
      if (!result || result.ok) after?.();
      router.refresh();
    });

  if (props.optedOut) return <p className="border-t border-border p-3 text-sm text-error">This person replied STOP. Don&apos;t message them unless they write to us again.</p>;

  return (
    <div className="border-t border-border p-3">
      {props.windowOpen ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim()) run(() => sendWhatsApp(props.contactId, text), () => setText(""));
          }}
          className="relative flex items-end gap-2"
        >
          {matches.length > 0 && (
            <ul className="absolute bottom-full left-0 mb-1 w-full max-w-md overflow-hidden rounded-card border border-border bg-surface shadow-lg">
              {matches.map((reply) => (
                <li key={reply.shortcut}>
                  <button type="button" onClick={() => setText(fill(reply.body))} className="block w-full px-3 py-2 text-left text-sm hover:bg-canvas-warm">
                    <span className="font-mono text-xs text-brand-700">/{reply.shortcut}</span> <span className="font-medium text-ink-900">{reply.title}</span>
                    <span className="block truncate text-xs text-text-primary/60">{reply.body}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                if (matches.length) setText(fill(matches[0].body));
                else event.currentTarget.form?.requestSubmit();
              }
            }}
            rows={2}
            maxLength={4000}
            placeholder="Type a reply… (Enter to send · / for quick replies)"
            className={FIELD}
          />
          <button type="submit" disabled={pending || !text.trim()} aria-label="Send" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-success text-text-inverse disabled:opacity-50">
            {pending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Send aria-hidden className="h-4 w-4" />}
          </button>
        </form>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (chosen) run(() => sendWhatsAppTemplate(props.contactId, chosen.name, chosen.language, values.slice(0, chosen.variables)));
            else run(() => sendWhatsAppTemplate(props.contactId, template.name.trim(), template.language, template.params.split("|").filter(Boolean)));
          }}
          className="space-y-2"
        >
          <p className="text-xs text-text-primary/70">
            More than 24 hours since they last wrote: WhatsApp only allows a pre-approved template (charged by Meta).
          </p>
          {props.templates.length > 0 ? (
            <>
              <select
                value={chosen ? `${chosen.name}|${chosen.language}` : ""}
                onChange={(event) => {
                  const [name, language] = event.target.value.split("|");
                  setTemplate({ name: name ?? "", language: language ?? "en", params: "" });
                  setValues([]);
                }}
                className={FIELD}
                required
              >
                <option value="">Choose an approved template…</option>
                {props.templates.map((entry) => (
                  <option key={`${entry.name}|${entry.language}`} value={`${entry.name}|${entry.language}`}>
                    {entry.name} ({entry.language})
                  </option>
                ))}
              </select>
              {chosen && (
                <>
                  <p className="whitespace-pre-wrap rounded-card bg-canvas-warm px-3 py-2 text-xs text-text-primary/80">{chosen.body}</p>
                  {Array.from({ length: chosen.variables }, (_, index) => (
                    <input
                      key={index}
                      value={values[index] ?? ""}
                      onChange={(event) => setValues(Object.assign([...values], { [index]: event.target.value }))}
                      placeholder={`Value for {{${index + 1}}}`}
                      required
                      className={FIELD}
                    />
                  ))}
                </>
              )}
            </>
          ) : (
            <div className="grid gap-2 sm:grid-cols-[1fr_80px_1fr]">
              {props.templatesError && <p className="text-xs text-warning sm:col-span-3">{props.templatesError}</p>}
              <input value={template.name} onChange={(event) => setTemplate({ ...template, name: event.target.value })} placeholder="template_name" required className={FIELD} />
              <input value={template.language} onChange={(event) => setTemplate({ ...template, language: event.target.value })} placeholder="en" className={FIELD} />
              <input value={template.params} onChange={(event) => setTemplate({ ...template, params: event.target.value })} placeholder="Values for {{1}}|{{2}} (optional)" className={FIELD} />
            </div>
          )}
          <button type="submit" disabled={pending} className="inline-flex items-center justify-center gap-2 rounded-card bg-success px-3 py-2 text-sm font-semibold text-text-inverse disabled:opacity-50">
            <FileText aria-hidden className="h-4 w-4" /> Send template
          </button>
        </form>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <button type="button" disabled={pending} onClick={() => run(() => setChatBot(props.contactId, !props.botPaused))} className="inline-flex items-center gap-1 rounded-card border border-border px-2 py-1 hover:bg-canvas-warm">
          {props.botPaused ? <Bot aria-hidden className="h-3 w-3" /> : <BotOff aria-hidden className="h-3 w-3" />}
          {props.botPaused ? "Let the AI answer again" : "Pause the AI for this chat"}
        </button>
        {props.hasLead && (
          <button type="button" disabled={pending} onClick={() => run(() => summariseChatToLead(props.contactId))} className="inline-flex items-center gap-1 rounded-card border border-border px-2 py-1 hover:bg-canvas-warm">
            ✨ Save a summary to the lead
          </button>
        )}
        {status && <span role="status" className={status.ok ? "text-success" : "text-error"}>{status.message}</span>}
      </div>
    </div>
  );
}
