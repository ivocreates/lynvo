"use client";

import { useEffect, useState } from "react";
import { Download, RefreshCw, X } from "lucide-react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const DISMISS_KEY = "lynvo-install-dismissed";

/**
 * Registers the service worker, offers "Install app" (Android / desktop
 * Chrome & Edge) or Add-to-Home-Screen steps (iPhone), and checks for a new
 * version whenever the app comes back to the foreground.
 */
export default function InstallPrompt() {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [hidden, setHidden] = useState(true);
  const [updated, setUpdated] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    const dismissed = Number(localStorage.getItem(DISMISS_KEY) ?? 0) > Date.now() - 14 * 86_400_000;
    setHidden(standalone || dismissed);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) && !standalone);

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);

    let registration: ServiceWorkerRegistration | undefined;
    const hadController = Boolean(navigator.serviceWorker?.controller);
    const onControllerChange = () => {
      if (hadController) setUpdated(true);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") registration?.update().catch(() => undefined);
    };
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((value) => {
          registration = value;
        })
        .catch(() => undefined);
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
      document.addEventListener("visibilitychange", onVisible);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      navigator.serviceWorker?.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (updated) {
    return (
      <div role="status" className="mb-4 flex items-center justify-between gap-3 rounded-card border border-brand-700/30 bg-brand-700/5 px-4 py-2.5 text-sm text-ink-900">
        A new version of LYNVO is ready.
        <button type="button" onClick={() => window.location.reload()} className="inline-flex items-center gap-1.5 rounded-card bg-brand-700 px-3 py-1.5 text-xs font-medium text-text-inverse">
          <RefreshCw aria-hidden className="h-3.5 w-3.5" /> Reload
        </button>
      </div>
    );
  }

  if (hidden || (!installEvent && !ios)) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setHidden(true);
  };

  return (
    <div className="mb-4 flex items-start gap-3 rounded-card border border-border bg-surface p-3 text-sm md:hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/icon-192.png" alt="" className="h-10 w-10 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink-900">Install the LYNVO app</p>
        {installEvent ? (
          <p className="text-xs text-text-primary/70">Opens full screen from your home screen and updates itself.</p>
        ) : (
          <p className="text-xs text-text-primary/70">
            In Safari tap <span className="font-medium">Share</span> → <span className="font-medium">Add to Home Screen</span>.
          </p>
        )}
        {installEvent && (
          <button
            type="button"
            onClick={async () => {
              await installEvent.prompt();
              const choice = await installEvent.userChoice;
              if (choice.outcome === "accepted") setHidden(true);
              setInstallEvent(null);
            }}
            className="mt-2 inline-flex items-center gap-1.5 rounded-card bg-brand-700 px-3 py-1.5 text-xs font-medium text-text-inverse"
          >
            <Download aria-hidden className="h-3.5 w-3.5" /> Install
          </button>
        )}
      </div>
      <button type="button" onClick={dismiss} aria-label="Not now" className="rounded p-1 text-text-primary/50 hover:text-ink-900">
        <X aria-hidden className="h-4 w-4" />
      </button>
    </div>
  );
}
