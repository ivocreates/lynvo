import "server-only";

import { cache } from "react";
import { createAdminClient } from "@/lib/db/server";
import { getPermissions, type Profile } from "@/lib/auth";
import { ROLE_RANK } from "@/lib/roles";
import { mailboxesFor } from "@/lib/mail";
import { todayIso } from "@/lib/admin/billing";
import { OPEN_STATUSES } from "@/lib/crm";
import type { Access, BadgeKey } from "@/lib/nav";

/** Who can see what, plus the counts shown next to Mail, WhatsApp and Call mode. One set of queries per request. */
export const getNavContext = cache(async (profile: Profile) => {
  const permissions = await getPermissions(profile);
  const hasConsole = ROLE_RANK[profile.role] >= ROLE_RANK.editor || permissions.some((permission) => permission !== "billing.draft");
  const access: Access = { role: profile.role, permissions, console: hasConsole };
  const crm = permissions.includes("crm");
  const db = createAdminClient();

  const [boxes, whatsapp, followups] = await Promise.all([
    mailboxesFor(profile).catch(() => []),
    permissions.includes("whatsapp") ? db.from("wa_contacts").select("id", { count: "exact", head: true }).gt("unread", 0) : Promise.resolve({ count: 0 }),
    crm
      ? db
          .from("crm_leads")
          .select("id", { count: "exact", head: true })
          .in("status", OPEN_STATUSES)
          .is("archived_at", null)
          .lte("next_follow_up", todayIso())
          .or(`owner_id.eq.${profile.id},owner_id.is.null`)
      : Promise.resolve({ count: 0 }),
  ]);

  const badges: Partial<Record<BadgeKey, number>> = {
    mail: boxes.reduce((sum, box) => sum + box.unread, 0),
    whatsapp: (whatsapp as { count: number | null }).count ?? 0,
    followups: (followups as { count: number | null }).count ?? 0,
  };
  return { access, badges };
});
