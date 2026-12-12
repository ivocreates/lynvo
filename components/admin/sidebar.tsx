"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  FolderKanban,
  Wrench,
  FileText,
  Users,
  Star,
  Inbox,
  Image as ImageIcon,
  BarChart3,
  Link2,
  Settings,
  ShieldCheck,
  ReceiptText,
  Package,
  Layers,
  Briefcase,
  HelpCircle,
  ListChecks,
  CalendarClock,
  FileSignature,
  Award,
  Building2,
  ChevronDown,
  Megaphone,
  KanbanSquare,
  PhoneCall,
  Wallet,
  Repeat,
  Scale,
  KeyRound,
  Globe,
  Cpu,
  BookOpen,
  Landmark,
  BookText,
  CalendarCheck,
  Mail,
  Zap,
  Sparkles,
  Handshake,
  Gift,
  Phone,
  CalendarDays,
  BadgeIndianRupee,
  Boxes,
  Contact,
  Send,
  Stamp,
  Search,
  Rocket,
  MessageCircle,
  MapPinned,
  Clapperboard,
  Voicemail,
  SlidersHorizontal,
} from "lucide-react";
import { ROLE_RANK, type Role } from "@/lib/roles";
import type { Permission } from "@/lib/permissions";

type Icon = typeof LayoutDashboard;
type NavItem = {
  href: string;
  label: string;
  icon: Icon;
  minRole?: Role;
  permission?: Permission;
  /** Small heading shown above this item inside its group. */
  section?: string;
  /** Other paths that belong to this entry (edit pages, sub-pages). */
  also?: string[];
};
type NavGroup = { key: string; label: string; icon: Icon; items: NavItem[] };

// Always visible (not inside a collapsible group): the things used every day.
const STANDALONE: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/staff/mail", label: "Mail", icon: Mail },
  { href: "/staff/calendar", label: "Company calendar", icon: CalendarDays },
  { href: "/admin/crm/today", label: "Call mode", icon: Zap, permission: "crm" },
];

