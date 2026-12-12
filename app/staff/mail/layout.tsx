import type { ReactNode } from "react";
import { requireTeamMember } from "@/lib/auth";
import { mailboxesFor } from "@/lib/mail";
import MailFrame from "@/components/mail/mail-frame";

/**
 * Every Mail page shares one frame (folders, mailboxes, compose window, Undo
 * toast), so it stays put while you move between the list and a conversation.
 */
export default async function MailLayout({ children }: { children: ReactNode }) {
  const profile = await requireTeamMember();
  const mailboxes = await mailboxesFor(profile);
  if (mailboxes.length === 0) return children;
  const rail = mailboxes.map((entry) => ({
    id: entry.id,
    address: entry.address,
    display_name: entry.display_name,
    unread: entry.unread,
    mine: entry.kind === "personal" && entry.owner_id === profile.id,
  }));
  return (
    <MailFrame mailboxes={rail} fallbackBox={mailboxes.length > 1 ? "all" : mailboxes[0].id}>
      {children}
    </MailFrame>
  );
}
