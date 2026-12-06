import Link from "next/link";
import { createClient } from "@/lib/db/server";
import { requireManager, hasRole, can } from "@/lib/auth";
import { ROLES, STAFF_ROLES, ROLE_LABELS, EMPLOYMENT_TYPES } from "@/lib/roles";
import PageHeader from "@/components/admin/page-header";
import InviteForm from "@/components/admin/invite-form";
import ConfirmSubmit from "@/components/admin/confirm-submit";
import Flash from "@/components/admin/flash";
import TeamWebsiteOverview, { type TeamPerson } from "@/components/team/team-website-overview";
import WebsiteProfileEditor from "@/components/team/website-profile-editor";
import PersonDocuments, { type PersonDocs } from "@/components/team/person-documents";
import { deleteStaff, updateStaffAccess, updateStaffDetails } from "./actions";

const FIELD_CLASS =
  "mt-1 w-full rounded-card border border-border bg-canvas-warm px-2 py-1.5 text-base focus:border-brand-700 focus:outline-none sm:text-sm";
const LABEL_CLASS = "block text-xs uppercase tracking-[0.18em] text-text-primary/60";

const BASE_COLUMNS =
  "id, email, display_name, role, is_active, title, department, phone, employment_type, joined_on, ends_on, manager_id, created_at, avatar_url, bio, skills";
const JOB_COLUMN = ", job_role";
const WEBSITE_COLUMNS = ", show_on_website, website_order, public_title, social_links";

