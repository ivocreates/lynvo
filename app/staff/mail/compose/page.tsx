import Link from "next/link";
import { requireTeamMember } from "@/lib/auth";
import { mailboxesFor } from "@/lib/mail";
import MailComposer from "@/components/mail/mail-composer";

export const metadata = { title: "New message" };

export default async function ComposePage({ searchParams }: { searchParams: { box?: string; to?: string; subject?: string; body?: string } }) {
  const profile = await requireTeamMember();
  const mailboxes = await mailboxesFor(profile);
  const box = mailboxes.find((entry) => entry.id === searchParams.box) ?? mailboxes[0];

  return (
    <div className="max-w-3xl">
      <Link href={box ? `/staff/mail?box=${box.id}` : "/staff/mail"} className="text-sm text-brand-700">
        ← Mail
      </Link>
      <h1 className="mt-3 font-display text-3xl font-semibold text-ink-900">New message</h1>
      {box ? (
        <div className="mt-6">
          <MailComposer
            mailboxes={mailboxes.map(({ id, address, display_name }) => ({ id, address, display_name }))}
            defaults={{ mailboxId: box.id, to: searchParams.to ?? "", subject: searchParams.subject ?? "", body: searchParams.body ?? "" }}
          />
        </div>
      ) : (
        <p className="mt-6 text-sm text-text-primary/70">You don&apos;t have a mailbox to send from yet.</p>
      )}
    </div>
  );
}
