/**
 * Markers on the sales call list (/admin/crm/list). Client-safe.
 * Each one sets the lead's stage and a follow-up date:
 *   followUpDays null → clears the date; 0 → only the date picked; n → default in n days.
 * status null keeps the current stage (a never-reached lead becomes "follow_up").
 */
export const LIST_MARKERS = [
  { value: "no_answer", label: "No answer", status: null, followUpDays: 1, isCall: true, outcome: "no_answer", asksDate: false, tone: "border-sand-400 bg-sand-400/25 text-clay-500" },
  { value: "called", label: "Called", status: "contacted", followUpDays: 0, isCall: true, outcome: "other", asksDate: false, tone: "border-brand-500 bg-brand-500/10 text-brand-700" },
  { value: "follow_up", label: "Follow up", status: "follow_up", followUpDays: 2, isCall: false, outcome: "callback", asksDate: true, tone: "border-warning bg-warning/10 text-warning" },
  { value: "interested", label: "Interested", status: "meeting", followUpDays: 2, isCall: true, outcome: "interested", asksDate: false, tone: "border-brand-700 bg-brand-700/10 text-brand-700" },
  { value: "on_hold", label: "On hold", status: "on_hold", followUpDays: 0, isCall: false, outcome: null, asksDate: true, tone: "border-ink-900/30 bg-sand-400/30 text-ink-900/80" },
  { value: "deal_done", label: "Deal done", status: "won", followUpDays: null, isCall: false, outcome: null, asksDate: false, tone: "border-success bg-success/10 text-success" },
  { value: "not_interested", label: "Not interested", status: "lost", followUpDays: null, isCall: true, outcome: "not_interested", asksDate: false, tone: "border-error/60 bg-error/5 text-error" },
  { value: "reopen", label: "Reopen", status: "contacted", followUpDays: 1, isCall: false, outcome: null, asksDate: false, tone: "border-border bg-surface text-ink-900" },
] as const;

export type ListMarker = (typeof LIST_MARKERS)[number]["value"];

/** How the list names each stage, in the words the caller uses. */
export const STAGE_AS_MARKER: Record<string, { label: string; tone: string }> = {
  new: { label: "Not called yet", tone: "border-border bg-canvas-warm text-text-primary/70" },
  researching: { label: "Not called yet", tone: "border-border bg-canvas-warm text-text-primary/70" },
  contacted: { label: "Called", tone: "border-brand-500/40 bg-brand-500/10 text-brand-700" },
  follow_up: { label: "Follow up", tone: "border-warning/40 bg-warning/10 text-warning" },
  meeting: { label: "Interested", tone: "border-brand-700/40 bg-brand-700/10 text-brand-700" },
  proposal: { label: "Quote sent", tone: "border-brand-700/40 bg-brand-700/15 text-brand-700" },
  on_hold: { label: "On hold", tone: "border-sand-400/60 bg-sand-400/30 text-ink-900/70" },
  won: { label: "Deal done", tone: "border-success/40 bg-success/10 text-success" },
  lost: { label: "Not interested", tone: "border-error/30 bg-error/5 text-error" },
};

export const CLOSED_STAGES = ["won", "lost"];
