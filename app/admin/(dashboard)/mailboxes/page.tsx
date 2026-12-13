import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { ROLE_LABELS, STAFF_ROLES, type Role } from "@/lib/roles";
import PageHeader from "@/components/admin/page-header";
import Flash from "@/components/admin/flash";
import { MAIL_DOMAINS, canOpen, type Mailbox } from "@/lib/mail";
import { SUPPRESSION_REASONS } from "@/lib/compliance";
import { addMember, addSuppression, removeMember, removeSuppression, saveMailbox, setAllMailboxes, setMailboxActive } from "./actions";

export const metadata = { title: "Mailboxes" };

const FIELD = "mt-1 w-full rounded-card border border-border bg-canvas-warm px-2 py-1.5 text-base focus:border-brand-700 focus:outline-none sm:text-sm";
const LABEL = "block text-xs uppercase tracking-[0.18em] text-text-primary/60";

type Person = { id: string; display_name: string | null; email: string; role: Role; job_role: string | null };

function MailboxForm({ box, people, jobRoles }: { box?: Mailbox; people: Person[]; jobRoles: { key: string; label: string }[] }) {
  const [local, domain] = (box?.address ?? "@lynvo.studio").split("@");
  const key = box?.id ?? "new";
  return (
    <form action={saveMailbox} className="grid gap-4 sm:grid-cols-2">
      {box && <input type="hidden" name="id" value={box.id} />}
      <div>
        <label htmlFor={`local-${key}`} className={LABEL}>
          Address
        </label>
        <div className="mt-1 flex items-center gap-1">
          <input id={`local-${key}`} name="local" required defaultValue={local} placeholder="hello" className={`${FIELD} mt-0`} />
          <span className="text-sm">@</span>
          <select name="domain" defaultValue={domain} aria-label="Domain" className={`${FIELD} mt-0`}>
            {MAIL_DOMAINS.map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor={`name-${key}`} className={LABEL}>
          Sender name
        </label>
        <input id={`name-${key}`} name="display_name" required defaultValue={box?.display_name ?? ""} placeholder="LYNVO Sales" className={FIELD} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`purpose-${key}`} className={LABEL}>
          What it&apos;s for
        </label>
        <input id={`purpose-${key}`} name="purpose" defaultValue={box?.purpose ?? ""} className={FIELD} />
      </div>
      <div>
        <label htmlFor={`kind-${key}`} className={LABEL}>
          Type
        </label>
        <select id={`kind-${key}`} name="kind" defaultValue={box?.kind ?? "shared"} className={FIELD}>
          <option value="shared">Shared (by role)</option>
          <option value="personal">Personal (one person)</option>
        </select>
      </div>
      <div>
        <label htmlFor={`owner-${key}`} className={LABEL}>
          Owner (personal mailboxes)
        </label>
        <select id={`owner-${key}`} name="owner_id" defaultValue={box?.owner_id ?? ""} className={FIELD}>
          <option value="">—</option>
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.display_name ?? person.email}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`minrole-${key}`} className={LABEL}>
          Everyone at or above (shared)
        </label>
        <select id={`minrole-${key}`} name="min_role" defaultValue={box?.min_role ?? ""} className={FIELD}>
          <option value="">Nobody by rank</option>
          {STAFF_ROLES.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`forward-${key}`} className={LABEL}>
          Also forward to (optional)
        </label>
        <input id={`forward-${key}`} name="forward_to" type="email" defaultValue={box?.forward_to ?? ""} placeholder="you@gmail.com" className={FIELD} />
        <p className="mt-1 text-xs text-text-primary/60">Must be a verified destination in Cloudflare Email Routing.</p>
      </div>
      <fieldset className="sm:col-span-2">
        <legend className={LABEL}>Job roles with access (shared)</legend>
        <div className="mt-2 flex flex-wrap gap-3">
          {jobRoles.map((jobRole) => (
            <label key={jobRole.key} className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" name="job_roles" value={jobRole.key} defaultChecked={box?.job_roles.includes(jobRole.key)} className="h-4 w-4 accent-brand-700" />
              {jobRole.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="sm:col-span-2">
        <label htmlFor={`sig-${key}`} className={LABEL}>
          Signature
        </label>
        <textarea id={`sig-${key}`} name="signature" rows={3} defaultValue={box?.signature ?? ""} placeholder={"LYNVO Creative Solutions LLP\nlynvo.studio · +91 …"} className={FIELD} />
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="catch_all" defaultChecked={box?.catch_all} className="h-4 w-4 accent-brand-700" />
        Catch-all: also receives mail sent to addresses that don&apos;t exist
      </label>
      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="branded" defaultChecked={box ? box.branded : false} className="mt-0.5 h-4 w-4 accent-brand-700" />
        <span>
          Send in the LYNVO design
          <span className="block text-xs text-text-primary/60">Logo header, brand colours and a signature block. Recommended for sales, marketing and enquiry mailboxes.</span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="outreach" defaultChecked={box ? box.outreach : false} className="mt-0.5 h-4 w-4 accent-brand-700" />
        <span>
          Outreach rules (sales &amp; marketing)
          <span className="block text-xs text-text-primary/60">
            Adds the company&apos;s postal address, an opt-out link and one-click unsubscribe headers, and refuses to email anyone on the do-not-contact list.
            Required for cold email to the US, UK, EU, Canada and Australia.
          </span>
        </span>
      </label>
      <div className="sm:col-span-2">
        <button type="submit" className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900">
          {box ? "Save mailbox" : "Create mailbox"}
        </button>
      </div>
    </form>
  );
}

export default async function MailboxesPage({ searchParams }: { searchParams: { saved?: string; error?: string; dnc?: string } }) {
  await requireAdmin();
  const db = createAdminClient();
  const [{ data: boxRows }, { data: peopleRows }, { data: memberRows }, { data: jobRoleRows }, { data: counts }, { data: suppressionRows }] = await Promise.all([
    db.from("mailboxes").select("*").order("kind", { ascending: false }).order("address", { ascending: true }),
    db.from("profiles").select("id, display_name, email, role, job_role").eq("is_active", true).neq("role", "client").order("display_name"),
    db.from("mailbox_members").select("mailbox_id, profile_id"),
    db.from("job_roles").select("key, label").eq("active", true).order("order"),
    db.from("mail_messages").select("mailbox_id, folder, read_at").limit(20000),
    db.from("email_suppressions").select("id, email, reason, source, note, created_at").order("created_at", { ascending: false }).limit(500),
  ]);
  const suppressions = (suppressionRows ?? []) as { id: string; email: string; reason: keyof typeof SUPPRESSION_REASONS; source: string | null; note: string | null; created_at: string }[];
  const boxes = (boxRows ?? []) as Mailbox[];
  const people = ((peopleRows ?? []) as Person[]).filter((person) => person.display_name && !person.display_name.includes("@")).concat(
    ((peopleRows ?? []) as Person[]).filter((person) => !person.display_name || person.display_name.includes("@"))
  );
  const members = (memberRows ?? []) as { mailbox_id: string; profile_id: string }[];
  const jobRoles = (jobRoleRows ?? []) as { key: string; label: string }[];
  const stats = new Map<string, { total: number; unread: number }>();
  for (const row of (counts ?? []) as { mailbox_id: string; folder: string; read_at: string | null }[]) {
    const entry = stats.get(row.mailbox_id) ?? { total: 0, unread: 0 };
    entry.total++;
    if (row.folder === "inbox" && !row.read_at) entry.unread++;
    stats.set(row.mailbox_id, entry);
  }
  const nameOf = (person: Person) => person.display_name ?? person.email;

  return (
    <div>
      <PageHeader
        stamp="MAIL"
        title="Mailboxes"
        description="Every @lynvo.studio and @lynvo.tech address, who can read it, and how mail reaches it. People read and reply at Team → Mail."
      />
      <Flash
        success={searchParams.saved ? "Saved." : null}
        error={
          searchParams.error === "address"
            ? "Use letters, numbers, dots, dashes or underscores before the @."
            : searchParams.error === "taken"
              ? "That address already exists."
              : null
        }
      />
      <p className="mb-6 rounded-card border border-border bg-surface px-4 py-3 text-sm text-text-primary/80">
        Incoming mail needs Cloudflare Email Routing pointed at this app, and sending needs both domains verified in Resend. Step-by-step:{" "}
        <code>docs/app/MAILBOXES.md</code>. Personal mailboxes are private to their owner (and anyone you add); shared mailboxes are open to the roles you tick.{" "}
        <Link href="/staff/mail" className="text-brand-700 underline">
          Open Mail
        </Link>
      </p>

      <section className="mb-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-card border border-border bg-surface p-4">
          <p className="font-medium text-ink-900">LYNVO design for every mailbox</p>
          <p className="mt-1 text-xs text-text-primary/60">
            {boxes.filter((box) => box.branded).length} of {boxes.length} mailboxes send with the logo header and brand colours. Switch them all at once, or per mailbox below.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <form action={setAllMailboxes}>
              <input type="hidden" name="field" value="branded" />
              <input type="hidden" name="value" value="1" />
              <button type="submit" className="rounded-card bg-brand-700 px-3 py-1.5 text-sm font-medium text-text-inverse hover:bg-ink-900">
                Turn on for all
              </button>
            </form>
            <form action={setAllMailboxes}>
              <input type="hidden" name="field" value="branded" />
              <input type="hidden" name="value" value="0" />
              <button type="submit" className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
                Turn off for all
              </button>
            </form>
          </div>
        </div>
        <div className="rounded-card border border-border bg-surface p-4">
          <p className="font-medium text-ink-900">Outreach rules</p>
          <p className="mt-1 text-xs text-text-primary/60">
            {boxes.filter((box) => box.outreach).length} mailboxes add the postal address, opt-out link and unsubscribe headers. Leave support, accounts and personal replies off: those are not marketing.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <form action={setAllMailboxes}>
              <input type="hidden" name="field" value="outreach" />
              <input type="hidden" name="value" value="sales" />
              <button type="submit" className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
                On for sales, marketing &amp; hello only
              </button>
            </form>
            <form action={setAllMailboxes}>
              <input type="hidden" name="field" value="outreach" />
              <input type="hidden" name="value" value="1" />
              <button type="submit" className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
                On for all
              </button>
            </form>
          </div>
        </div>
      </section>

      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-canvas-warm">
            <tr>
              <th className="px-4 py-3 font-medium text-ink-900">Address</th>
              <th className="px-4 py-3 font-medium text-ink-900">For</th>
              <th className="px-4 py-3 font-medium text-ink-900">Who can open it</th>
              <th className="px-4 py-3 font-medium text-ink-900">Mail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {boxes.map((box) => {
              const memberOf = (person: Person) => new Set(members.filter((row) => row.profile_id === person.id).map((row) => row.mailbox_id));
              const access = people.filter((person) => canOpen({ ...box, active: true }, person, person.job_role, memberOf(person)));
              const stat = stats.get(box.id) ?? { total: 0, unread: 0 };
              return (
                <tr key={box.id} className={box.active ? "" : "opacity-50"}>
                  <td className="px-4 py-3 align-top">
                    <a href={`#box-${box.id}`} className="font-medium text-ink-900 hover:text-brand-700">
                      {box.address}
                    </a>
                    <p className="text-xs text-text-primary/60">
                      {box.kind === "personal" ? "Personal" : "Shared"}
                      {box.catch_all && " · catch-all"}
                      {box.branded && " · LYNVO design"}
                      {box.outreach && " · outreach rules"}
                      {!box.active && " · disabled"}
                    </p>
                  </td>
                  <td className="px-4 py-3 align-top text-text-primary/80">{box.purpose}</td>
                  <td className="px-4 py-3 align-top text-text-primary/80">{access.map(nameOf).join(", ") || "Nobody yet"}</td>
                  <td className="whitespace-nowrap px-4 py-3 align-top text-text-primary/80">
                    {stat.total} {stat.unread > 0 && <span className="text-brand-700">· {stat.unread} unread</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <details className="mt-8 rounded-card border border-border bg-surface">
        <summary className="cursor-pointer p-4 font-display font-semibold text-ink-900 sm:p-5">Create a mailbox</summary>
        <div className="border-t border-border p-4 sm:p-5">
          <MailboxForm people={people} jobRoles={jobRoles} />
        </div>
      </details>

      <h2 className="mt-10 font-display text-xl font-semibold text-ink-900">Edit mailboxes</h2>
      <div className="mt-4 space-y-3">
        {boxes.map((box) => {
          const boxMembers = members.filter((row) => row.mailbox_id === box.id);
          return (
            <details key={box.id} id={`box-${box.id}`} className="scroll-mt-20 rounded-card border border-border bg-surface">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 p-4">
                <span className="font-medium text-ink-900">{box.address}</span>
                <span className="text-xs text-text-primary/60">{box.display_name}</span>
              </summary>
              <div className="space-y-6 border-t border-border p-4 sm:p-5">
                <MailboxForm box={box} people={people} jobRoles={jobRoles} />

                <div className="rounded-card border border-border bg-canvas-warm p-4">
                  <p className="section-stamp">Extra people with access</p>
                  {boxMembers.length === 0 ? (
                    <p className="mt-2 text-sm text-text-primary/60">Nobody added individually.</p>
                  ) : (
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {boxMembers.map((row) => {
                        const person = people.find((entry) => entry.id === row.profile_id);
                        return (
                          <li key={row.profile_id}>
                            <form action={removeMember} className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 text-sm">
                              <input type="hidden" name="mailbox_id" value={box.id} />
                              <input type="hidden" name="profile_id" value={row.profile_id} />
                              {person ? nameOf(person) : "Former member"}
                              <button type="submit" aria-label="Remove access" className="ml-1 text-text-primary/60 hover:text-error">
                                ×
                              </button>
                            </form>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <form action={addMember} className="mt-3 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="mailbox_id" value={box.id} />
                    <select name="profile_id" aria-label="Person" className={`${FIELD} mt-0 w-auto`}>
                      {people.map((person) => (
                        <option key={person.id} value={person.id}>
                          {nameOf(person)}
                        </option>
                      ))}
                    </select>
                    <button type="submit" className="rounded-card border border-border bg-surface px-3 py-1.5 text-sm hover:bg-canvas-warm">
                      Give access
                    </button>
                  </form>
                </div>

                <form action={setMailboxActive}>
                  <input type="hidden" name="id" value={box.id} />
                  <input type="hidden" name="active" value={box.active ? "0" : "1"} />
                  <button type="submit" className={`rounded-card border px-4 py-2 text-sm ${box.active ? "border-error/40 text-error hover:bg-error/5" : "border-border hover:bg-canvas-warm"}`}>
                    {box.active ? "Disable mailbox (its mail then goes to the catch-all)" : "Enable mailbox"}
                  </button>
                </form>
              </div>
            </details>
          );
        })}
      </div>

      <section id="do-not-contact" className="mt-10">
        <h2 className="font-display text-xl font-semibold text-ink-900">Do-not-contact list</h2>
        <p className="mt-1 max-w-3xl text-sm text-text-primary/70">
          People who opted out of sales and marketing email: through the link in an email, one-click unsubscribe in Gmail or Outlook, by replying
          &ldquo;unsubscribe&rdquo; to an outreach mailbox, or added by you. Outreach mailboxes, CRM emails and subscriber updates skip them. Keep entries:
          they prove the opt-out was honoured.
        </p>
        {searchParams.dnc && (
          <p role="status" className="mt-3 text-sm text-success">
            {searchParams.dnc === "added" ? "Added to the do-not-contact list." : "Removed from the do-not-contact list."}
          </p>
        )}
        <form action={addSuppression} className="mt-4 flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="dnc-email" className={LABEL}>
              Email
            </label>
            <input id="dnc-email" name="email" type="email" required className={FIELD} placeholder="someone@company.com" />
          </div>
          <div className="min-w-[14rem] flex-1">
            <label htmlFor="dnc-note" className={LABEL}>
              Note
            </label>
            <input id="dnc-note" name="note" className={FIELD} placeholder="e.g. asked on the phone not to email" />
          </div>
          <button type="submit" className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900">
            Add
          </button>
        </form>
        {suppressions.length === 0 ? (
          <p className="mt-4 rounded-card border border-dashed border-border p-6 text-center text-sm text-text-primary/65">Nobody has opted out.</p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-card border border-border bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-canvas-warm">
                <tr>
                  <th className="px-4 py-3 font-medium text-ink-900">Email</th>
                  <th className="px-4 py-3 font-medium text-ink-900">How</th>
                  <th className="px-4 py-3 font-medium text-ink-900">When</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {suppressions.map((row) => (
                  <tr key={row.id} className="border-b border-border last:border-0">
                    <td className="px-4 py-3 font-medium text-ink-900">{row.email}</td>
                    <td className="px-4 py-3 text-text-primary/75">
                      {SUPPRESSION_REASONS[row.reason] ?? row.reason}
                      {(row.source || row.note) && <span className="block text-xs text-text-primary/55">{[row.source, row.note].filter(Boolean).join(" · ")}</span>}
                    </td>
                    <td className="px-4 py-3 text-text-primary/65">{row.created_at.slice(0, 10)}</td>
                    <td className="px-4 py-3 text-right">
                      <form action={removeSuppression}>
                        <input type="hidden" name="id" value={row.id} />
                        <button
                          type="submit"
                          className="text-sm text-brand-700 underline"
                          title="Only if they asked to hear from you again"
                        >
                          Remove
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
