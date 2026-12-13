import Link from "next/link";

const TABS = [
  { key: "inbox", href: "/admin/growth/whatsapp", label: "Inbox" },
  { key: "broadcasts", href: "/admin/growth/whatsapp/broadcasts", label: "Broadcasts" },
  { key: "quick", href: "/admin/growth/whatsapp/quick-replies", label: "Quick replies" },
] as const;

export default function WhatsAppTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav aria-label="WhatsApp" className="mb-4 flex gap-1 border-b border-border">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={active === tab.key ? "page" : undefined}
          className={`-mb-px border-b-2 px-3 py-2 text-sm ${active === tab.key ? "border-brand-700 font-semibold text-ink-900" : "border-transparent text-text-primary/70 hover:text-ink-900"}`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
