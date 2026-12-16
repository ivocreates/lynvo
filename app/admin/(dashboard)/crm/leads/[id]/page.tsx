import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/db/server";
import { can, hasRole, requirePermission } from "@/lib/auth";
import { formatMoney, todayIso } from "@/lib/admin/billing";
import {
  ACTIVITY_KINDS,
  ACTIVITY_LABELS,
  ACTIVITY_OUTCOMES,
  LEAD_SOURCE_LABELS,
  LEAD_STATUSES,
  LEAD_STATUS_LABELS,
  LEAD_STATUS_TONES,
  OUTCOME_LABELS,
  QUICK_CALL_OUTCOMES,
  phoneDigits,
  whatsappLink,
} from "@/lib/crm";
import { MESSAGE_TEMPLATES, fillTemplate } from "@/lib/crm-playbook";
import CrmNav from "@/components/admin/crm-nav";
import Flash, { errorText } from "@/components/admin/flash";
import LeadForm, { type LeadRecord } from "@/components/admin/lead-form";
import SubmitButton from "@/components/admin/submit-button";
import ConfirmSubmit from "@/components/admin/confirm-submit";
import CopyButton from "@/components/admin/copy-button";
import { convertLead, deleteLead, logActivity, setLeadStatus, updateLead } from "../../actions";
import { setLeadArchived } from "../bulk-actions";
import { ARCHIVE_REASONS, ARCHIVE_REASON_LABELS } from "@/lib/lead-filters";
import { scheduleMeeting, updateDeal } from "../../deal-actions";
import OutreachComposer from "@/components/crm/outreach-composer";
import { mailboxesFor } from "@/lib/mail";
import { PROJECT_STAGES, PROJECT_STAGE_LABELS, PROJECT_STAGE_TONES } from "@/lib/company";
import { isoToIst } from "@/lib/calendar";
import { isConnected } from "@/lib/growth/config";
import { openChatForLead } from "../../../growth/actions";
import ClickToCall from "@/components/growth/click-to-call";

const FIELD =
  "mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm focus:border-brand-700 focus:outline-none";
const LABEL = "block text-xs uppercase tracking-[0.18em] text-text-primary/60";

type Activity = {
  id: string;
  kind: string;
  outcome: string | null;
  summary: string | null;
  occurred_at: string;
  follow_up_on: string | null;
  created_by: string | null;
};

