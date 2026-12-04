import { createClient } from "@/lib/db/server";
import { requireRole } from "@/lib/auth";
import { WORKSPACES, type JobRole } from "@/lib/company";
import PageHeader from "@/components/admin/page-header";
import Flash from "@/components/admin/flash";
import { saveJobRole } from "./actions";

const FIELD = "mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";
const LABEL = "block text-xs uppercase tracking-[0.18em] text-text-primary/60";

export const metadata = { title: "Job roles" };

function RoleForm({ role }: { role?: JobRole }) {
  const id = role?.key ?? "new";
  return (
    <form action={saveJobRole} className="grid gap-3 sm:grid-cols-[1.2fr_1fr_5rem_7rem_auto] sm:items-end">
      {role && <input type="hidden" name="key" value={role.key} />}
      <div>
        <label htmlFor={`label-${id}`} className={LABEL}>
          Job role
        </label>
        <input id={`label-${id}`} name="label" required minLength={2} maxLength={80} defaultValue={role?.label ?? ""} className={FIELD} placeholder="e.g. Video editor" />
      </div>
      <div>
        <label htmlFor={`ws-${id}`} className={LABEL}>
          Workspace layout
        </label>
        <select id={`ws-${id}`} name="workspace" defaultValue={role?.workspace ?? "general"} className={FIELD}>
          {WORKSPACES.map((workspace) => (
            <option key={workspace.value} value={workspace.value}>
              {workspace.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`order-${id}`} className={LABEL}>
          Order
        </label>
        <input id={`order-${id}`} name="order" type="number" min={0} max={999} defaultValue={role?.order ?? 50} className={FIELD} />
      </div>
      <div>
        <label htmlFor={`active-${id}`} className={LABEL}>
          Status
        </label>
        <select id={`active-${id}`} name="active" defaultValue={role && !role.active ? "0" : "1"} className={FIELD}>
          <option value="1">In use</option>
          <option value="0">Retired</option>
        </select>
      </div>
      <button type="submit" className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900">
        {role ? "Save" : "Add role"}
      </button>
    </form>
  );
}

export default async function JobRolesPage({ searchParams }: { searchParams: { saved?: string; error?: string } }) {
  await requireRole("admin");
  const db = createClient();
  const { data } = await db.from("job_roles").select("*").order("order");
  const roles = (data ?? []) as JobRole[];

  return (
    <div>
      <PageHeader
        stamp="TEAM"
        title="Job roles"
        description="What each person does. The job role picks their workspace layout (marketing sees leads and commission first, designers see design tasks, developers see bugs). It never grants access — use Access & permissions for that."
      />
      <Flash
        success={searchParams.saved ? "Saved." : null}
        error={searchParams.error === "exists" ? "A job role with that name already exists." : searchParams.error ? "Give the role a name." : null}
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {WORKSPACES.map((workspace) => (
          <div key={workspace.value} className="rounded-card border border-border bg-surface p-3 text-xs">
            <p className="font-medium text-ink-900">{workspace.label}</p>
            <p className="mt-1 text-text-primary/60">{workspace.description}</p>
          </div>
        ))}
      </div>

      <section className="rounded-card border border-border bg-surface p-4 sm:p-5">
        <p className="section-stamp mb-3">ADD A JOB ROLE</p>
        <RoleForm />
      </section>

      <ul className="mt-6 space-y-3">
        {roles.map((role) => (
          <li key={role.key} className={`rounded-card border border-border bg-surface p-4 ${role.active ? "" : "opacity-60"}`}>
            <RoleForm role={role} />
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm text-text-primary/70">Assign job roles to people under People &amp; team page → a person → Job role.</p>
    </div>
  );
}
