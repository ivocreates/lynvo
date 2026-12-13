import { requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { GrowthHeader } from "@/components/growth/growth-nav";
import WhatsAppTabs from "@/components/growth/whatsapp-tabs";
import QuickReplies from "@/components/growth/quick-replies";

export const metadata = { title: "WhatsApp quick replies" };

export default async function QuickRepliesPage() {
  await requirePermission("whatsapp");
  const { data } = await createAdminClient().from("wa_quick_replies").select("id, shortcut, title, body").order("shortcut");
  return (
    <div className="mx-auto max-w-4xl">
      <GrowthHeader active="whatsapp" title="Quick replies" description="Saved answers the whole team can use: type / in a chat to insert one. {{first_name}} and {{name}} are filled in with the customer's name." />
      <WhatsAppTabs active="quick" />
      <QuickReplies replies={(data ?? []) as { id: string; shortcut: string; title: string; body: string }[]} />
    </div>
  );
}
