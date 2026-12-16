/**
 * The one navigation model for LYNVO OS and the team workspace: the sidebar,
 * the Ctrl+K command palette and the quick-action strips all read from here,
 * so a page appears in the same place everywhere. Client-safe.
 */

import {
  Award,
  BadgeIndianRupee,
  BarChart3,
  BookOpen,
  BookText,
  Boxes,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  Clapperboard,
  Contact,
  Cpu,
  FileSignature,
  FileText,
  FolderKanban,
  FolderLock,
  Gift,
  HardDrive,
  FileSpreadsheet,
  MailPlus,
  PlugZap,
  Radio,
  MessageSquareText,
  Globe,
  Handshake,
  HelpCircle,
  Image as ImageIcon,
  Inbox,
  KanbanSquare,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  Link2,
  ListChecks,
  Mail,
  MapPinned,
  Megaphone,
  MessageCircle,
  Package,
  PenSquare,
  Phone,
  PhoneCall,
  ReceiptText,
  Repeat,
  Rocket,
  Scale,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Stamp,
  Star,
  Target,
  UserCog,
  UserPlus,
  Users,
  Voicemail,
  Wallet,
  Wrench,
  Zap,
  ListTodo,
  Plus,
} from "lucide-react";
import { ROLE_RANK, type Role } from "@/lib/roles";
import type { Permission } from "@/lib/permissions";

export type NavIcon = typeof LayoutDashboard;
export type BadgeKey = "mail" | "whatsapp" | "followups";

export type NavItem = {
  href: string;
  label: string;
  icon: NavIcon;
  minRole?: Role;
  permission?: Permission;
  /** Any of these permissions is enough (instead of `permission`). */
  anyPermission?: Permission[];
  /** Only for people who can open the LYNVO OS console. */
  console?: boolean;
  /** Extra words the command palette matches. */
  keywords?: string;
  badge?: BadgeKey;
  /** Other paths that belong to this entry (edit pages, sub-pages). */
  also?: string[];
};

export type NavGroup = { key: string; label: string; icon: NavIcon; items: NavItem[] };

/** Always visible at the top: what people open many times a day. */
export const PINNED: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, keywords: "home overview lynvo os", console: true },
  { href: "/staff", label: "My home", icon: Star, keywords: "workspace today" },
  { href: "/staff/mail", label: "Mail", icon: Mail, badge: "mail", keywords: "email inbox gmail" },
  { href: "/admin/growth/whatsapp", label: "WhatsApp", icon: MessageCircle, permission: "whatsapp", badge: "whatsapp", keywords: "chat messages" },
  { href: "/staff/calendar", label: "Calendar", icon: CalendarDays, keywords: "meetings schedule" },
  { href: "/staff/tasks", label: "My week", icon: ListChecks, keywords: "tasks todo" },
  { href: "/admin/crm/list", label: "My call list", icon: ListTodo, permission: "crm", badge: "followups", keywords: "calls follow-ups leads markers on hold deal done" },
];

