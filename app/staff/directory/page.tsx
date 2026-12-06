import Link from "next/link";
import { requireTeamMember } from "@/lib/auth";
import { ROLE_LABELS, ROLE_RANK, type Role } from "@/lib/roles";
import { WORKSPACES, type Workspace } from "@/lib/company";
import { createAdminClient, createClient } from "@/lib/db/server";

export const metadata = { title: "Directory" };

type Person = {
  id: string;
  display_name: string | null;
  email: string;
  role: Role;
  title: string | null;
  department: string | null;
  employment_type: string | null;
  phone: string | null;
  job_role: string | null;
  avatar_url: string | null;
};

const LEADERSHIP_ROLES: Role[] = ["super_admin", "admin", "senior_partner", "junior_partner"];

/** Directory grouped by team: leadership first, then each workspace from the job role. */
const GROUPS: { key: string; label: string; description: string }[] = [
  { key: "leadership", label: "Leadership & partners", description: "Designated partners and managers." },
  ...WORKSPACES.filter((workspace) => workspace.value !== "general" && workspace.value !== "operations").map((workspace) => ({
    key: workspace.value,
    label: workspace.label,
    description: "",
  })),
  { key: "operations", label: "Operations", description: "" },
  { key: "general", label: "Everyone else", description: "No job role set yet." },
];

export default async function StaffDirectoryPage({ searchParams }: { searchParams: { team?: string } }) {
  await requireTeamMember();

  const db = createClient();
  const [{ data }, { data: jobRoleRows }, { data: mailboxRows }] = await Promise.all([
    db
      .from("profiles")
      .select("id, display_name, email, role, title, department, employment_type, phone, job_role, avatar_url")
      .eq("is_active", true)
      .neq("role", "client")
      .order("display_name", { ascending: true }),
    db.from("job_roles").select("key, label, workspace"),
    // Everyone's own @lynvo address (personal mailboxes are not secret, their contents are).
    createAdminClient().from("mailboxes").select("owner_id, address").eq("kind", "personal").eq("active", true),
  ]);

  const jobRoles = new Map(((jobRoleRows ?? []) as { key: string; label: string; workspace: Workspace }[]).map((row) => [row.key, row]));
  const lynvoAddress = new Map(((mailboxRows ?? []) as { owner_id: string | null; address: string }[]).map((row) => [row.owner_id, row.address]));
  const people = ((data ?? []) as Person[]).filter((person) => person.role !== "client");

  const groupOf = (person: Person) => {
    const jobRole = person.job_role ? jobRoles.get(person.job_role) : null;
    if (LEADERSHIP_ROLES.includes(person.role) || person.employment_type === "partner" || person.job_role === "partner") return "leadership";
    return jobRole?.workspace ?? "general";
  };

  const grouped = GROUPS.map((group) => ({
    ...group,
    people: people
      .filter((person) => groupOf(person) === group.key)
      .sort((a, b) => ROLE_RANK[b.role] - ROLE_RANK[a.role] || (a.display_name ?? a.email).localeCompare(b.display_name ?? b.email)),
  })).filter((group) => group.people.length > 0);

  const active = grouped.find((group) => group.key === searchParams.team) ?? null;
  const shown = active ? [active] : grouped;

  return (
    <div>
      <p className="section-stamp">TEAM</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-ink-900">Directory</h1>
      <p className="mt-2 text-sm text-text-primary/75">Everyone currently active at LYNVO, by team.</p>

      <nav aria-label="Teams" className="-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <Link
          href="/staff/directory"
          className={`shrink-0 rounded-full border px-4 py-1.5 text-sm ${!active ? "border-ink-900 bg-ink-900 text-text-inverse" : "border-border hover:border-ink-900"}`}
        >
          Everyone · {people.length}
        </Link>
        {grouped.map((group) => (
          <Link
            key={group.key}
            href={`/staff/directory?team=${group.key}`}
            className={`shrink-0 rounded-full border px-4 py-1.5 text-sm ${
              active?.key === group.key ? "border-ink-900 bg-ink-900 text-text-inverse" : "border-border hover:border-ink-900"
            }`}
          >
            {group.label} · {group.people.length}
          </Link>
        ))}
      </nav>

      <div className="mt-8 space-y-10">
        {shown.map((group) => (
          <section key={group.key} aria-labelledby={`team-${group.key}`}>
            <h2 id={`team-${group.key}`} className="font-display text-xl font-semibold text-ink-900">
              {group.label}
            </h2>
            {group.description && <p className="mt-1 text-sm text-text-primary/60">{group.description}</p>}
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {group.people.map((person) => {
                const jobRole = person.job_role ? jobRoles.get(person.job_role)?.label : null;
                const address = lynvoAddress.get(person.id);
                const name = person.display_name && !person.display_name.includes("@") ? person.display_name : person.email.split("@")[0];
                return (
                  <div key={person.id} className="rounded-card border border-border bg-surface p-5">
                    <div className="flex items-start gap-3">
                      {person.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={person.avatar_url} alt="" className="h-12 w-12 shrink-0 rounded-card object-cover" />
                      ) : (
                        <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-card bg-ink-900 font-display text-text-inverse">
                          {name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="font-display text-lg font-semibold text-ink-900">{name}</p>
                        <p className="section-stamp mt-0.5">
                          {[ROLE_LABELS[person.role] ?? person.role, person.employment_type].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                    </div>
                    {(person.title || jobRole) && <p className="mt-3 text-sm text-text-primary/80">{person.title || jobRole}</p>}
                    {person.department && <p className="mt-1 text-xs uppercase tracking-[0.18em] text-brand-700">{person.department}</p>}
                    <div className="mt-3 space-y-1 text-sm">
                      {address && (
                        <a href={`mailto:${address}`} className="block break-all text-brand-700 underline underline-offset-4">
                          {address}
                        </a>
                      )}
                      <a href={`mailto:${person.email}`} className="block break-all text-text-primary/70 underline underline-offset-4">
                        {person.email}
                      </a>
                      {person.phone && (
                        <a href={`tel:${person.phone}`} className="block text-text-primary/70">
                          {person.phone}
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
