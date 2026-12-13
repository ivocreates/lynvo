import Link from "next/link";

const LINKS = [
  { key: "hub", href: "/admin/growth", label: "Overview" },
  { key: "finder", href: "/admin/growth/finder", label: "Lead finder" },
  { key: "prospects", href: "/admin/growth/prospects", label: "Prospects & sequences" },
  { key: "lists", href: "/admin/growth/lists", label: "Call lists" },
  { key: "whatsapp", href: "/admin/growth/whatsapp", label: "WhatsApp" },
  { key: "autopilot", href: "/admin/growth/autopilot", label: "AI autopilot" },
  { key: "social", href: "/admin/growth/social", label: "Social studio" },
  { key: "phone", href: "/admin/growth/phone", label: "Phone & IVR" },
  { key: "settings", href: "/admin/growth/settings", label: "Automation settings" },
  { key: "connections", href: "/admin/growth/connections", label: "Connections" },
] as const;

export type GrowthTab = (typeof LINKS)[number]["key"];

export default function GrowthNav({ active }: { active: GrowthTab }) {
  return (
    <nav aria-label="Growth tools" className="-mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-border px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
      {LINKS.map((link) => (
        <Link
          key={link.key}
          href={link.href}
          aria-current={link.key === active ? "page" : undefined}
          className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium ${
            link.key === active ? "border-brand-700 text-ink-900" : "border-transparent text-text-primary/60 hover:text-ink-900"
          }`}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

export function GrowthHeader({ title, description, active }: { title: string; description: string; active: GrowthTab }) {
  return (
    <>
      <p className="section-stamp">GROWTH & AUTOMATION</p>
      <h1 className="mt-2 font-display text-2xl font-semibold text-ink-900">{title}</h1>
      <p className="mt-1 max-w-3xl text-sm text-text-primary/70">{description}</p>
      <div className="mt-4">
        <GrowthNav active={active} />
      </div>
    </>
  );
}
