import type { Metadata } from "next";
import { createAdminClient } from "@/lib/db/server";
import { getBillingSettings } from "@/lib/admin/billing-settings";
import { sanitizePlacements } from "@/lib/letters";
import { requestForToken } from "@/lib/esign";
import LetterSheet from "@/components/letters/letter-sheet";
import PublicSigner from "@/components/esign/public-signer";

export const metadata: Metadata = { title: "Sign a letter", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <p className="font-display text-2xl font-semibold text-ink-900">{title}</p>
      <p className="mt-3 text-sm text-text-primary/70">{text}</p>
    </div>
  );
}

export default async function SignPage({ params }: { params: { token: string } }) {
  const request = await requestForToken(params.token);
  if (!request) return <Notice title="This link isn't active" text="It may have expired or been replaced by a newer link. Ask the sender to send it again." />;
  if (request.status === "signed") return <Notice title="Already signed" text={`This letter was signed on ${new Date(request.signed_at ?? "").toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST.`} />;
  if (request.status === "declined") return <Notice title="Declined" text="You declined to sign this letter. Contact the sender if that was a mistake." />;

  const [{ data: letter }, settings] = await Promise.all([
    createAdminClient().from("letters").select("title, reference, letter_date, recipient, subject, body, show_letterhead, placements").eq("id", request.letter_id).maybeSingle(),
    getBillingSettings(),
  ]);
  if (!letter) return <Notice title="Letter not available" text="This letter has been removed. Contact the sender." />;

  return (
    <div className="min-h-screen bg-canvas-warm">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <p className="font-display text-lg font-semibold text-ink-900">LYNVO · e-signature</p>
          <p className="text-xs text-text-primary/60">For {request.signer_name}</p>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[1fr_22rem]">
        <section aria-label="Letter" className="min-w-0">
          <p className="mb-2 text-sm text-text-primary/70">Read the letter, then sign on the right{" "}<span className="lg:hidden">(below)</span>.</p>
          <div className="overflow-x-auto rounded-card">
            <div className="mx-auto w-fit shadow-md">
              <LetterSheet
                letter={{
                  title: String(letter.title),
                  reference: (letter.reference as string | null) ?? null,
                  letter_date: String(letter.letter_date),
                  recipient: (letter.recipient as string | null) ?? null,
                  subject: (letter.subject as string | null) ?? null,
                  body: String(letter.body ?? ""),
                  show_letterhead: letter.show_letterhead !== false && letter.show_letterhead !== 0,
                }}
                settings={settings}
                placements={sanitizePlacements(letter.placements)}
              />
            </div>
          </div>
        </section>
        <aside className="lg:sticky lg:top-4 lg:self-start">
          <PublicSigner token={params.token} signerName={request.signer_name} />
        </aside>
      </div>
    </div>
  );
}