export const GROUPS: NavGroup[] = [
  {
    key: "sales",
    label: "Sales & CRM",
    icon: Megaphone,
    items: [
      { href: "/admin/crm/today", label: "Call mode (one at a time)", icon: Zap, permission: "crm", keywords: "calls follow-ups dial" },
      { href: "/admin/crm", label: "Pipeline", icon: KanbanSquare, permission: "crm", keywords: "board stages" },
      { href: "/admin/crm/leads", label: "Leads", icon: PhoneCall, permission: "crm", keywords: "prospects" },
      { href: "/admin/growth/lists", label: "Call lists (Excel)", icon: FileSpreadsheet, permission: "call_lists", keywords: "excel sheet upload markers calling csv" },
      { href: "/admin/crm/deals", label: "Deals & projects", icon: Handshake, permission: "crm", keywords: "won commission" },
      { href: "/admin/contacts", label: "Website enquiries", icon: Inbox, permission: "crm", keywords: "contact form" },
      { href: "/admin/crm/referrals", label: "Referrals", icon: Gift, permission: "crm" },
      { href: "/admin/crm/calls", label: "Phone log", icon: Phone, permission: "crm", keywords: "call history recordings" },
      { href: "/admin/crm/assistant", label: "AI assistant", icon: Sparkles, permission: "crm", keywords: "import paste ai" },
      { href: "/admin/crm/playbook", label: "Playbook & scripts", icon: BookOpen, permission: "crm", keywords: "pitch templates" },
      { href: "/admin/crm/data", label: "Lead data & duplicates", icon: Layers, minRole: "admin", keywords: "dedupe merge export delete clean import excel" },
    ],
  },
  {
    key: "growth",
    label: "Growth & marketing",
    icon: Rocket,
    items: [
      { href: "/admin/growth/finder", label: "Lead finder", icon: MapPinned, permission: "prospecting", keywords: "maps search businesses" },
      { href: "/admin/growth/prospects", label: "Prospects & email sequences", icon: MailPlus, permission: "prospecting", keywords: "sellbird research signals decision maker cold email follow up" },
      { href: "/admin/growth/whatsapp/broadcasts", label: "WhatsApp broadcasts", icon: Radio, permission: "whatsapp", keywords: "bulk template campaign" },
      { href: "/admin/growth/whatsapp/quick-replies", label: "WhatsApp quick replies", icon: MessageSquareText, permission: "whatsapp", keywords: "canned saved answers" },
      { href: "/admin/growth/autopilot", label: "AI autopilot & approvals", icon: Sparkles, anyPermission: ["social", "website"], keywords: "weekly blog reels posts approve publish medium dev.to automation" },
      { href: "/admin/growth/social", label: "Social studio", icon: Clapperboard, permission: "social", keywords: "instagram facebook post reel" },
      { href: "/admin/subscribers", label: "Newsletter & subscribers", icon: Send, permission: "website", keywords: "updates email list" },
      { href: "/admin/growth/phone", label: "Phone menu & AI receptionist", icon: Voicemail, anyPermission: ["phone", "crm"], keywords: "ivr twilio" },
      { href: "/admin/growth/connections", label: "Connections", icon: PlugZap, minRole: "admin", keywords: "meta whatsapp facebook instagram telegram twilio google drive api keys setup connect" },
      { href: "/admin/growth", label: "Growth overview", icon: Rocket, minRole: "admin", keywords: "integrations free tools" },
      { href: "/admin/growth/settings", label: "Automation settings", icon: SlidersHorizontal, anyPermission: ["whatsapp", "phone", "social"], keywords: "whatsapp bot ivr brand voice" },
    ],
  },
  {
    key: "clients",
    label: "Clients & billing",
    icon: Building2,
    items: [
      { href: "/admin/clients", label: "Client accounts", icon: Building2, permission: "clients.manage", keywords: "customers projects" },
      { href: "/admin/legal", label: "Client agreements", icon: Scale, permission: "clients.manage", keywords: "contracts nda" },
      { href: "/admin/billing", label: "Quotes & invoices", icon: ReceiptText, permission: "billing.manage", keywords: "bill estimate" },
      { href: "/staff/quotes", label: "My quote drafts", icon: ReceiptText, permission: "billing.draft" },
      { href: "/admin/billing/payments", label: "Payments", icon: Wallet, permission: "billing.manage", keywords: "received" },
      { href: "/admin/billing/subscriptions", label: "Maintenance & retainers", icon: Repeat, permission: "billing.manage", keywords: "recurring free period amc" },
      { href: "/admin/billing/messages", label: "Payment reminder messages", icon: MessageSquareText, permission: "billing.manage", keywords: "remind dues whatsapp sms email presets overdue" },
      { href: "/admin/billing/catalog", label: "Catalog & packages", icon: Package, permission: "billing.manage", keywords: "pricing services" },
      { href: "/admin/billing/offers", label: "Offers & promo codes", icon: Layers, permission: "billing.manage", keywords: "discount" },
    ],
  },
  {
    key: "accounts",
    label: "Accounts & tax",
    icon: Landmark,
    items: [
      { href: "/admin/accounts", label: "Overview & tax", icon: Landmark, permission: "accounts", keywords: "gst tds profit" },
      { href: "/admin/accounts/ledger", label: "Income & expenses", icon: BookText, permission: "accounts", keywords: "ledger" },
      { href: "/admin/payroll", label: "Team pay", icon: BadgeIndianRupee, permission: "accounts", keywords: "salary payroll" },
      { href: "/admin/accounts/compliance", label: "Compliance calendar", icon: CalendarCheck, permission: "accounts", keywords: "deadlines filing" },
    ],
  },
  {
    key: "website",
    label: "Websites",
    icon: Globe,
    items: [
      { href: "/admin/work", label: "Our work", icon: FolderKanban, permission: "website", also: ["/admin/projects", "/admin/work-categories"], keywords: "portfolio case studies" },
      { href: "/admin/services", label: "Services", icon: Wrench, permission: "website" },
      { href: "/admin/products", label: "Our products", icon: Boxes, permission: "website" },
      { href: "/admin/reviews", label: "Reviews", icon: Star, permission: "website", keywords: "testimonials" },
      { href: "/admin/blog", label: "Blog", icon: FileText, permission: "website", keywords: "articles posts" },
      { href: "/admin/faqs", label: "FAQs", icon: HelpCircle, permission: "website" },
      { href: "/admin/careers", label: "Careers", icon: Briefcase, permission: "website", keywords: "jobs hiring" },
      { href: "/admin/sites", label: "Site copy (studio & tech)", icon: Cpu, permission: "website", keywords: "homepage text" },
      { href: "/admin/team", label: "Team page (non-staff)", icon: Users, permission: "website" },
      { href: "/admin/stats", label: "Statistics", icon: BarChart3, permission: "website" },
      { href: "/admin/social", label: "Social links", icon: Link2, permission: "website" },
      { href: "/admin/media", label: "Media library", icon: ImageIcon, permission: "website", keywords: "images uploads" },
    ],
  },
  {
    key: "docs",
    label: "Documents & files",
    icon: FileSignature,
    items: [
      { href: "/admin/drive", label: "Company Drive", icon: HardDrive, permission: "drive", keywords: "google drive files upload folders storage" },
      { href: "/admin/letters", label: "Company letters", icon: Mail, permission: "letters", keywords: "letterhead noc" },
      { href: "/admin/documents", label: "HR documents", icon: FileSignature, minRole: "junior_partner", keywords: "offer letter contract sign" },
      { href: "/admin/certificates", label: "Certificates", icon: Award, minRole: "junior_partner", keywords: "internship experience" },
      { href: "/admin/documents/settings", label: "Letterhead & signatures", icon: Stamp, minRole: "junior_partner", keywords: "stamp" },
    ],
  },
  {
    key: "team",
    label: "Team",
    icon: Users,
    items: [
      { href: "/staff/team", label: "Team board (weekly)", icon: KanbanSquare, minRole: "junior_partner", keywords: "goals tasks" },
      { href: "/admin/tasks", label: "All tasks", icon: ListChecks, minRole: "junior_partner" },
      { href: "/admin/meetings", label: "Meetings", icon: CalendarClock, minRole: "junior_partner" },
      { href: "/admin/admins", label: "People & team page", icon: ShieldCheck, minRole: "junior_partner", keywords: "staff employees invite" },
      { href: "/staff/directory", label: "Directory", icon: Users, keywords: "colleagues phone" },
    ],
  },
  {
    key: "me",
    label: "My workspace",
    icon: UserCog,
    items: [
      { href: "/staff/goals", label: "My goals", icon: Target },
      { href: "/staff/notes", label: "Notes", icon: FileText },
      { href: "/staff/documents", label: "My documents", icon: FolderLock, keywords: "sign hr" },
      { href: "/staff/pay", label: "My pay", icon: Wallet, keywords: "salary payslip commission" },
      { href: "/staff/profile", label: "My profile", icon: UserCog, keywords: "photo phone signature" },
    ],
  },
  {
    key: "settings",
    label: "Settings",
    icon: Settings,
    items: [
      { href: "/admin/settings", label: "General settings", icon: Settings, minRole: "admin" },
      { href: "/admin/mailboxes", label: "Mailboxes", icon: Inbox, minRole: "admin", keywords: "email addresses access" },
      { href: "/admin/billing/settings", label: "Billing settings", icon: ReceiptText, permission: "billing.manage", keywords: "gst bank address prefix" },
      { href: "/admin/job-roles", label: "Job roles", icon: Contact, minRole: "admin" },
      { href: "/admin/access", label: "Access & permissions", icon: KeyRound, minRole: "admin", keywords: "roles" },
    ],
  },
];

