"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";

/** Menu button and drop-down panel for the public site on phones and tablets (below lg). */
export default function PublicMobileMenu({ links }: { links: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        aria-controls="public-mobile-menu"
        className="inline-flex h-11 w-11 items-center justify-center rounded-card border border-border bg-surface text-ink-900 hover:bg-canvas-warm"
      >
        {open ? <X aria-hidden className="h-5 w-5" /> : <Menu aria-hidden className="h-5 w-5" />}
      </button>

      {open && (
        <div id="public-mobile-menu" className="fixed inset-x-0 bottom-0 top-20 z-50">
          <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="absolute inset-0 bg-ink-900/40" />
          <nav aria-label="Main" className="relative max-h-full overflow-y-auto border-b border-border bg-canvas-warm shadow-xl">
            <ul className="container-page py-3">
              {links.map((link) => {
                const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
                return (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      onClick={() => setOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center justify-between border-b border-border/60 py-4 text-base font-medium ${
                        active ? "text-brand-700" : "text-ink-900"
                      }`}
                    >
                      {link.label}
                      <span aria-hidden="true" className="text-text-primary/40">→</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="container-page pb-6">
              <Link
                href="/contact"
                onClick={() => setOpen(false)}
                className="flex justify-center rounded-card bg-brand-700 px-4 py-3 text-sm font-medium text-text-inverse hover:bg-ink-900"
              >
                Start a project
              </Link>
            </div>
          </nav>
        </div>
      )}
    </div>
  );
}