export default async function LeadPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { created?: string; saved?: string; logged?: string; converted?: string; duplicate?: string; clash?: string; error?: string; why?: string };
  // saved=meeting after booking a meeting; error=deal|meeting|email|send from deal-actions.
}) {
  const profile = await requirePermission("crm");
  const canQuote = await can(profile, "billing.manage");
  const canWhatsApp = await can(profile, "whatsapp");
  const [callReady, whatsappReady] = await Promise.all([isConnected("click_to_call"), isConnected("whatsapp")]);
  const isAdmin = hasRole(profile, "admin");
  // Outreach goes from sales@ / hello@ first, then the rest (your own address included).
  const outreachRank = (address: string) => {
    const index = ["sales", "hello"].indexOf(address.split("@")[0]);
    return index === -1 ? 9 : index;
  };
  const outreachMailboxes = (await mailboxesFor(profile))
    .sort((a, b) => outreachRank(a.address) - outreachRank(b.address))
    .map(({ id, address }) => ({ id, address }));

  const db = createClient();
  const [{ data: row }, { data: activityRows }, { data: ownerRows }] = await Promise.all([
    db.from("crm_leads").select("*").eq("id", params.id).maybeSingle(),
    db.from("crm_activities").select("*").eq("lead_id", params.id).order("occurred_at", { ascending: false }),
    db.from("profiles").select("id, display_name, email, role").neq("role", "client").eq("is_active", true).order("display_name"),
  ]);
  if (!row) notFound();

  const lead = row as LeadRecord & {
    status: string;
    client_id: string | null;
    last_contacted_at: string | null;
    lost_reason: string | null;
    currency: string;
    created_at: string;
    deal_value: number | null;
    advance_percent: number | null;
    project_stage: string | null;
    commission_amount: number | null;
    meeting_at: string | null;
    archived_at: string | null;
    archive_reason: string | null;
  };
  const activities = (activityRows ?? []) as Activity[];
  const ownerList = (ownerRows ?? []) as { id: string; display_name: string | null; email: string; role: string }[];
  const owners = ownerList.map((owner) => ({ id: owner.id, label: owner.display_name ?? owner.email }));
  const partners = ownerList.filter((owner) => ["junior_partner", "admin", "senior_partner", "super_admin"].includes(owner.role));
  const nameOf = new Map(owners.map((owner) => [owner.id, owner.label]));
  const me = profile.display_name?.split(" ")[0] ?? "the LYNVO team";
  const fill = (text: string) => fillTemplate(text, { company: lead.company, contact: lead.contact_name?.split(" ")[0] ?? undefined, me });
  const wa = whatsappLink(lead.phone);
  const here = `/admin/crm/leads/${lead.id}`;

  const DEAL_ERRORS: Record<string, string> = {
    deal: "Could not save the deal.",
    meeting: "Pick a date and time for the meeting.",
    email: "Add a subject, a message and the lead's email first.",
    send: "The email could not be sent. Check the email settings and try again.",
    mailbox: "Could not send from that mailbox. Its domain may not be verified in Resend yet (see docs/app/MAILBOXES.md).",
    optout: "This lead asked not to be contacted (they are on the do-not-contact list), so nothing was sent.",
  };
  const meeting = lead.meeting_at ? isoToIst(lead.meeting_at) : null;
  const success = searchParams.saved === "meeting"
    ? "Meeting booked: it's on the company calendar and the partners have been emailed."
    : searchParams.created
    ? "Lead added. Log your first call below."
    : searchParams.logged
      ? "Logged. Follow-up and stage updated."
      : searchParams.converted
        ? "Converted — a client account now exists for this business."
        : searchParams.saved
          ? "Saved."
          : null;

  return (
    <div className="pb-20 md:pb-0">
      {/* Phones: the main actions stay under your thumb. */}
      <div className="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col gap-2 border-t border-border bg-surface/95 p-3 backdrop-blur md:hidden">
        {lead.phone && (
          <a href={`tel:+${phoneDigits(lead.phone)}`} className="rounded-card bg-brand-700 py-3 text-center text-sm font-semibold text-text-inverse">
            Call
          </a>
        )}
        {wa && (
          <a href={wa} target="_blank" rel="noreferrer" className="rounded-card border border-border py-3 text-center text-sm font-medium text-ink-900">
            WhatsApp
          </a>
        )}
        <a href="#log" className="rounded-card border border-border py-3 text-center text-sm font-medium text-ink-900">
          Log
        </a>
      </div>
      <div className="mb-4">
        <Link href="/admin/crm/leads" className="text-sm text-brand-700 underline">
          Leads
        </Link>
      </div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="section-stamp mb-1">{LEAD_SOURCE_LABELS[lead.source] ?? "LEAD"} · {lead.site === "tech" ? "LYNVO.TECH" : "LYNVO.STUDIO"}</p>
          <h1 className="flex flex-wrap items-center gap-3 font-display text-2xl font-semibold text-ink-900">
            {lead.company}
            <span className={`rounded-card border px-2 py-0.5 text-xs font-medium ${LEAD_STATUS_TONES[lead.status] ?? ""}`}>
              {LEAD_STATUS_LABELS[lead.status] ?? lead.status}
            </span>
          </h1>
          <p className="mt-1 text-sm text-text-primary/70">
            {[lead.contact_name && `${lead.contact_name}${lead.designation ? `, ${lead.designation}` : ""}`, lead.industry, lead.city].filter(Boolean).join(" · ")}
            {lead.estimated_value ? ` · worth ~${formatMoney(Number(lead.estimated_value), lead.currency)}` : ""}
          </p>
        </div>
        <div className="hidden flex-wrap gap-2 md:flex">
          {lead.phone && (
            <a href={`tel:+${phoneDigits(lead.phone)}`} className="rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900">
              Call {lead.phone}
            </a>
          )}
          {lead.phone && callReady && <ClickToCall leadId={lead.id} />}
          {wa && (
            <a href={wa} target="_blank" rel="noreferrer" className="rounded-card border border-border px-4 py-2 text-sm font-medium text-ink-900 hover:bg-canvas-warm">
              WhatsApp
            </a>
          )}
          {lead.phone && canWhatsApp && whatsappReady && (
            <form action={openChatForLead.bind(null, lead.id)}>
              <button type="submit" className="rounded-card border border-border px-4 py-2 text-sm font-medium text-ink-900 hover:bg-canvas-warm">
                Business WhatsApp inbox
              </button>
            </form>
          )}
          {lead.email && (
            <Link
              href={`/staff/mail?compose=1&to=${encodeURIComponent(lead.email)}&subject=${encodeURIComponent(lead.company)}`}
              title="Write from your LYNVO mailbox"
              className="rounded-card border border-border px-4 py-2 text-sm font-medium text-ink-900 hover:bg-canvas-warm"
            >
              Email
            </Link>
          )}
        </div>
      </div>
      <CrmNav active="leads" fab={false} />

      <Flash
        success={success}
        error={
          searchParams.duplicate
            ? `This business is already in the CRM${{ phone: " (same phone number)", email: " (same email)", domain: " (same website)", name: " (same name and town)" }[searchParams.duplicate] ?? ""}, so you've been taken to the existing lead. Any new details were added to it.`
            : searchParams.clash
              ? "Saved, but another lead has the same phone, email or website. Merge them in Leads → Data & duplicates."
              : (searchParams.error === "mailbox" && searchParams.why ? searchParams.why.slice(0, 400) : null) ||
                (searchParams.error && DEAL_ERRORS[searchParams.error]) ||
                errorText(searchParams.error)
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
          <section id="log" className="scroll-mt-20 rounded-card border border-border bg-surface p-4 sm:p-5">
            <h2 className="font-display text-lg font-semibold text-ink-900">Log a call</h2>
            <p className="mt-1 text-xs text-text-primary/60">One tap logs the call and schedules the follow-up automatically.</p>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {QUICK_CALL_OUTCOMES.map((entry) => (
                <form key={entry.outcome} action={logActivity} className="[&>button]:w-full">
                  <input type="hidden" name="lead_id" value={lead.id} />
                  <input type="hidden" name="kind" value="call" />
                  <input type="hidden" name="outcome" value={entry.outcome} />
                  {entry.followUpDays && <input type="hidden" name="follow_up_days" value={entry.followUpDays} />}
                  <button
                    type="submit"
                    className={`rounded-card border px-3 py-2.5 text-left text-sm hover:bg-canvas-warm sm:py-1.5 ${
                      entry.outcome === "meeting_booked" || entry.outcome === "proposal_requested"
                        ? "border-success/50 text-success"
                        : entry.outcome === "not_interested"
                          ? "border-error/40 text-error"
                          : "border-border text-ink-900"
                    }`}
                  >
                    {entry.label}
                    {entry.followUpDays ? <span className="ml-1 text-xs text-text-primary/50">↻{entry.followUpDays}d</span> : null}
                  </button>
                </form>
              ))}
            </div>

            <details className="mt-5 border-t border-border pt-4">
              <summary className="cursor-pointer text-sm font-medium text-ink-900">Log with details (WhatsApp, email, meeting, research...)</summary>
              <form action={logActivity} className="mt-4 grid gap-4 sm:grid-cols-2">
                <input type="hidden" name="lead_id" value={lead.id} />
                <div>
                  <label htmlFor="kind" className={LABEL}>
                    Type
                  </label>
                  <select id="kind" name="kind" defaultValue="call" className={FIELD}>
                    {ACTIVITY_KINDS.map((kind) => (
                      <option key={kind.value} value={kind.value}>
                        {kind.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="outcome" className={LABEL}>
                    Outcome
                  </label>
                  <select id="outcome" name="outcome" defaultValue="" className={FIELD}>
                    <option value="">—</option>
                    {ACTIVITY_OUTCOMES.map((outcome) => (
                      <option key={outcome.value} value={outcome.value}>
                        {outcome.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="summary" className={LABEL}>
                    What happened
                  </label>
                  <textarea id="summary" name="summary" rows={3} className={FIELD} placeholder="Spoke to the owner; wants a website with online menu, budget ~₹15k..." />
                </div>
                <div>
                  <label htmlFor="follow_up_on" className={LABEL}>
                    Follow up on
                  </label>
                  <input id="follow_up_on" name="follow_up_on" type="date" min={todayIso()} className={FIELD} />
                </div>
                <div>
                  <label htmlFor="duration_minutes" className={LABEL}>
                    Minutes
                  </label>
                  <input id="duration_minutes" name="duration_minutes" type="number" min="0" className={FIELD} />
                </div>
                <div className="sm:col-span-2">
                  <SubmitButton>Log activity</SubmitButton>
                </div>
              </form>
            </details>
          </section>

          <section className="rounded-card border border-border bg-surface p-5">
            <h2 className="font-display text-lg font-semibold text-ink-900">Timeline</h2>
            {activities.length === 0 ? (
              <p className="mt-3 text-sm text-text-primary/70">No activity yet.</p>
            ) : (
              <ol className="mt-4 space-y-4 border-l border-border pl-4">
                {activities.map((activity) => (
                  <li key={activity.id} className="relative text-sm">
                    <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand-700" aria-hidden="true" />
                    <p className="text-ink-900">
                      <span className="font-medium">{ACTIVITY_LABELS[activity.kind] ?? (activity.kind === "status" ? "Stage" : activity.kind)}</span>
                      {activity.outcome ? ` · ${OUTCOME_LABELS[activity.outcome] ?? activity.outcome}` : ""}
                    </p>
                    {activity.summary && <p className="mt-0.5 whitespace-pre-line text-text-primary/80">{activity.summary}</p>}
                    <p className="mt-0.5 text-xs text-text-primary/50">
                      {new Date(activity.occurred_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                      {activity.created_by ? ` · ${nameOf.get(activity.created_by) ?? "team"}` : ""}
                      {activity.follow_up_on ? ` · follow up ${activity.follow_up_on}` : ""}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <details className="rounded-card border border-border bg-surface p-5">
            <summary className="cursor-pointer font-display text-lg font-semibold text-ink-900">Edit lead details</summary>
            <div className="mt-4">
              <LeadForm lead={lead} owners={owners} action={updateLead} submitLabel="Save lead" />
            </div>
          </details>
        </div>

        <aside className="space-y-6">
          <section className="rounded-card border border-border bg-surface p-5 text-sm">
            <h2 className="font-display text-lg font-semibold text-ink-900">Next step</h2>
            <p className="mt-2 text-text-primary/80">
              {lead.next_follow_up ? (
                <>
                  Follow up on <span className={lead.next_follow_up < todayIso() ? "font-medium text-error" : "font-medium"}>{lead.next_follow_up}</span>
                </>
              ) : (
                "No follow-up scheduled."
              )}
              {lead.last_contacted_at && ` · last contact ${new Date(lead.last_contacted_at).toLocaleDateString("en-IN")}`}
            </p>
            <form action={setLeadStatus} className="mt-4 flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={lead.id} />
              <input type="hidden" name="redirect_to" value={here} />
              <div className="flex-1">
                <label htmlFor="stage" className={LABEL}>
                  Stage
                </label>
                <select id="stage" name="status" defaultValue={lead.status} className={FIELD}>
                  {LEAD_STATUSES.map((status) => (
                    <option key={status.value} value={status.value}>
                      {status.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex-1">
                <label htmlFor="lost_reason" className={LABEL}>
                  If lost, why
                </label>
                <input id="lost_reason" name="lost_reason" defaultValue={lead.lost_reason ?? ""} className={FIELD} />
              </div>
              <button type="submit" className="rounded-card border border-border px-3 py-2 text-sm hover:bg-canvas-warm">
                Update
              </button>
            </form>

            <div className="mt-5 space-y-2 border-t border-border pt-4">
              {lead.client_id ? (
                <p>
                  Client account:{" "}
                  <Link href={`/admin/clients/${lead.client_id}/account`} className="text-brand-700 underline">
                    open
                  </Link>
                </p>
              ) : null}
              {canQuote && (
                <form action={convertLead}>
                  <input type="hidden" name="id" value={lead.id} />
                  <input type="hidden" name="next" value="quote" />
                  <button type="submit" className="w-full rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900">
                    Create client &amp; prepare quote
                  </button>
                </form>
              )}
              {!lead.client_id && (
                <form action={convertLead}>
                  <input type="hidden" name="id" value={lead.id} />
                  <input type="hidden" name="next" value="lead" />
                  <button type="submit" className="w-full rounded-card border border-border px-4 py-2 text-sm font-medium text-ink-900 hover:bg-canvas-warm">
                    Mark won &amp; create client account
                  </button>
                </form>
              )}
            </div>
          </section>

          <section id="meeting" className="scroll-mt-20 rounded-card border border-border bg-surface p-5 text-sm">
            <h2 className="font-display text-lg font-semibold text-ink-900">Meeting with the partners</h2>
            {meeting && (
              <p className="mt-1 rounded-card bg-success/10 px-3 py-2 text-success">
                Booked for {meeting.date} at {meeting.time} IST ·{" "}
                <Link href={`/staff/calendar?month=${meeting.date.slice(0, 7)}`} className="underline">
                  calendar
                </Link>
              </p>
            )}
            <form action={scheduleMeeting} className="mt-3 grid grid-cols-2 gap-2">
              <input type="hidden" name="lead_id" value={lead.id} />
              <label className={LABEL}>
                Date
                <input name="date" type="date" required min={todayIso()} className={FIELD} />
              </label>
              <label className={LABEL}>
                Time
                <input name="time" type="time" required defaultValue="11:00" className={FIELD} />
              </label>
              <label className={LABEL}>
                Minutes
                <select name="duration" defaultValue="30" className={FIELD}>
                  {[15, 30, 45, 60, 90].map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {minutes}
                    </option>
                  ))}
                </select>
              </label>
              <label className={LABEL}>
                Where
                <input name="location" className={FIELD} placeholder="Google Meet / office" />
              </label>
              <label className={`${LABEL} col-span-2`}>
                Meeting link
                <input name="meeting_url" type="url" className={FIELD} placeholder="https://meet.google.com/…" />
              </label>
              <fieldset className="col-span-2">
                <legend className={LABEL}>With</legend>
                <div className="mt-1 flex flex-wrap gap-2">
                  {partners.map((partner) => (
                    <label key={partner.id} className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 has-[:checked]:border-brand-700 has-[:checked]:bg-brand-700/10">
                      <input type="checkbox" name="attendee_ids" value={partner.id} defaultChecked={partner.id !== profile.id} className="h-3.5 w-3.5" />
                      {(partner.display_name ?? partner.email).split(" ")[0]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className={`${LABEL} col-span-2`}>
                What they need (agenda)
                <textarea name="agenda" rows={2} className={FIELD} />
              </label>
              <div className="col-span-2">
                <SubmitButton pendingLabel="Booking…">Book meeting &amp; notify</SubmitButton>
              </div>
            </form>
          </section>

          <section id="deal" className="scroll-mt-20 rounded-card border border-border bg-surface p-5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-ink-900">Deal &amp; project</h2>
              {lead.project_stage && (
                <span className={`rounded-card border px-2 py-0.5 text-xs ${PROJECT_STAGE_TONES[lead.project_stage]}`}>{PROJECT_STAGE_LABELS[lead.project_stage]}</span>
              )}
            </div>
            <p className="mt-1 text-xs text-text-primary/60">Work starts after the advance. Commission is added to the owner&apos;s pay at &ldquo;Advance received&rdquo;.</p>
            <form action={updateDeal} className="mt-3 grid grid-cols-2 gap-2">
              <input type="hidden" name="id" value={lead.id} />
              <label className={LABEL}>
                Deal value (₹)
                <input name="deal_value" inputMode="decimal" defaultValue={lead.deal_value ?? lead.estimated_value ?? ""} className={FIELD} />
              </label>
              <label className={LABEL}>
                Advance %
                <input name="advance_percent" inputMode="decimal" defaultValue={lead.advance_percent ?? 50} className={FIELD} />
              </label>
              <label className={`${LABEL} col-span-2`}>
                Stage
                <select name="project_stage" defaultValue={lead.project_stage ?? ""} className={FIELD}>
                  <option value="">Not landed yet</option>
                  {PROJECT_STAGES.map((stage) => (
                    <option key={stage.value} value={stage.value}>
                      {stage.label}
                    </option>
                  ))}
                </select>
              </label>
              {lead.commission_amount ? (
                <p className="col-span-2 text-xs text-success">Commission: {formatMoney(Number(lead.commission_amount), lead.currency)}</p>
              ) : null}
              <div className="col-span-2">
                <SubmitButton>Save deal</SubmitButton>
              </div>
            </form>
          </section>

          <section id="outreach" className="scroll-mt-20 rounded-card border border-border bg-surface p-5 text-sm">
            <h2 className="font-display text-lg font-semibold text-ink-900">✨ Outreach with AI</h2>
            <p className="mt-1 text-xs text-text-primary/60">Uses your research notes on this lead. Always read and edit before sending.</p>
            <div className="mt-3">
              <OutreachComposer
                leadId={lead.id}
                email={lead.email ?? null}
                whatsappBase={wa ? wa.split("?")[0] : null}
                mailboxes={outreachMailboxes}
              />
            </div>
          </section>

          <section className="rounded-card border border-border bg-surface p-5 text-sm">
            <h2 className="font-display text-lg font-semibold text-ink-900">Message templates</h2>
            <p className="mt-1 text-xs text-text-primary/60">Filled in for {lead.company}. Copy, then paste into WhatsApp or email.</p>
            <ul className="mt-4 space-y-3">
              {MESSAGE_TEMPLATES.filter((template) => (lead.site === "tech" ? true : template.key !== "email_tech")).map((template) => {
                const body = fill(template.body);
                return (
                  <li key={template.key} className="rounded-card border border-border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink-900">
                        {template.title} <span className="text-xs text-text-primary/50">· {template.channel}</span>
                      </span>
                      <span className="flex gap-3">
                        {template.channel === "WhatsApp" && lead.phone && (
                          <a href={whatsappLink(lead.phone, body) ?? "#"} target="_blank" rel="noreferrer" className="text-xs text-brand-700 underline">
                            Open in WhatsApp
                          </a>
                        )}
                        <CopyButton value={body} label="Copy" />
                      </span>
                    </div>
                    <p className="mt-2 line-clamp-3 whitespace-pre-line text-xs text-text-primary/70">{body}</p>
                  </li>
                );
              })}
            </ul>
            <Link href="/admin/crm/playbook" className="mt-3 inline-block text-sm text-brand-700 underline">
              Call scripts &amp; objection handling
            </Link>
          </section>

          {(lead.website || lead.social_url || lead.research_notes) && (
            <section className="rounded-card border border-border bg-surface p-5 text-sm">
              <h2 className="font-display text-lg font-semibold text-ink-900">Research</h2>
              <ul className="mt-2 space-y-1">
                {lead.website && (
                  <li>
                    <a href={/^https?:/.test(lead.website) ? lead.website : `https://${lead.website}`} target="_blank" rel="noreferrer" className="text-brand-700 underline">
                      {lead.website}
                    </a>
                  </li>
                )}
                {lead.social_url && (
                  <li>
                    <a href={/^https?:/.test(lead.social_url) ? lead.social_url : `https://${lead.social_url}`} target="_blank" rel="noreferrer" className="text-brand-700 underline">
                      {lead.social_url}
                    </a>
                  </li>
                )}
              </ul>
              {lead.research_notes && <p className="mt-3 whitespace-pre-line text-text-primary/80">{lead.research_notes}</p>}
            </section>
          )}

          <section className="rounded-card border border-border bg-surface p-4">
            <h2 className="font-display text-base font-semibold text-ink-900">{lead.archived_at ? "Archived" : "Hide this lead"}</h2>
            {lead.archived_at ? (
              <p className="mt-1 text-sm text-text-primary/70">
                Archived {String(lead.archived_at).slice(0, 10)}
                {lead.archive_reason ? ` (${ARCHIVE_REASON_LABELS[lead.archive_reason] ?? lead.archive_reason})` : ""}. It is hidden from lists but still stops duplicates.
              </p>
            ) : (
              <p className="mt-1 text-sm text-text-primary/70">Closed, not reachable or declined? Archive it to clear it from your lists. You can restore it any time.</p>
            )}
            <form action={setLeadArchived} className="mt-3 flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={lead.id} />
              {lead.archived_at ? (
                <button type="submit" name="reason" value="restore" className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
                  Restore to active leads
                </button>
              ) : (
                ARCHIVE_REASONS.map((reason) => (
                  <button key={reason.value} type="submit" name="reason" value={reason.value} className="rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm">
                    {reason.label}
                  </button>
                ))
              )}
            </form>
          </section>

          {isAdmin && (
            <form action={deleteLead}>
              <input type="hidden" name="id" value={lead.id} />
              <ConfirmSubmit message="Delete this lead and its activity history?" label="Delete lead" />
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
