import { requireTeamMember } from "@/lib/auth";
import AppShell from "@/components/layout/app-shell";

// Per-user pages: always rendered on request.
export const dynamic = "force-dynamic";

export const metadata = {
  title: "Team",
  manifest: "/app.webmanifest",
  appleWebApp: { capable: true, title: "LYNVO", statusBarStyle: "black-translucent" as const },
  icons: { icon: "/favicon.png", apple: "/icons/apple-touch-icon.png" },
};

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireTeamMember();
  return (
    <AppShell profile={profile} homeHref="/staff">
      {children}
    </AppShell>
  );
}