const GROUPS: NavGroup[] = [
  {
    key: "sales",
    label: "Sales & CRM",
    icon: Megaphone,
    items: [
      { href: "/admin/crm", label: "Pipeline", icon: KanbanSquare, permission: "crm", section: "Pipeline" },
      { href: "/admin/crm/leads", label: "Leads & calls", icon: PhoneCall, permission: "crm" },
      { href: "/admin/crm/deals", label: "Deals & projects", icon: Handshake, permission: "crm" },
      { href: "/admin/contacts", label: "Website enquiries", icon: Inbox, permission: "crm" },
      { href: "/admin/crm/referrals", label: "Referrals", icon: Gift, permission: "crm" },
      { href: "/admin/crm/assistant", label: "AI assistant", icon: Sparkles, permission: "crm", section: "Tools" },
      { href: "/admin/crm/calls", label: "Phone log", icon: Phone, permission: "crm" },
      { href: "/admin/crm/playbook", label: "Playbook & scripts", icon: BookOpen, permission: "crm" },
    ],
  },
  {
    key: "growth",
    label: "Growth & automation",
    icon: Rocket,
    items: [
      { href: "/admin/growth", label: "Overview & connections", icon: Rocket, permission: "crm" },
      { href: "/admin/growth/finder", label: "Lead finder", icon: MapPinned, permission: "crm" },
      { href: "/admin/growth/whatsapp", label: "WhatsApp inbox", icon: MessageCircle, permission: "crm" },
      { href: "/admin/growth/social", label: "Social studio", icon: Clapperboard, permission: "crm" },
      { href: "/admin/growth/phone", label: "Phone menu & AI receptionist", icon: Voicemail, permission: "crm" },
      { href: "/admin/growth/settings", label: "Automation settings", icon: SlidersHorizontal, permission: "crm" },
    ],
  },
  {
    key: "clients",
    label: "Clients & billing",
    icon: Building2,
    items: [
      { href: "/admin/clients", label: "Client accounts", icon: Building2, permission: "clients.manage", section: "Clients" },
      { href: "/admin/legal", label: "Client agreements", icon: Scale, permission: "clients.manage" },
      { href: "/admin/billing", label: "Quotes & invoices", icon: ReceiptText, permission: "billing.manage", section: "Billing" },
      { href: "/admin/billing/payments", label: "Payments", icon: Wallet, permission: "billing.manage" },
      { href: "/admin/billing/subscriptions", label: "Maintenance & retainers", icon: Repeat, permission: "billing.manage" },
      { href: "/admin/billing/catalog", label: "Catalog & packages", icon: Package, permission: "billing.manage", section: "Pricing" },
      { href: "/admin/billing/offers", label: "Offers & promo codes", icon: Layers, permission: "billing.manage" },
    ],
  },
  {
    key: "accounts",
    label: "Accounts & tax",
    icon: Landmark,
    items: [
      { href: "/admin/accounts", label: "Overview & tax", icon: Landmark, permission: "accounts" },
      { href: "/admin/accounts/ledger", label: "Income & expenses", icon: BookText, permission: "accounts" },
      { href: "/admin/payroll", label: "Team pay", icon: BadgeIndianRupee, permission: "accounts" },
      { href: "/admin/accounts/compliance", label: "Compliance calendar", icon: CalendarCheck, permission: "accounts" },
    ],
  },
  {
    key: "website",
    label: "Websites",
    icon: Globe,
    items: [
      { href: "/admin/work", label: "Our work", icon: FolderKanban, permission: "website", section: "Showcase", also: ["/admin/projects", "/admin/work-categories"] },
      { href: "/admin/products", label: "Our products", icon: Boxes, permission: "website" },
      { href: "/admin/services", label: "Services", icon: Wrench, permission: "website" },
      { href: "/admin/reviews", label: "Reviews", icon: Star, permission: "website" },
      { href: "/admin/blog", label: "Blog", icon: FileText, permission: "website", section: "Publish" },
      { href: "/admin/subscribers", label: "Updates & subscribers", icon: Send, permission: "website" },
      { href: "/admin/growth/social", label: "Social studio", icon: Clapperboard, permission: "website" },
      { href: "/admin/careers", label: "Careers", icon: Briefcase, permission: "website" },
      { href: "/admin/faqs", label: "FAQs", icon: HelpCircle, permission: "website" },
      { href: "/admin/sites", label: "Site copy (studio & tech)", icon: Cpu, permission: "website", section: "Pages" },
      { href: "/admin/team", label: "Team page (non-staff)", icon: Users, permission: "website" },
      { href: "/admin/stats", label: "Statistics", icon: BarChart3, permission: "website" },
      { href: "/admin/social", label: "Social links", icon: Link2, permission: "website" },
      { href: "/admin/media", label: "Media library", icon: ImageIcon, permission: "website" },
    ],
  },
  {
    key: "docs",
    label: "Documents & letters",
    icon: FileSignature,
    items: [
      { href: "/admin/letters", label: "Company letters", icon: Mail, permission: "letters" },
      { href: "/admin/documents", label: "HR documents", icon: FileSignature, minRole: "junior_partner" },
      { href: "/admin/certificates", label: "Certificates", icon: Award, minRole: "junior_partner" },
      { href: "/admin/documents/settings", label: "Letterhead & signatures", icon: Stamp, minRole: "junior_partner" },
    ],
  },
  {
    key: "hr",
    label: "Team",
    icon: Users,
    items: [
      { href: "/staff/team", label: "Team board (weekly)", icon: KanbanSquare, minRole: "junior_partner", section: "Work" },
      { href: "/admin/tasks", label: "All tasks", icon: ListChecks, minRole: "junior_partner" },
      { href: "/admin/meetings", label: "Meetings", icon: CalendarClock, minRole: "junior_partner" },
      { href: "/admin/admins", label: "People & team page", icon: ShieldCheck, minRole: "junior_partner", section: "People" },
      { href: "/admin/job-roles", label: "Job roles", icon: Contact, minRole: "admin" },
      { href: "/admin/access", label: "Access & permissions", icon: KeyRound, minRole: "admin" },
    ],
  },
  {
    key: "system",
    label: "Settings",
    icon: Settings,
    items: [
      { href: "/admin/settings", label: "General settings", icon: Settings, minRole: "admin" },
      { href: "/admin/billing/settings", label: "Billing settings", icon: ReceiptText, permission: "billing.manage" },
      { href: "/admin/mailboxes", label: "Mailboxes", icon: Inbox, minRole: "admin" },
    ],
  },
];

const TRAILING: NavItem[] = [{ href: "/staff", label: "Team workspace", icon: Users }];

const STORAGE_KEY = "lynvo-admin-nav-open";

const ALL_PATHS = [...STANDALONE, ...GROUPS.flatMap((group) => group.items)].flatMap((item) => [item.href, ...(item.also ?? [])]);

const matches = (pathname: string, candidate: string) => pathname === candidate || pathname.startsWith(`${candidate}/`);

/** The most specific nav entry wins, so /admin/crm/leads does not also light up /admin/crm. */
function isActive(pathname: string, item: NavItem) {
  if (item.href === "/admin") return pathname === "/admin";
  return [item.href, ...(item.also ?? [])].some(
    (href) => matches(pathname, href) && !ALL_PATHS.some((other) => other !== href && other.startsWith(`${href}/`) && matches(pathname, other))
  );
}

function linkClass(active: boolean) {
  return `flex items-center gap-3 rounded-card px-3 py-2 text-sm transition-colors ${
    active ? "bg-brand-700 text-text-inverse" : "text-text-inverse/70 hover:bg-white/10 hover:text-text-inverse"
  }`;
}

