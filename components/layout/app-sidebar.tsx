"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { isActive, visibleNav, type Access, type BadgeKey, type NavItem } from "@/lib/nav";
import { OPEN_PALETTE_EVENT } from "@/components/layout/command-palette";

const STORAGE_KEY = "lynvo-nav-open";

function linkClass(active: boolean) {
  return `group flex items-center gap-3 rounded-card px-3 py-2 text-sm transition-colors ${
    active ? "bg-brand-700 text-text-inverse" : "text-text-inverse/75 hover:bg-white/10 hover:text-text-inverse"
  }`;
}

function Badge({ value, active }: { value?: number; active: boolean }) {
  if (!value) return null;
  return (
    <span className={`ml-auto min-w-[1.4rem] rounded-full px-1.5 py-0.5 text-center text-[11px] font-semibold leading-none ${active ? "bg-text-inverse text-ink-900" : "bg-sand-400 text-ink-900"}`}>
      {value > 99 ? "99+" : value}
    </span>
  );
}

function NavLink({ item, pathname, badges }: { item: NavItem; pathname: string; badges: Partial<Record<BadgeKey, number>> }) {
  const Icon = item.icon;
  const active = isActive(pathname, item);
  return (
    <Link href={item.href} aria-current={active ? "page" : undefined} className={linkClass(active)}>
      <Icon aria-hidden className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      <Badge value={item.badge ? badges[item.badge] : undefined} active={active} />
    </Link>
  );
}

/**
 * The menu for LYNVO OS and the team workspace (same everywhere): pinned
 * daily pages with unread counts, then categories that open and close.
 * The search box opens the Ctrl+K palette.
 */
export default function AppSidebar({ access, badges }: { access: Access; badges: Partial<Record<BadgeKey, number>> }) {
  const pathname = usePathname();
  const { pinned, groups } = useMemo(() => visibleNav(access), [access]);
  const activeGroup = groups.find((group) => group.items.some((item) => isActive(pathname, item)))?.key;
  const [open, setOpen] = useState<Set<string>>(() => new Set(activeGroup ? [activeGroup] : []));

  useEffect(() => {
    if (activeGroup) setOpen((current) => new Set(current).add(activeGroup));
  }, [activeGroup]);

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]") as string[];
      if (saved.length) setOpen((current) => new Set([...current, ...saved]));
    } catch {
      // ignore
    }
  }, []);

  function toggle(key: string) {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
      return next;
    });
  }

  return (
    <nav aria-label="Main" className="p-3">
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
        className="mb-3 flex w-full items-center gap-2 rounded-card border border-white/10 bg-white/5 px-3 py-2 text-left text-sm text-text-inverse/60 hover:border-white/30 hover:text-text-inverse"
      >
        <Search aria-hidden className="h-4 w-4" />
        <span className="flex-1">Search or jump to…</span>
        <kbd className="hidden rounded border border-white/20 px-1.5 text-[10px] text-text-inverse/50 md:inline">Ctrl K</kbd>
      </button>

      <ul className="space-y-0.5">
        {pinned.map((item) => (
          <li key={item.href}>
            <NavLink item={item} pathname={pathname} badges={badges} />
          </li>
        ))}
      </ul>

      <ul className="mt-3 space-y-0.5 border-t border-white/10 pt-3">
        {groups.map((group) => {
          const GroupIcon = group.icon;
          const expanded = open.has(group.key);
          const groupActive = group.items.some((item) => isActive(pathname, item));
          return (
            <li key={group.key}>
              <button
                type="button"
                onClick={() => toggle(group.key)}
                aria-expanded={expanded}
                className={`flex w-full items-center gap-3 rounded-card px-3 py-2 text-[13px] font-medium transition-colors ${
                  groupActive && !expanded ? "bg-white/10 text-text-inverse" : "text-text-inverse/60 hover:bg-white/10 hover:text-text-inverse"
                }`}
              >
                <GroupIcon aria-hidden className="h-4 w-4 shrink-0" />
                <span className="flex-1 text-left">{group.label}</span>
                <ChevronDown aria-hidden className={`h-3.5 w-3.5 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`} />
              </button>
              {expanded && (
                <ul className="mb-1 mt-0.5 space-y-0.5 border-l border-white/10 pl-3 ml-5">
                  {group.items.map((item) => (
                    <li key={item.href}>
                      <NavLink item={item} pathname={pathname} badges={badges} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
