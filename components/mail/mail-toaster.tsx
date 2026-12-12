"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { TOAST_EVENT, type ToastRequest } from "./events";

export default function MailToaster() {
  const [current, setCurrent] = useState<(ToastRequest & { id: number }) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    const show = (event: Event) => {
      const detail = (event as CustomEvent<ToastRequest>).detail;
      clearTimeout(timer.current);
      setCurrent({ ...detail, id: Date.now() });
      timer.current = setTimeout(() => setCurrent(null), detail.undo ? 8000 : 4000);
    };
    window.addEventListener(TOAST_EVENT, show);
    return () => {
      window.removeEventListener(TOAST_EVENT, show);
      clearTimeout(timer.current);
    };
  }, []);

  if (!current) return null;
  return (
    <div role="status" className="fixed bottom-20 left-4 z-50 flex max-w-[calc(100vw-2rem)] items-center gap-4 rounded-card bg-ink-900 px-4 py-3 text-sm text-text-inverse shadow-lg md:bottom-6 md:left-72">
      <span>{current.message}</span>
      {current.undo && (
        <button
          type="button"
          onClick={async () => {
            const undo = current.undo!;
            setCurrent(null);
            await undo();
          }}
          className="font-semibold text-sand-400 hover:text-text-inverse"
        >
          Undo
        </button>
      )}
      <button type="button" aria-label="Dismiss" onClick={() => setCurrent(null)} className="text-text-inverse/60 hover:text-text-inverse">
        <X aria-hidden className="h-4 w-4" />
      </button>
    </div>
  );
}