function NavLink({ item, pathname, hint }: { item: NavItem; pathname: string; hint?: string }) {
  const Icon = item.icon;
  const active = isActive(pathname, item);
  return (
    <Link href={item.href} aria-current={active ? "page" : undefined} className={linkClass(active)}>
      <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {hint && <span className="shrink-0 text-[10px] uppercase tracking-wider text-text-inverse/40">{hint}</span>}
    </Link>
  );
}

export default function Sidebar({ role, permissions }: { role: Role; permissions: Permission[] }) {
  const pathname = usePathname();
  const [filter, setFilter] = useState("");
  const visible = (item: NavItem) =>
    (!item.minRole || ROLE_RANK[role] >= ROLE_RANK[item.minRole]) &&
    (!item.permission || permissions.includes(item.permission));

  const groups = GROUPS.map((group) => ({ ...group, items: group.items.filter(visible) })).filter(
    (group) => group.items.length > 0
  );

  const activeGroupKey = groups.find((group) => group.items.some((item) => isActive(pathname, item)))?.key;

  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(activeGroupKey ? [activeGroupKey] : []));

  // Expand whichever group the user navigates into; keep manually opened groups open too.
  useEffect(() => {
    if (activeGroupKey) setOpenGroups((current) => new Set(current).add(activeGroupKey));
  }, [activeGroupKey]);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    try {
      setOpenGroups((current) => new Set([...current, ...(JSON.parse(saved) as string[])]));
    } catch {
      // Ignore malformed storage.
    }
  }, []);

  function toggleGroup(key: string) {
    setOpenGroups((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
      return next;
    });
  }

  const term = filter.trim().toLowerCase();
  const results = term
    ? [...STANDALONE.filter(visible).map((item) => ({ item, group: "" })), ...groups.flatMap((group) => group.items.map((item) => ({ item, group: group.label })))].filter(
        ({ item, group }) => item.label.toLowerCase().includes(term) || group.toLowerCase().includes(term) || item.section?.toLowerCase().includes(term)
      )
    : [];

  return (
    <nav aria-label="Admin" className="p-4">
      <div className="relative mb-3">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-inverse/40" />
        <input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Find a page…"
          aria-label="Find a page"
          className="w-full rounded-card border border-white/10 bg-white/5 py-1.5 pl-8 pr-3 text-sm text-text-inverse placeholder:text-text-inverse/40 focus:border-white/30 focus:outline-none"
        />
      </div>

      {term ? (
        <ul className="space-y-1">
          {results.length === 0 && <li className="px-3 py-2 text-sm text-text-inverse/50">No page matches.</li>}
          {results.map(({ item, group }) => (
            <li key={`${group}:${item.href}`} onClick={() => setFilter("")}>
              <NavLink item={item} pathname={pathname} hint={group} />
            </li>
          ))}
        </ul>
      ) : (
        <>
          <ul className="space-y-1">
            {STANDALONE.filter(visible).map((item) => (
              <li key={item.href}>
                <NavLink item={item} pathname={pathname} />
              </li>
            ))}
          </ul>

          <ul className="mt-2 space-y-1">
            {groups.map((group) => {
              const GroupIcon = group.icon;
              const open = openGroups.has(group.key);
              const groupActive = group.items.some((item) => isActive(pathname, item));

              return (
                <li key={group.key}>
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.key)}
                    aria-expanded={open}
                    className={`flex w-full items-center gap-3 rounded-card px-3 py-2 text-sm font-medium transition-colors ${
                      groupActive && !open
                        ? "bg-white/10 text-text-inverse"
                        : "text-text-inverse/80 hover:bg-white/10 hover:text-text-inverse"
                    }`}
                  >
                    <GroupIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
                    <span className="flex-1 text-left">{group.label}</span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
                    />
                  </button>

                  {open && (
                    <ul className="mt-1 space-y-1 border-l border-white/10 pl-4">
                      {group.items.map((item, index) => {
                        // Section labels only when the group has more than one section among the visible items.
                        const showSection = item.section && group.items.some((other, otherIndex) => otherIndex !== index && other.section && other.section !== item.section);
                        return (
                          <li key={item.href}>
                            {showSection && (
                              <p className={`px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-text-inverse/40 ${index > 0 ? "pt-2" : ""}`}>
                                {item.section}
                              </p>
                            )}
                            <NavLink item={item} pathname={pathname} />
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>

          <ul className="mt-2 space-y-1 border-t border-white/10 pt-2">
            {TRAILING.filter(visible).map((item) => (
              <li key={item.href}>
                <NavLink item={item} pathname={pathname} />
              </li>
            ))}
          </ul>
        </>
      )}
    </nav>
  );
}
