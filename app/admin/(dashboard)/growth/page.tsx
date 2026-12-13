import Link from "next/link";
import { CheckCircle2, CircleDashed, ExternalLink, FileSpreadsheet, MailPlus, MapPinned, MessageCircle, Clapperboard, PhoneCall } from "lucide-react";
import { can, getCurrentProfile, hasRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/db/server";
import { connections } from "@/lib/growth/config";
import { GrowthHeader } from "@/components/growth/growth-nav";

export const metadata = { title: "Growth & automation" };

const TOOLS = [
  { href: "/admin/growth/finder", icon: MapPinned, title: "Lead finder", body: "Pick a city and a business type. Get names, phones and websites from the map, check each website for problems we can fix, and add the best ones to the call list." },
  { href: "/admin/growth/prospects", icon: MailPlus, title: "Prospects & email sequences", body: "Research a lead's website for buying signals (no HTTPS, slow, no booking…), find the decision maker and a verified email, then send a short series of personal emails that stops when they reply." },
  { href: "/admin/growth/lists", icon: FileSpreadsheet, title: "Call lists (Excel)", body: "Upload an Excel or CSV sheet, give it to someone, and they mark each row: no answer, interested, call back, not interested. Good ones become CRM leads in one click." },
  { href: "/admin/growth/whatsapp", icon: MessageCircle, title: "WhatsApp inbox", body: "One shared WhatsApp Business number for the team. The AI answers questions 24/7 from our services and FAQs, creates the lead, and hands over to a person." },
  { href: "/admin/growth/social", icon: Clapperboard, title: "Social studio", body: "AI writes the post, makes the picture and a 15-second reel with voice-over, then publishes to Facebook, Instagram and Telegram, now or on a schedule." },
  { href: "/admin/growth/phone", icon: PhoneCall, title: "Phone & IVR", body: "“Press 1 for a new project…”: a phone menu, an AI receptionist that takes the enquiry, voicemail that's transcribed into the CRM, and click-to-call." },
];

/** Free tools worth using alongside LYNVO OS. Links only: nothing here is connected. */
const FREE_TOOLS: { group: string; items: { name: string; url: string; use: string }[] }[] = [
  {
    group: "Design & video",
    items: [
      { name: "Canva (free plan)", url: "https://www.canva.com", use: "Quick social graphics, templates and resizing." },
      { name: "CapCut (desktop / mobile)", url: "https://www.capcut.com", use: "Editing reels: captions, cuts, music. Check the music licence before posting for a client." },
      { name: "DaVinci Resolve", url: "https://www.blackmagicdesign.com/products/davinciresolve", use: "Professional video editing and colour, free version." },
      { name: "Figma (free plan)", url: "https://www.figma.com", use: "Website and UI design with clients commenting." },
      { name: "Pexels / Unsplash", url: "https://www.pexels.com", use: "Free stock photos and videos for posts and websites." },
    ],
  },
  {
    group: "Social media & reputation",
    items: [
      { name: "Meta Business Suite", url: "https://business.facebook.com", use: "Free scheduler and inbox for Facebook and Instagram, plus insights." },
      { name: "Google Business Profile", url: "https://business.google.com", use: "Free listing on Maps; the biggest source of local enquiries. Post weekly." },
      { name: "LinkedIn company page", url: "https://www.linkedin.com/company/setup/new/", use: "Partners post from personal profiles and reshare to the page." },
      { name: "YouTube Studio", url: "https://studio.youtube.com", use: "Upload the reels made here as Shorts (download the MP4)." },
    ],
  },
  {
    group: "Leads & outreach",
    items: [
      { name: "Apollo.io (free plan)", url: "https://www.apollo.io", use: "Finding decision-makers' work emails for overseas outreach (limited monthly credits)." },
      { name: "Hunter.io (free plan)", url: "https://hunter.io", use: "Find and verify an email for a company domain (small free monthly quota)." },
      { name: "IndiaMART / JustDial", url: "https://seller.indiamart.com", use: "Business directories: research lists, paste them into the AI assistant." },
      { name: "Clutch / GoodFirms", url: "https://clutch.co", use: "Free agency profiles: overseas clients search here." },
    ],
  },
  {
    group: "Team & productivity",
    items: [
      { name: "Cal.com", url: "https://cal.com", use: "Free booking link for discovery calls; send it in WhatsApp replies." },
      { name: "Google Meet / Zoom free", url: "https://meet.google.com", use: "Client calls." },
      { name: "Tally forms", url: "https://tally.so", use: "Unlimited free forms for client briefs and questionnaires." },
      { name: "Bitwarden", url: "https://bitwarden.com", use: "Password manager with a free plan, for client logins. Never share passwords on WhatsApp." },
      { name: "n8n (self-hosted)", url: "https://n8n.io", use: "Free automation (Zapier alternative) if you later need integrations not built in here." },
    ],
  },
];

export default async function GrowthHub() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login?as=team");
  if (!(await Promise.all((["social", "whatsapp", "prospecting", "phone", "call_lists", "crm", "website"] as const).map((key) => can(profile, key)))).some(Boolean)) redirect("/admin?denied=1");

  const db = createAdminClient();
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [chats, unread, scheduled, published, finderLeads, calls] = await Promise.all([
    db.from("wa_contacts").select("id", { count: "exact", head: true }).gte("last_message_at", weekAgo),
    db.from("wa_contacts").select("id", { count: "exact", head: true }).gt("unread", 0),
    db.from("social_posts").select("id", { count: "exact", head: true }).eq("status", "scheduled"),
    db.from("social_posts").select("id", { count: "exact", head: true }).in("status", ["published", "partial"]).gte("published_at", weekAgo),
    db.from("crm_leads").select("id", { count: "exact", head: true }).eq("source", "lead_finder").gte("created_at", weekAgo),
    db.from("voice_sessions").select("id", { count: "exact", head: true }).gte("created_at", weekAgo),
  ]);
  const stats = [
    { label: "WhatsApp chats this week", value: chats.count ?? 0, note: `${unread.count ?? 0} unread` },
    { label: "Leads found this week", value: finderLeads.count ?? 0, note: "from the lead finder" },
    { label: "Posts published this week", value: published.count ?? 0, note: `${scheduled.count ?? 0} scheduled` },
    { label: "Calls handled by the IVR", value: calls.count ?? 0, note: "this week" },
  ];
  const list = await connections();

  return (
    <div className="mx-auto max-w-5xl">
      <GrowthHeader
        active="hub"
        title="Growth & automation"
        description="Free and low-cost tools built into LYNVO OS: find leads, answer WhatsApp automatically, publish social posts made with AI, and run a phone menu. Everything lands in the CRM."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-card border border-border bg-surface p-4">
            <p className="text-2xl font-semibold text-ink-900">{stat.value}</p>
            <p className="text-xs text-text-primary/70">{stat.label}</p>
            <p className="mt-1 text-[11px] text-text-primary/50">{stat.note}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {TOOLS.map((tool) => (
          <Link key={tool.href} href={tool.href} className="group rounded-card border border-border bg-surface p-4 hover:border-brand-700/50">
            <tool.icon aria-hidden className="h-5 w-5 text-brand-700" />
            <p className="mt-2 font-medium text-ink-900 group-hover:text-brand-700">{tool.title}</p>
            <p className="mt-1 text-sm text-text-primary/70">{tool.body}</p>
          </Link>
        ))}
      </div>

      <h2 className="mt-10 font-display text-lg font-semibold text-ink-900">Connections</h2>
      <p className="mt-1 text-sm text-text-primary/70">
        {hasRole(profile, "admin") ? (
          <>
            Set each one up in{" "}
            <Link href="/admin/growth/connections" className="font-medium text-brand-700 underline">
              Connections
            </Link>
            : step-by-step, with links, and keys pasted straight into LYNVO OS.
          </>
        ) : (
          "An admin sets these up in Connections."
        )}
      </p>
      <ul className="mt-3 divide-y divide-border rounded-card border border-border bg-surface">
        {list.map((entry) => (
          <li key={entry.key} className="flex flex-wrap items-start gap-3 p-3 text-sm">
            {entry.connected ? <CheckCircle2 aria-label="Connected" className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <CircleDashed aria-label="Not connected" className="mt-0.5 h-4 w-4 shrink-0 text-text-primary/40" />}
            <div className="min-w-0 flex-1">
              <p className="font-medium text-ink-900">{entry.name}</p>
              <p className="text-xs text-text-primary/60">{entry.free}</p>
            </div>
            {!entry.connected && entry.needs.length > 0 && <p className="w-full pl-7 text-xs text-text-primary/60 sm:w-auto sm:pl-0">Needs: {entry.needs.map((name) => <code key={name} className="mr-1 rounded bg-canvas-warm px-1">{name}</code>)}</p>}
          </li>
        ))}
      </ul>

      <h2 className="mt-10 font-display text-lg font-semibold text-ink-900">Other free tools for the team</h2>
      <p className="mt-1 text-sm text-text-primary/70">Not connected to LYNVO OS; useful alongside it. Free plans change, so check limits when signing up.</p>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        {FREE_TOOLS.map((group) => (
          <section key={group.group} className="rounded-card border border-border bg-surface p-4">
            <h3 className="text-sm font-semibold text-ink-900">{group.group}</h3>
            <ul className="mt-2 space-y-2">
              {group.items.map((item) => (
                <li key={item.name} className="text-sm">
                  <a href={item.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
                    {item.name} <ExternalLink aria-hidden className="h-3 w-3" />
                  </a>
                  <p className="text-xs text-text-primary/70">{item.use}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