export type QuickAction = { href: string; label: string; icon: NavIcon; permission?: Permission; anyPermission?: Permission[]; minRole?: Role; keywords?: string };

/** "New …" actions for the palette and the quick-action strips. */
export const QUICK_ACTIONS: QuickAction[] = [
  { href: "/staff/mail?compose=1", label: "Write an email", icon: PenSquare, keywords: "compose new mail send" },
  { href: "/admin/crm/leads#add", label: "Add a lead", icon: UserPlus, permission: "crm", keywords: "new prospect" },
  { href: "/admin/crm/today", label: "Start calling", icon: Zap, permission: "crm", keywords: "call mode dial" },
  { href: "/admin/billing/new", label: "New quote or invoice", icon: ReceiptText, permission: "billing.manage", keywords: "bill estimate" },
  { href: "/staff/quotes/new", label: "Draft a quote", icon: ReceiptText, permission: "billing.draft", keywords: "estimate" },
  { href: "/admin/growth/social", label: "Create a social post", icon: Clapperboard, permission: "social", keywords: "instagram facebook reel" },
  { href: "/admin/growth/finder", label: "Find new leads", icon: MapPinned, permission: "prospecting", keywords: "maps search" },
  { href: "/admin/growth/lists", label: "Upload a call list", icon: FileSpreadsheet, permission: "call_lists", keywords: "excel import sheet" },
  { href: "/admin/growth/whatsapp/broadcasts", label: "Send a WhatsApp broadcast", icon: Radio, permission: "whatsapp", keywords: "bulk template" },
  { href: "/admin/drive", label: "Upload to Drive", icon: HardDrive, permission: "drive", keywords: "google drive file" },
  { href: "/staff/tasks", label: "Add a task", icon: Plus, keywords: "todo week" },
  { href: "/staff/calendar", label: "Schedule a meeting", icon: CalendarDays, keywords: "event calendar" },
  { href: "/admin/letters/new", label: "Write a company letter", icon: FileSignature, permission: "letters", keywords: "letterhead" },
  { href: "/admin/tasks", label: "Assign a task", icon: ListChecks, minRole: "junior_partner", keywords: "team todo delegate" },
  { href: "/admin/documents/new", label: "New HR document", icon: FileText, minRole: "junior_partner", keywords: "offer letter contract" },
];

