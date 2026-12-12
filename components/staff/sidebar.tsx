"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  UserCog,
  ListChecks,
  Target,
  FileText,
  FolderLock,
  ReceiptText,
  PhoneCall,
  CalendarDays,
  Wallet,
  KanbanSquare,
  Sparkles,
  Handshake,
  Mail,
  MessageCircle,
  MapPinned,
  Clapperboard,
} from "lucide-react";
import { ROLE_RANK, type Role } from "@/lib/roles";
import type { Permission } from "@/lib/permissions";
import type { Workspace } from "@/lib/company";

export type StaffNavItem = {
  key: string;
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  minRole?: Role;
  permission?: Permission;
};

export const STAFF_NAV: StaffNavItem[] = [
  { key: "home", href: "/staff", label: "Home", icon: LayoutDashboard },
  { key: "week", href: "/staff/tasks", label: "My week", icon: ListChecks },
  { key: "mail", href: "/staff/mail", label: "Mail", icon: Mail },
  { key: "calendar", href: "/staff/calendar", label: "Calendar", icon: CalendarDays },
  { key: "calls", href: "/admin/crm/today", label: "Call mode", icon: PhoneCall, permission: "crm" },
  { key: "assistant", href: "/admin/crm/assistant", label: "AI assistant", icon: Sparkles, permission: "crm" },
  { key: "pipeline", href: "/admin/crm", label: "Leads pipeline", icon: KanbanSquare, permission: "crm" },
  { key: "deals", href: "/admin/crm/deals", label: "Deals & referrals", icon: Handshake, permission: "crm" },
  { key: "whatsapp", href: "/admin/growth/whatsapp", label: "WhatsApp", icon: MessageCircle, permission: "crm" },
  { key: "finder", href: "/admin/growth/finder", label: "Lead finder", icon: MapPinned, permission: "crm" },
  { key: "social", href: "/admin/growth/social", label: "Social studio", icon: Clapperboard, permission: "crm" },
  { key: "team", href: "/staff/team", label: "Team board", icon: Users, minRole: "junior_partner" },
  { key: "pay", href: "/staff/pay", label: "My pay", icon: Wallet },
  { key: "quotes", href: "/staff/quotes", label: "My quotes", icon: ReceiptText, permission: "billing.draft" },
  { key: "goals", href: "/staff/goals", label: "Goals", icon: Target },
  { key: "notes", href: "/staff/notes", label: "Notes", icon: FileText },
  { key: "documents", href: "/staff/documents", label: "My documents", icon: FolderLock },
  { key: "directory", href: "/staff/directory", label: "Directory", icon: Users },
  { key: "profile", href: "/staff/profile", label: "My profile", icon: UserCog },
];

/** What comes first for each kind of job. Anything not listed keeps its default order after these. */
const WORKSPACE_ORDER: Record<Workspace, string[]> = {
  marketing: ["home", "calls", "whatsapp", "mail", "pipeline", "finder", "social", "assistant", "deals", "calendar", "week", "pay"],
  design: ["home", "week", "calendar", "documents", "pay"],
  development: ["home", "week", "calendar", "documents", "pay"],
  operations: ["home", "team", "calendar", "week", "pay"],
  general: ["home", "week", "calendar", "pay"],
};

export function visibleStaffNav(role: Role, permissions: Permission[], workspace: Workspace) {
  const allowed = STAFF_NAV.filter(
    (item) => (!item.minRole || ROLE_RANK[role] >= ROLE_RANK[item.minRole]) && (!item.permission || permissions.includes(item.permission))
  );
  const order = WORKSPACE_ORDER[workspace] ?? WORKSPACE_ORDER.general;
  const rank = (key: string) => {
    const index = order.indexOf(key);
    return index === -1 ? order.length + STAFF_NAV.findIndex((item) => item.key === key) : index;
  };
  return [...allowed].sort((a, b) => rank(a.key) - rank(b.key));
}

export const isStaffNavActive = (pathname: string, href: string) =>
  href === "/staff" ? pathname === "/staff" : href === "/admin/crm" ? pathname === "/admin/crm" : pathname === href || pathname.startsWith(`${href}/`);

export default function StaffSidebar({ role, permissions, workspace = "general" }: { role: Role; permissions: Permission[]; workspace?: Workspace }) {
  const pathname = usePathname();
  const visible = visibleStaffNav(role, permissions, workspace);

  return (
    <nav aria-label="Staff" className="p-4">
      <ul className="space-y-1">
        {visible.map((item) => {
          const Icon = item.icon;
          const active = isStaffNavActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-card px-3 py-2 text-sm transition-colors ${
                  active ? "bg-brand-700 text-text-inverse" : "text-text-inverse/70 hover:bg-white/10 hover:text-text-inverse"
                }`}
              >
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
