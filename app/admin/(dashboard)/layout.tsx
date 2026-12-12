import { requireConsoleAccess } from "@/lib/auth";
import AppShell from "@/components/layout/app-shell";

// Per-user pages: always rendered on request.
export const dynamic = "force-dynamic";

export const metadata = {
  manifest: "/app.webmanifest",
  appleWebApp: { capable: true, title: "LYNVO", statusBarStyle: "black-translucent" as const },
  icons: { icon: "/favicon.png", apple: "/icons/apple-touch-icon.png" },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireConsoleAccess();
  return (
    <AppShell profile={profile} homeHref="/admin">
      {children}
    </AppShell>
  );
}
