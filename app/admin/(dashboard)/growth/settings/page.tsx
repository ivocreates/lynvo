import { redirect } from "next/navigation";
import { can, getCurrentProfile, hasRole } from "@/lib/auth";
import { getGrowthConfig } from "@/lib/growth/config";
import { GrowthHeader } from "@/components/growth/growth-nav";
import GrowthSettingsForm from "@/components/growth/settings-form";

export const metadata = { title: "Automation settings" };

export default async function GrowthSettingsPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login?as=team");
  if (!(await Promise.all((["social", "whatsapp", "prospecting", "phone", "call_lists", "crm", "website"] as const).map((key) => can(profile, key)))).some(Boolean)) redirect("/admin?denied=1");
  const config = await getGrowthConfig();
  return (
    <div className="mx-auto max-w-3xl">
      <GrowthHeader active="settings" title="Automation settings" description="What the WhatsApp assistant says, the phone menu, and the brand voice the AI writes in. Admins can change these." />
      <GrowthSettingsForm initial={config} canEdit={hasRole(profile, "admin")} />
    </div>
  );
}
