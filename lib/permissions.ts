/** Client-safe permission constants. Mirrors has_permission() in migration 0028. */

import { ROLE_RANK, type Role } from "@/lib/roles";

export type Permission =
  | "billing.manage"
  | "billing.draft"
  | "clients.manage"
  | "crm"
  | "website"
  | "accounts"
  | "letters"
  | "social"
  | "whatsapp"
  | "prospecting"
  | "call_lists"
  | "phone"
  | "drive";

export type PermissionGroup = "Sales" | "Marketing" | "Money & clients" | "Company";
export const PERMISSION_GROUPS: PermissionGroup[] = ["Sales", "Marketing", "Money & clients", "Company"];

/**
 * One key per module. A person sees a module in the menu (and can open it)
 * only with its key; admins and above hold every key. Example: give a
 * social-media hire just "Social media" and nothing else.
 */
export const PERMISSIONS: { key: Permission; label: string; group: PermissionGroup; description: string }[] = [
  {
    key: "crm",
    label: "Leads & pipeline",
    group: "Sales",
    description: "Lead pipeline, call mode, deals, referrals, website enquiries, research notes and follow-ups.",
  },
  {
    key: "call_lists",
    label: "Call lists (Excel)",
    group: "Sales",
    description: "Upload an Excel or CSV sheet and work through it with status markers (called, interested, follow-up…). Lists can be assigned to one person.",
  },
  {
    key: "whatsapp",
    label: "WhatsApp inbox",
    group: "Sales",
    description: "Business WhatsApp chats, quick replies, tags, assigning chats and template broadcasts.",
  },
  {
    key: "phone",
    label: "Phone & IVR",
    group: "Sales",
    description: "Phone menu, AI receptionist call log and click-to-call.",
  },
  {
    key: "prospecting",
    label: "Prospecting & sequences",
    group: "Marketing",
    description: "Lead finder, buying signals, finding the decision maker and email, and automatic email follow-up sequences.",
  },
  {
    key: "social",
    label: "Social media",
    group: "Marketing",
    description: "Social studio: AI posts, images and reels, scheduling and publishing to Facebook, Instagram and Telegram.",
  },
  {
    key: "website",
    label: "Website content",
    group: "Marketing",
    description: "Pages, services, work, blog, newsletter and settings for lynvo.studio and lynvo.tech.",
  },
  {
    key: "billing.manage",
    label: "Quotes & invoices",
    group: "Money & clients",
    description: "Create, send and edit quotes and invoices, convert quotes, record payments and manage subscriptions.",
  },
  {
    key: "billing.draft",
    label: "Draft quotes",
    group: "Money & clients",
    description: "Prepare quotes from the team workspace for someone with billing access to review and send.",
  },
  {
    key: "clients.manage",
    label: "Client accounts",
    group: "Money & clients",
    description: "Client records, projects, deliverables, reports, portal invites and legal documents.",
  },
  {
    key: "accounts",
    label: "Accounts & tax",
    group: "Money & clients",
    description: "Income and expense ledger, profit & loss, GST and TDS summaries, tax estimates and compliance dates.",
  },
  {
    key: "drive",
    label: "Company Drive",
    group: "Company",
    description: "Browse, upload, download and organise files in the connected company Google Drive.",
  },
  {
    key: "letters",
    label: "Company letters",
    group: "Company",
    description: "Write letters on the LYNVO letterhead (banks, telecom, NOCs) and place the partners' signatures and the company stamp.",
  },
];

export const PERMISSION_KEYS = PERMISSIONS.map((entry) => entry.key);

export const isPermission = (value: string): value is Permission =>
  (PERMISSION_KEYS as string[]).includes(value);

/** Admins and above hold every permission implicitly. */
export const holdsAllPermissions = (role: Role) => ROLE_RANK[role] >= ROLE_RANK.admin;

/** Roles whose permissions an admin can configure. */
export const CONFIGURABLE_ROLES: Role[] = ["junior_partner", "editor", "employee", "intern"];

export function resolvePermissions(
  role: Role,
  roleGrants: Permission[],
  personal: { permission: Permission; allowed: boolean }[]
): Permission[] {
  if (role === "client") return [];
  if (holdsAllPermissions(role)) return [...PERMISSION_KEYS];

  const granted = new Set<Permission>(roleGrants);
  for (const entry of personal) {
    if (entry.allowed) granted.add(entry.permission);
    else granted.delete(entry.permission);
  }
  return PERMISSION_KEYS.filter((key) => granted.has(key));
}