export type Access = { role: Role; permissions: Permission[]; console: boolean };

/** Same rules as the pages' own guards: a link shows only if the page will open. */
export function canSee(item: { minRole?: Role; permission?: Permission; anyPermission?: Permission[]; console?: boolean }, access: Access) {
  if (item.console && !access.console) return false;
  if (item.minRole && ROLE_RANK[access.role] < ROLE_RANK[item.minRole]) return false;
  if (item.permission && !access.permissions.includes(item.permission)) return false;
  if (item.anyPermission && !item.anyPermission.some((permission) => access.permissions.includes(permission))) return false;
  return true;
}

export function visibleNav(access: Access) {
  return {
    pinned: PINNED.filter((item) => canSee(item, access)),
    groups: GROUPS.map((group) => ({ ...group, items: group.items.filter((item) => canSee(item, access)) })).filter((group) => group.items.length > 0),
    actions: QUICK_ACTIONS.filter((action) => canSee(action, access)),
  };
}

const ALL_PATHS = [...PINNED, ...GROUPS.flatMap((group) => group.items)].flatMap((item) => [item.href, ...(item.also ?? [])]);
const matches = (pathname: string, candidate: string) => pathname === candidate || pathname.startsWith(`${candidate}/`);

/** The most specific entry wins, so /admin/crm/leads does not also light up /admin/crm. */
export function isActive(pathname: string, item: Pick<NavItem, "href" | "also">) {
  if (item.href === "/admin" || item.href === "/staff") return pathname === item.href;
  return [item.href, ...(item.also ?? [])].some(
    (href) => matches(pathname, href) && !ALL_PATHS.some((other) => other !== href && other.startsWith(`${href}/`) && matches(pathname, other))
  );
}
