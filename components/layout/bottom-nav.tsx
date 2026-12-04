"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Menu } from "lucide-react";
import type { Role } from "@/lib/roles";
import type { Permission } from "@/lib/permissions";
import type { Workspace } from "@/lib/company";
import { isStaffNavActive, visibleStaffNav } from "@/components/staff/sidebar";

/** Pages that already have their own bottom action bar on phones. */
const OWN_BAR = [/^\/admin\/crm\/leads\/[^/]+$/];

export const OPEN_MENU_EVENT = "lynvo:open-menu";

/**
 * App-style tab bar on phones: the four places this person uses most (by job
 * role), plus "More" for the full menu. Hidden from md up.
 */
export default function BottomNav({ role, permissions, workspace, console: inConsole = false }: { role: Role; permissions: Permission[]; workspace: Workspace; console?: boolean }) {
  const pathname = usePathname();
  if (OWN_BAR.some((pattern) => pattern.test(pathname))) return null;

  let items = visibleStaffNav(role, permissions, workspace).map((item) => ({ href: item.href, label: item.label, icon: item.icon }));
  // In the console, "home" is the dashboard (unless this person's home is the sales floor).
  if (inConsole && workspace !== "marketing") items = [{ href: "/admin", label: "Dashboard", icon: LayoutDashboard }, ...items.filter((item) => item.href !== "/staff")];
  const tabs = items.slice(0, 4);

  return (
    <nav
      aria-label="Quick navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur print:hidden md:hidden"
    >
      <ul className="grid grid-cols-5">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = item.href === "/admin" ? pathname === "/admin" : isStaffNavActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-16 flex-col items-center justify-center gap-1 text-[11px] leading-tight ${active ? "text-brand-700" : "text-text-primary/60"}`}
              >
                <Icon aria-hidden className={`h-5 w-5 ${active ? "stroke-[2.5]" : ""}`} />
                <span className="max-w-[4.5rem] truncate">{item.label.replace("Leads pipeline", "Leads").replace("Deals & referrals", "Deals")}</span>
              </Link>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event(OPEN_MENU_EVENT))}
            className="flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] text-text-primary/60"
          >
            <Menu aria-hidden className="h-5 w-5" />
            More
          </button>
        </li>
      </ul>
    </nav>
  );
}
