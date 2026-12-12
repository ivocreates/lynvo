import Link from "next/link";
import type { ReactNode } from "react";
import type { Profile } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/roles";
import { signOut } from "@/app/admin/actions";
import { getNavContext } from "@/lib/nav-server";
import { getWorkspace } from "@/lib/workspace";
import MobileShell from "@/components/layout/mobile-shell";
import BottomNav from "@/components/layout/bottom-nav";
import InstallPrompt from "@/components/layout/install-prompt";
import AppSidebar from "@/components/layout/app-sidebar";
import CommandPalette from "@/components/layout/command-palette";

/**
 * The frame around every LYNVO OS and team-workspace page: the same menu,
 * search (Ctrl+K) and phone tab bar in both, so nothing moves when you go
 * from the dashboard to Mail and back.
 */
export default async function AppShell({ profile, homeHref, children }: { profile: Profile; homeHref: "/admin" | "/staff"; children: ReactNode }) {
  const [{ access, badges }, { workspace, jobRole }] = await Promise.all([getNavContext(profile), getWorkspace(profile)]);
  const name = profile.display_name && !profile.display_name.includes("@") ? profile.display_name : profile.email;
  const roleLabel = jobRole?.label ?? ROLE_LABELS[profile.role];
  const initials = name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  const home = access.console ? homeHref : "/staff";

  const account = (
    <div className="flex items-center gap-3">
      <Link href="/staff/profile" className="flex min-w-0 flex-1 items-center gap-3 rounded-card p-1 hover:bg-white/10" title="My profile">
        {profile.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={profile.avatar_url} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
        ) : (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xs font-semibold text-text-inverse">{initials}</span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-sm text-text-inverse">{name}</span>
          <span className="block truncate text-[11px] text-text-inverse/50">{roleLabel}</span>
        </span>
      </Link>
      <form action={signOut}>
        <button type="submit" className="rounded-card border border-white/20 px-2.5 py-1.5 text-xs text-text-inverse/80 hover:bg-white/10" title="Sign out">
          Sign out
        </button>
      </form>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas-warm">
      <aside className="hidden w-64 shrink-0 flex-col bg-ink-900 md:sticky md:top-0 md:flex md:h-screen">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <Link href={home} className="font-display text-lg font-semibold text-text-inverse">
            LYNVO <span className="text-xs font-normal tracking-[0.2em] text-text-inverse/50">OS</span>
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto">
          <AppSidebar access={access} badges={badges} />
        </div>
        <div className="border-t border-white/10 p-3">{account}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <MobileShell title="LYNVO OS" homeHref={home} stamp={roleLabel.toUpperCase()} nav={<AppSidebar access={access} badges={badges} />} footer={account} />
        <main className="min-w-0 flex-1 p-4 pb-24 sm:p-6 sm:pb-24 md:pb-6 lg:p-10">
          <InstallPrompt />
          {children}
        </main>
        <BottomNav role={profile.role} permissions={access.permissions} workspace={workspace} console={homeHref === "/admin"} />
      </div>
      <CommandPalette access={access} />
    </div>
  );
}