export default async function PeoplePage({ searchParams }: { searchParams: { saved?: string; error?: string } }) {
  const actor = await requireManager();
  const canManageAccess = hasRole(actor, "super_admin");
  const canInvite = hasRole(actor, "admin");
  const canPublish = hasRole(actor, "admin") || (await can(actor, "website"));

  const db = createClient();
  let { data, error: websiteError } = await db.from("profiles").select(BASE_COLUMNS + WEBSITE_COLUMNS + JOB_COLUMN).order("created_at", { ascending: true });
  if (websiteError) ({ data, error: websiteError } = await db.from("profiles").select(BASE_COLUMNS + WEBSITE_COLUMNS).order("created_at", { ascending: true }));
  const { data: jobRoleRows } = await db.from("job_roles").select("key, label").eq("active", true).order("order");
  const jobRoles = (jobRoleRows ?? []) as { key: string; label: string }[];
  // Before migration 0004 the website columns don't exist; still list everyone.
  if (websiteError) ({ data } = await db.from("profiles").select(BASE_COLUMNS).order("created_at", { ascending: true }));

  const people = ((data ?? []) as Record<string, any>[]).filter((person) => person.role !== "client");
  // Documents per person, loaded once for the whole page.
  const [{ data: docRows }, { data: certRows }, { data: requestRows }] = await Promise.all([
    db
      .from("staff_documents")
      .select("id, title, doc_type, status, audience, recipient_id, issue_date, signature_required, recipient_signed_at, acknowledged_at")
      .neq("status", "archived")
      .order("issue_date", { ascending: false }),
    db.from("certificates").select("id, code, cert_type, status, recipient_id, recipient_email, issued_on").order("created_at", { ascending: false }),
    db.from("signature_requests").select("id, letter_id, signer_email, status, created_at, letters(title)").order("created_at", { ascending: false }),
  ]);
  const staffDocs = (docRows ?? []) as (PersonDocs["staff"][number] & { recipient_id: string | null })[];
  const certs = (certRows ?? []) as (PersonDocs["certificates"][number] & { recipient_id: string | null; recipient_email: string | null })[];
  const requests = (requestRows ?? []) as { id: string; letter_id: string; signer_email: string; status: string; created_at: string; letters: { title: string } | null }[];
  const docsFor = (person: Record<string, any>): PersonDocs => {
    const email = String(person.email ?? "").toLowerCase();
    const applies = (audience: string) =>
      audience === "team" || (audience === "employees" && person.role !== "intern") || (audience === "interns" && person.role === "intern");
    return {
      staff: staffDocs.filter((doc) => (doc.audience === "individual" ? doc.recipient_id === person.id : doc.status === "issued" && applies(doc.audience))),
      certificates: certs.filter((cert) => cert.recipient_id === person.id || (email && cert.recipient_email?.toLowerCase() === email)),
      letters: requests
        .filter((request) => request.signer_email?.toLowerCase() === email)
        .map((request) => ({ id: request.id, letter_id: request.letter_id, title: request.letters?.title ?? "Letter", status: request.status, created_at: request.created_at })),
    };
  };

  const managers = people.filter((person) =>
    ["junior_partner", "admin", "senior_partner", "super_admin"].includes(person.role)
  );

  return (
    <div>
      <PageHeader
        stamp="TEAM"
        title="People & team page"
        description="Invite the team, set roles, keep employment details current, and choose who appears on the public team page."
      />
      <Flash
        success={searchParams.saved === "website" ? "Website profile saved." : null}
        error={searchParams.error === "website" ? "Only admins and people with Website access can change the public team page." : null}
      />
      {websiteError ? (
        <p className="mb-6 rounded-card border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
          Website profiles need migration 0004_team_website_profiles.sql (npm run db:migrate:remote).
        </p>
      ) : (
        <TeamWebsiteOverview people={people as TeamPerson[]} canPublish={canPublish} />
      )}

      {canInvite && (
        <p className="mb-6 rounded-card border border-border bg-surface px-4 py-3 text-sm text-text-primary/80">
          Roles set the baseline. To give someone extra modules — e.g. Marketing &amp; sales for your marketing hire, or Quotes &amp;
          invoices for a junior — use{" "}
          <Link href="/admin/access" className="text-brand-700 underline">
            Access &amp; permissions
          </Link>
          .
        </p>
      )}

      {canInvite && <InviteForm actorRole={actor.role} />}

      <div className="space-y-4">
        {people.map((person) => {
          const isSelf = person.id === actor.id;

          return (
            <details key={person.id} id={`person-${person.id}`} className="scroll-mt-20 rounded-card border border-border bg-surface">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                <div className="min-w-0">
                  <p className="font-display font-semibold text-ink-900">
                    {person.display_name ?? person.email}
                    {isSelf && <span className="section-stamp ml-2">YOU</span>}
                  </p>
                  <p className="text-xs text-text-primary/60">{person.email}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs sm:gap-3">
                  {person.title && <span className="text-text-primary/70">{person.title}</span>}
                  {(() => {
                    const count = (({ staff, certificates, letters }) => staff.length + certificates.length + letters.length)(docsFor(person));
                    return count > 0 ? <span className="rounded-card bg-canvas-warm px-2 py-1 font-mono uppercase text-text-primary/70">{count} docs</span> : null;
                  })()}
                  {person.show_on_website && (
                    <span className="rounded-card bg-success/10 px-2 py-1 font-mono uppercase text-success">on website</span>
                  )}
                  <span className="rounded-card bg-brand-700/10 px-2 py-1 font-mono uppercase text-brand-700">
                    {ROLE_LABELS[person.role as keyof typeof ROLE_LABELS] ?? person.role}
                  </span>
                  <span
                    className={`rounded-card px-2 py-1 font-mono uppercase ${
                      person.is_active ? "bg-success/10 text-success" : "bg-border/50 text-text-primary/60"
                    }`}
                  >
                    {person.is_active ? "active" : "inactive"}
                  </span>
                </div>
              </summary>

              <div className="grid gap-6 border-t border-border p-4 sm:p-5 lg:grid-cols-[1.4fr_1fr]">
                <form action={updateStaffDetails} className="grid gap-4 sm:grid-cols-2">
                  <input type="hidden" name="id" value={person.id} />
                  <div>
                    <label htmlFor={`name-${person.id}`} className={LABEL_CLASS}>
                      Display name
                    </label>
                    <input
                      id={`name-${person.id}`}
                      name="display_name"
                      defaultValue={person.display_name ?? ""}
                      className={FIELD_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor={`title-${person.id}`} className={LABEL_CLASS}>
                      Job title
                    </label>
                    <input
                      id={`title-${person.id}`}
                      name="title"
                      defaultValue={person.title ?? ""}
                      className={FIELD_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor={`dept-${person.id}`} className={LABEL_CLASS}>
                      Department
                    </label>
                    <input
                      id={`dept-${person.id}`}
                      name="department"
                      defaultValue={person.department ?? ""}
                      className={FIELD_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor={`phone-${person.id}`} className={LABEL_CLASS}>
                      Phone
                    </label>
                    <input
                      id={`phone-${person.id}`}
                      name="phone"
                      defaultValue={person.phone ?? ""}
                      className={FIELD_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor={`emp-${person.id}`} className={LABEL_CLASS}>
                      Employment type
                    </label>
                    <select
                      id={`emp-${person.id}`}
                      name="employment_type"
                      defaultValue={person.employment_type ?? ""}
                      className={FIELD_CLASS}
                    >
                      <option value="">Not set</option>
                      {EMPLOYMENT_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`job-${person.id}`} className={LABEL_CLASS}>
                      Job role
                    </label>
                    <select id={`job-${person.id}`} name="job_role" defaultValue={person.job_role ?? ""} className={FIELD_CLASS}>
                      <option value="">Not set (general workspace)</option>
                      {jobRoles.map((jobRole) => (
                        <option key={jobRole.key} value={jobRole.key}>
                          {jobRole.label}
                        </option>
                      ))}
                    </select>
                    <Link href="/admin/job-roles" className="mt-1 inline-block text-xs text-brand-700 underline">
                      Edit job roles
                    </Link>
                  </div>
                  <div>
                    <label htmlFor={`manager-${person.id}`} className={LABEL_CLASS}>
                      Reports to
                    </label>
                    <select
                      id={`manager-${person.id}`}
                      name="manager_id"
                      defaultValue={person.manager_id ?? ""}
                      className={FIELD_CLASS}
                    >
                      <option value="">Nobody</option>
                      {managers
                        .filter((manager) => manager.id !== person.id)
                        .map((manager) => (
                          <option key={manager.id} value={manager.id}>
                            {manager.display_name ?? manager.email}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`joined-${person.id}`} className={LABEL_CLASS}>
                      Joined on
                    </label>
                    <input
                      id={`joined-${person.id}`}
                      name="joined_on"
                      type="date"
                      defaultValue={person.joined_on ?? ""}
                      className={FIELD_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor={`ends-${person.id}`} className={LABEL_CLASS}>
                      Ends on
                    </label>
                    <input
                      id={`ends-${person.id}`}
                      name="ends_on"
                      type="date"
                      defaultValue={person.ends_on ?? ""}
                      className={FIELD_CLASS}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900"
                    >
                      Save details
                    </button>
                  </div>
                </form>

                <div className="rounded-card border border-border bg-canvas-warm p-4">
                  <p className="section-stamp">Access</p>
                  {!canManageAccess ? (
                    <p className="mt-3 text-xs text-text-primary/60">
                      Only a super admin can change roles or activation.
                    </p>
                  ) : isSelf ? (
                    <p className="mt-3 text-xs text-text-primary/60">
                      You cannot change your own role or activation.
                    </p>
                  ) : (
                    <form action={updateStaffAccess} className="mt-3 space-y-3">
                      <input type="hidden" name="id" value={person.id} />
                      <div>
                        <label htmlFor={`role-${person.id}`} className={LABEL_CLASS}>
                          Role
                        </label>
                        <select
                          id={`role-${person.id}`}
                          name="role"
                          defaultValue={person.role}
                          className={FIELD_CLASS}
                        >
                          {STAFF_ROLES.map((role) => (
                            <option key={role} value={role}>
                              {ROLE_LABELS[role]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <label className="flex items-center gap-2 text-sm text-text-primary/80">
                        <input
                          name="is_active"
                          type="checkbox"
                          defaultChecked={person.is_active}
                          className="h-4 w-4 rounded border-border accent-brand-700"
                        />
                        Active
                      </label>
                      <button
                        type="submit"
                        className="rounded-card border border-border bg-surface px-4 py-2 text-sm hover:bg-canvas-warm"
                      >
                        Update access
                      </button>
                    </form>
                  )}

                  {canManageAccess && !isSelf && (
                    <form action={deleteStaff} className="mt-4 border-t border-border pt-4">
                      <input type="hidden" name="id" value={person.id} />
                      <ConfirmSubmit
                        message={`Remove ${person.display_name ?? person.email}? Their sign-in account and profile will be deleted.`}
                        label="Remove person"
                        className="rounded-card border border-error/40 px-4 py-2 text-sm text-error hover:bg-error/5"
                      />
                    </form>
                  )}
                </div>
              </div>

              <PersonDocuments personId={person.id} name={person.display_name ?? person.email} docs={docsFor(person)} />

              {canPublish && !websiteError && <WebsiteProfileEditor person={person as TeamPerson} />}
            </details>
          );
        })}
      </div>

      <p className="mt-4 text-xs text-text-primary/60">
        New accounts are created inactive by default. The database also refuses to remove the last
        active super admin. Employees and interns sign in at <code>/staff</code>, not the CMS.
      </p>
    </div>
  );
}
