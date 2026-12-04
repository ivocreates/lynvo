/** Client-safe constants for the company OS (migration 0006). */

// ---------------------------------------------------------------- job roles & workspaces

export type Workspace = "marketing" | "design" | "development" | "operations" | "general";

export const WORKSPACES: { value: Workspace; label: string; description: string }[] = [
  { value: "marketing", label: "Marketing & sales", description: "Leads, calls, meetings and commission first." },
  { value: "design", label: "Design", description: "Design tasks, deadlines and deliverables first." },
  { value: "development", label: "Development", description: "Bugs, issues and features first." },
  { value: "operations", label: "Operations / management", description: "Team board, calendar and approvals first." },
  { value: "general", label: "General", description: "Tasks, goals and calendar." },
];

export type JobRole = { key: string; label: string; description: string | null; workspace: Workspace; order: number; active: boolean };

// ---------------------------------------------------------------- tasks & goals

export const TASK_KINDS = [
  { value: "task", label: "Task", emoji: "•" },
  { value: "bug", label: "Bug", emoji: "🐞" },
  { value: "issue", label: "Issue", emoji: "⚠️" },
  { value: "feature", label: "Feature", emoji: "✨" },
  { value: "design", label: "Design", emoji: "🎨" },
  { value: "marketing", label: "Marketing", emoji: "📣" },
  { value: "content", label: "Content", emoji: "✍️" },
  { value: "research", label: "Research", emoji: "🔎" },
  { value: "admin", label: "Admin", emoji: "🗂️" },
] as const;

export type TaskKind = (typeof TASK_KINDS)[number]["value"];
export const TASK_KIND_VALUES = TASK_KINDS.map((kind) => kind.value) as TaskKind[];
export const TASK_KIND_LABELS = Object.fromEntries(TASK_KINDS.map((kind) => [kind.value, kind.label])) as Record<string, string>;
export const TASK_KIND_EMOJI = Object.fromEntries(TASK_KINDS.map((kind) => [kind.value, kind.emoji])) as Record<string, string>;

/** Default task kinds suggested for each workspace. */
export const WORKSPACE_TASK_KINDS: Record<Workspace, TaskKind[]> = {
  marketing: ["marketing", "research", "content", "task"],
  design: ["design", "task", "content"],
  development: ["bug", "issue", "feature", "task"],
  operations: ["admin", "task"],
  general: ["task"],
};

export const GOAL_METRICS = [
  { value: "", label: "Updated by hand" },
  { value: "leads_added", label: "Leads researched / added" },
  { value: "calls_logged", label: "Calls & messages logged" },
  { value: "meetings_booked", label: "Meetings booked" },
  { value: "leads_won", label: "Successful leads (won)" },
  { value: "tasks_done", label: "Tasks completed" },
] as const;

export type GoalMetric = Exclude<(typeof GOAL_METRICS)[number]["value"], "">;
export const GOAL_METRIC_VALUES = GOAL_METRICS.map((metric) => metric.value).filter(Boolean) as GoalMetric[];
export const GOAL_METRIC_LABELS = Object.fromEntries(GOAL_METRICS.map((metric) => [metric.value, metric.label])) as Record<string, string>;

/** Ready-made weekly goals per workspace, so planning a week is a few taps. */
export const GOAL_PRESETS: Record<Workspace, { title: string; metric: GoalMetric | ""; target: number }[]> = {
  marketing: [
    { title: "Research new businesses", metric: "leads_added", target: 30 },
    { title: "Calls & follow-ups", metric: "calls_logged", target: 60 },
    { title: "Meetings booked", metric: "meetings_booked", target: 3 },
    { title: "Minimum successful leads", metric: "leads_won", target: 1 },
  ],
  design: [{ title: "Designs delivered", metric: "tasks_done", target: 5 }],
  development: [{ title: "Bugs & issues closed", metric: "tasks_done", target: 8 }],
  operations: [{ title: "Tasks completed", metric: "tasks_done", target: 5 }],
  general: [{ title: "Tasks completed", metric: "tasks_done", target: 5 }],
};

