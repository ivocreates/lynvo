import { requirePermission } from "@/lib/auth";
import { isConnected } from "@/lib/growth/config";
import { CATEGORIES } from "@/lib/growth/lead-finder";
import { GrowthHeader } from "@/components/growth/growth-nav";
import LeadFinder from "@/components/growth/lead-finder";

export const metadata = { title: "Lead finder" };

export default async function FinderPage() {
  await requirePermission("prospecting");
  return (
    <div className="mx-auto max-w-5xl">
      <GrowthHeader
        active="finder"
        title="Lead finder"
        description="Find local businesses by area and type, check their websites for problems we can fix, and add the best ones to the call list. Businesses without a website, or with an old or broken one, are the best fit."
      />
      <LeadFinder categories={CATEGORIES.map(({ key, label }) => ({ key, label }))} googleConnected={await isConnected("places")} />
    </div>
  );
}
