"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Maximize2, Minimize2, Minus, PenSquare, X } from "lucide-react";
import ComposeForm, { type ComposeMailbox } from "./compose-form";
import { COMPOSE_EVENT, isTyping, openCompose, toast, type ComposeRequest } from "./events";

const DRAFT_KEY = "lynvo-mail-draft:new";

/**
 * The floating "New message" window (bottom right, like Gmail). Opens from
 * the Compose button, the "c" key, or a link with ?compose=1&to=…&subject=….
 */
export default function ComposeWindow({ mailboxes, defaultMailboxId }: { mailboxes: ComposeMailbox[]; defaultMailboxId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [request, setRequest] = useState<(ComposeRequest & { fromLink: boolean; n: number }) | null>(null);
  const [size, setSize] = useState<"normal" | "min" | "max">("normal");

  // ?compose=1 in the address (quick actions, CRM, other pages).
  useEffect(() => {
    if (params.get("compose") !== "1") return;
    const fromLink = Boolean(params.get("to") || params.get("subject") || params.get("body"));
    setRequest({
      mailboxId: params.get("box") && params.get("box") !== "all" ? params.get("box")! : undefined,
      to: params.get("to") ?? undefined,
      subject: params.get("subject") ?? undefined,
      body: params.get("body") ?? undefined,
      fromLink,
      n: Date.now(),
    });
    setSize("normal");
  }, [params]);

  useEffect(() => {
    const open = (event: Event) => {
      setRequest({ ...(event as CustomEvent<ComposeRequest>).detail, fromLink: false, n: Date.now() });
      setSize("normal");
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "c" && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping(event)) {
        event.preventDefault();
        openCompose();
      }
    };
    window.addEventListener(COMPOSE_EVENT, open);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener(COMPOSE_EVENT, open);
      window.removeEventListener("keydown", key);
    };
  }, []);

  const close = useCallback(() => {
    setRequest(null);
    if (params.get("compose")) {
      const next = new URLSearchParams(params.toString());
      for (const key of ["compose", "to", "subject", "body"]) next.delete(key);
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    }
  }, [params, pathname, router]);

  if (!request) return null;
  const mailboxId = mailboxes.some((box) => box.id === request.mailboxId) ? request.mailboxId! : defaultMailboxId;
  const title = request.forward ? "Forward" : "New message";

  const frame =
    size === "max"
      ? "fixed inset-0 z-50 md:inset-8 md:rounded-card"
      : "fixed inset-0 z-50 md:inset-auto md:bottom-0 md:right-6 md:h-[min(36rem,calc(100vh-4rem))] md:w-[34rem] md:rounded-t-card";

  return (
    <>
      {size === "max" && <div aria-hidden className="fixed inset-0 z-40 hidden bg-ink-900/40 md:block" onClick={() => setSize("normal")} />}
      <section
        role="dialog"
        aria-label={title}
        className={`${size === "min" ? "fixed bottom-0 right-6 z-50 w-72 rounded-t-card" : frame} flex flex-col overflow-hidden border border-border bg-surface shadow-2xl`}
        onKeyDown={(event) => {
          if (event.key === "Escape") setSize("min");
        }}
      >
        <header className="flex shrink-0 items-center gap-1 bg-ink-900 px-3 py-2 text-text-inverse">
          <button type="button" onClick={() => setSize(size === "min" ? "normal" : "min")} className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium">
            <PenSquare aria-hidden className="h-4 w-4 shrink-0" />
            <span className="truncate">{title}</span>
          </button>
          <button type="button" onClick={() => setSize(size === "min" ? "normal" : "min")} className="hidden rounded p-1 hover:bg-white/10 md:block" aria-label={size === "min" ? "Restore" : "Minimise"}>
            <Minus aria-hidden className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => setSize(size === "max" ? "normal" : "max")} className="hidden rounded p-1 hover:bg-white/10 md:block" aria-label={size === "max" ? "Exit full screen" : "Full screen"}>
            {size === "max" ? <Minimize2 aria-hidden className="h-4 w-4" /> : <Maximize2 aria-hidden className="h-4 w-4" />}
          </button>
          <button type="button" onClick={close} className="rounded p-1 hover:bg-white/10" aria-label="Close (draft is kept)" title="Close (draft is kept)">
            <X aria-hidden className="h-4 w-4" />
          </button>
        </header>
        <div className={size === "min" ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
          <ComposeForm
            key={request.n}
            mailboxes={mailboxes}
            defaults={{ mailboxId, to: request.to, cc: request.cc, subject: request.subject, body: request.body }}
            forward={request.forward}
            draftKey={request.forward ? undefined : DRAFT_KEY}
            preferDraft={!request.fromLink && !request.to && !request.subject}
            autoFocus={request.to ? "body" : "to"}
            onSent={() => {
              close();
              toast({ message: "Message sent." });
              router.refresh();
            }}
            onDiscard={close}
          />
        </div>
      </section>
    </>
  );
}