// ---------------------------------------------------------------- weeks

/** Monday (YYYY-MM-DD) of the week containing `date`, in local wall-clock terms of the ISO date. */
export function weekStart(date: string | Date = new Date()) {
  const base = typeof date === "string" ? new Date(`${date.slice(0, 10)}T00:00:00Z`) : new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = base.getUTCDay();
  base.setUTCDate(base.getUTCDate() - ((day + 6) % 7));
  return base.toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number) {
  const value = new Date(`${isoDate}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function weekLabel(monday: string) {
  const start = new Date(`${monday}T00:00:00Z`);
  const end = new Date(`${addDays(monday, 6)}T00:00:00Z`);
  const format = (value: Date, withMonth: boolean) =>
    value.toLocaleDateString("en-IN", { day: "numeric", ...(withMonth ? { month: "short" } : {}), timeZone: "UTC" });
  return `${format(start, start.getUTCMonth() !== end.getUTCMonth())} – ${format(end, true)}`;
}

export const isIsoDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

// ---------------------------------------------------------------- deals

export const PROJECT_STAGES = [
  { value: "landed", label: "Job landed", tone: "border-success/40 bg-success/10 text-success" },
  { value: "advance_received", label: "Advance received", tone: "border-brand-700/40 bg-brand-700/10 text-brand-700" },
  { value: "in_progress", label: "Work in progress", tone: "border-warning/40 bg-warning/10 text-warning" },
  { value: "completed", label: "Completed", tone: "border-success/40 bg-success/15 text-success" },
  { value: "cancelled", label: "Cancelled", tone: "border-error/30 bg-error/5 text-error" },
] as const;

export type ProjectStage = (typeof PROJECT_STAGES)[number]["value"];
export const PROJECT_STAGE_VALUES = PROJECT_STAGES.map((stage) => stage.value) as ProjectStage[];
export const PROJECT_STAGE_LABELS = Object.fromEntries(PROJECT_STAGES.map((stage) => [stage.value, stage.label])) as Record<string, string>;
export const PROJECT_STAGE_TONES = Object.fromEntries(PROJECT_STAGES.map((stage) => [stage.value, stage.tone])) as Record<string, string>;

export const REFERRAL_STATUSES = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "in_talks", label: "In talks" },
  { value: "won", label: "Job landed" },
  { value: "completed", label: "Completed" },
  { value: "lost", label: "Lost" },
] as const;
export const REFERRAL_STATUS_VALUES = REFERRAL_STATUSES.map((status) => status.value) as string[];
export const REFERRAL_STATUS_LABELS = Object.fromEntries(REFERRAL_STATUSES.map((status) => [status.value, status.label])) as Record<string, string>;

export const REFERRER_TYPES = [
  { value: "client", label: "Previous client" },
  { value: "partner", label: "Business partner" },
  { value: "friend", label: "Friend / family" },
  { value: "outside", label: "Someone outside" },
  { value: "other", label: "Other" },
] as const;
export const REFERRER_TYPE_VALUES = REFERRER_TYPES.map((type) => type.value) as string[];
export const REFERRER_TYPE_LABELS = Object.fromEntries(REFERRER_TYPES.map((type) => [type.value, type.label])) as Record<string, string>;

// ---------------------------------------------------------------- pay

export const PAY_TYPES = [
  { value: "none", label: "Not set" },
  { value: "salary", label: "Monthly salary" },
  { value: "stipend", label: "Stipend (internship)" },
  { value: "commission", label: "Commission only" },
  { value: "salary_commission", label: "Salary + commission" },
  { value: "hourly", label: "Hourly" },
  { value: "per_project", label: "Per project" },
] as const;
export const PAY_TYPE_VALUES = PAY_TYPES.map((type) => type.value) as string[];
export const PAY_TYPE_LABELS = Object.fromEntries(PAY_TYPES.map((type) => [type.value, type.label])) as Record<string, string>;

export const PAY_KINDS = [
  { value: "salary", label: "Salary" },
  { value: "stipend", label: "Stipend" },
  { value: "commission", label: "Commission" },
  { value: "incentive", label: "Incentive" },
  { value: "allowance", label: "Allowance (data, travel…)" },
  { value: "bonus", label: "Bonus" },
  { value: "reimbursement", label: "Reimbursement" },
  { value: "deduction", label: "Deduction" },
] as const;
export const PAY_KIND_VALUES = PAY_KINDS.map((kind) => kind.value) as string[];
export const PAY_KIND_LABELS = Object.fromEntries(PAY_KINDS.map((kind) => [kind.value, kind.label])) as Record<string, string>;

export const PAY_STATUSES = [
  { value: "pending", label: "Pending", tone: "bg-border/50 text-text-primary/70" },
  { value: "scheduled", label: "Scheduled", tone: "bg-brand-700/10 text-brand-700" },
  { value: "paid", label: "Paid", tone: "bg-success/10 text-success" },
  { value: "on_hold", label: "On hold", tone: "bg-warning/10 text-warning" },
  { value: "cancelled", label: "Cancelled", tone: "bg-error/10 text-error" },
] as const;
export const PAY_STATUS_VALUES = PAY_STATUSES.map((status) => status.value) as string[];
export const PAY_STATUS_LABELS = Object.fromEntries(PAY_STATUSES.map((status) => [status.value, status.label])) as Record<string, string>;
export const PAY_STATUS_TONES = Object.fromEntries(PAY_STATUSES.map((status) => [status.value, status.tone])) as Record<string, string>;

export type PayrollEntry = {
  id: string;
  user_id: string;
  period: string;
  kind: string;
  label: string | null;
  amount: number;
  currency: string;
  status: string;
  pay_date: string | null;
  paid_at: string | null;
  reference: string | null;
  notes: string | null;
  lead_id: string | null;
};

/** Deductions count against the total. */
export const signedAmount = (entry: Pick<PayrollEntry, "kind" | "amount">) => (entry.kind === "deduction" ? -1 : 1) * Number(entry.amount || 0);

export function periodLabel(period: string) {
  const [year, month] = period.split("-").map(Number);
  if (!year || !month) return period;
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

// ---------------------------------------------------------------- calendar

export const EVENT_KINDS = [
  { value: "event", label: "Event", color: "bg-ink-900" },
  { value: "meeting", label: "Team meeting", color: "bg-brand-700" },
  { value: "sales_meeting", label: "Sales meeting", color: "bg-success" },
  { value: "client_meeting", label: "Client meeting", color: "bg-brand-500" },
  { value: "deadline", label: "Deadline", color: "bg-error" },
  { value: "important", label: "Important date", color: "bg-warning" },
  { value: "holiday", label: "Holiday / leave", color: "bg-sand-400" },
  { value: "reminder", label: "Reminder", color: "bg-clay-500" },
] as const;
export const EVENT_KIND_VALUES = EVENT_KINDS.map((kind) => kind.value) as string[];
export const EVENT_KIND_LABELS = Object.fromEntries(EVENT_KINDS.map((kind) => [kind.value, kind.label])) as Record<string, string>;
export const EVENT_KIND_COLORS = Object.fromEntries(EVENT_KINDS.map((kind) => [kind.value, kind.color])) as Record<string, string>;

export const EVENT_AUDIENCES = [
  { value: "everyone", label: "Everyone (incl. interns)" },
  { value: "staff", label: "Employees & up (no interns)" },
  { value: "sales", label: "Sales team & managers" },
  { value: "managers", label: "Partners & managers" },
  { value: "people", label: "Only the people I pick" },
  { value: "private", label: "Only me" },
] as const;
export const EVENT_AUDIENCE_VALUES = EVENT_AUDIENCES.map((audience) => audience.value) as string[];
export const EVENT_AUDIENCE_LABELS = Object.fromEntries(EVENT_AUDIENCES.map((audience) => [audience.value, audience.label])) as Record<string, string>;

export const COMPANY_TIMEZONE = "Asia/Kolkata";
