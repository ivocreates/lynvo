-- Company OS: job roles, weekly team planning, deals & commission, referrals,
-- pay records, company calendar, external e-signatures for letters,
-- telephony call log, and richer portfolio / product entries.

-- ---------------------------------------------------------------- job roles
-- What someone does (designer, developer, marketing...). Separate from the
-- access rank in profiles.role: a job role tailors the workspace, it never
-- grants permissions.
create table if not exists "job_roles" (
  "key" TEXT PRIMARY KEY,
  "label" TEXT NOT NULL,
  "description" TEXT,
  -- Which workspace home to show: 'marketing' | 'design' | 'development' | 'operations' | 'general'
  "workspace" TEXT NOT NULL DEFAULT 'general',
  "order" INTEGER NOT NULL DEFAULT 0,
  "active" INTEGER NOT NULL DEFAULT 1,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

insert or ignore into job_roles (key, label, workspace, "order") values
  ('marketing', 'Marketing & research', 'marketing', 1),
  ('sales', 'Sales', 'marketing', 2),
  ('graphic_designer', 'Graphic designer', 'design', 3),
  ('ui_designer', 'UI / UX designer', 'design', 4),
  ('web_developer', 'Web developer', 'development', 5),
  ('software_developer', 'Software developer', 'development', 6),
  ('content_writer', 'Content writer', 'marketing', 7),
  ('operations', 'Operations', 'operations', 8),
  ('partner', 'Partner / management', 'operations', 9);

alter table profiles add column job_role text references job_roles (key) on delete set null;
-- Pay setup, shown to the person on their pay page.
alter table profiles add column pay_type text not null default 'none'
  check (pay_type in ('none', 'salary', 'stipend', 'commission', 'salary_commission', 'hourly', 'per_project'));
alter table profiles add column pay_amount real;
alter table profiles add column commission_rate real;
alter table profiles add column pay_day integer;
alter table profiles add column pay_notes text;
-- Secret for the personal calendar feed (ICS). Rotatable.
alter table profiles add column calendar_token text;
create unique index if not exists profiles_calendar_token_idx on profiles (calendar_token);

-- ---------------------------------------------------------------- weekly planning
alter table staff_tasks add column kind text not null default 'task'
  check (kind in ('task', 'bug', 'issue', 'feature', 'design', 'marketing', 'content', 'research', 'admin'));
-- Monday (YYYY-MM-DD) of the week the task is planned for; null = backlog.
alter table staff_tasks add column week_of text;
alter table staff_tasks add column link text;
create index if not exists staff_tasks_week_idx on staff_tasks (week_of, assignee_id);

alter table staff_goals add column period text not null default 'custom'
  check (period in ('week', 'month', 'quarter', 'custom'));
alter table staff_goals add column week_of text;
-- Goals that count themselves from the CRM: 'leads_added' | 'calls_logged' |
-- 'meetings_booked' | 'leads_won' | 'tasks_done'. null = updated by hand.
alter table staff_goals add column auto_metric text;
create index if not exists staff_goals_week_idx on staff_goals (week_of, owner_id);

-- ---------------------------------------------------------------- deals & commission
alter table crm_leads add column deal_value real;
alter table crm_leads add column advance_percent real;
alter table crm_leads add column advance_received_at text;
-- After a lead is won: landed -> advance_received -> in_progress -> completed (or cancelled).
alter table crm_leads add column project_stage text
  check (project_stage is null or project_stage in ('landed', 'advance_received', 'in_progress', 'completed', 'cancelled'));
alter table crm_leads add column commission_amount real;
alter table crm_leads add column meeting_at text;

alter table crm_activities add column direction text;
alter table crm_activities add column duration_seconds integer;
alter table crm_activities add column recording_url text;
alter table crm_activities add column provider text;
alter table crm_activities add column provider_call_id text;

-- Referral jobs, kept separate from the cold-outreach list.
create table if not exists "crm_referrals" (
  "id" TEXT PRIMARY KEY,
  "referrer_name" TEXT NOT NULL,
  "referrer_contact" TEXT,
  "referrer_type" TEXT NOT NULL DEFAULT 'client' CHECK ("referrer_type" IN ('client', 'partner', 'friend', 'outside', 'other')),
  "referrer_client_id" TEXT REFERENCES "clients" ("id") ON DELETE SET NULL,
  "prospect_name" TEXT NOT NULL,
  "prospect_contact" TEXT,
  "job" TEXT,
  "notes" TEXT,
  "value" REAL,
  "status" TEXT NOT NULL DEFAULT 'new' CHECK ("status" IN ('new', 'contacted', 'in_talks', 'won', 'completed', 'lost')),
  "reward_note" TEXT,
  "lead_id" TEXT REFERENCES "crm_leads" ("id") ON DELETE SET NULL,
  "created_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Calls reported by a phone system (Exotel, MyOperator, Superfone...) via webhook.
create table if not exists "telephony_calls" (
  "id" TEXT PRIMARY KEY,
  "provider" TEXT NOT NULL DEFAULT 'generic',
  "provider_call_id" TEXT,
  "direction" TEXT NOT NULL DEFAULT 'outbound',
  "from_number" TEXT,
  "to_number" TEXT,
  "status" TEXT,
  "started_at" TEXT,
  "duration_seconds" INTEGER,
  "recording_url" TEXT,
  "agent_id" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "lead_id" TEXT REFERENCES "crm_leads" ("id") ON DELETE SET NULL,
  "activity_id" TEXT REFERENCES "crm_activities" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists telephony_calls_provider_idx on telephony_calls (provider, provider_call_id);

-- ---------------------------------------------------------------- pay
create table if not exists "payroll_entries" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT NOT NULL REFERENCES "profiles" ("id") ON DELETE CASCADE,
  -- YYYY-MM the payment belongs to.
  "period" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'salary' CHECK ("kind" IN ('salary', 'stipend', 'commission', 'incentive', 'allowance', 'bonus', 'reimbursement', 'deduction')),
  "label" TEXT,
  "amount" REAL NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "status" TEXT NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'scheduled', 'paid', 'on_hold', 'cancelled')),
  "pay_date" TEXT,
  "paid_at" TEXT,
  "reference" TEXT,
  "notes" TEXT,
  "lead_id" TEXT REFERENCES "crm_leads" ("id") ON DELETE SET NULL,
  "created_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists payroll_entries_user_idx on payroll_entries (user_id, period);
create unique index if not exists payroll_commission_lead_idx on payroll_entries (lead_id, user_id) where kind = 'commission';

-- ---------------------------------------------------------------- calendar
create table if not exists "calendar_events" (
  "id" TEXT PRIMARY KEY,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "kind" TEXT NOT NULL DEFAULT 'event' CHECK ("kind" IN ('event', 'meeting', 'sales_meeting', 'client_meeting', 'deadline', 'holiday', 'reminder', 'important')),
  "starts_at" TEXT NOT NULL,
  "ends_at" TEXT,
  "all_day" INTEGER NOT NULL DEFAULT 0,
  "location" TEXT,
  "meeting_url" TEXT,
  -- Who sees it: everyone on the team, employees and up (no interns),
  -- managers, the sales team (crm permission), only the people listed, or only the creator.
  "audience" TEXT NOT NULL DEFAULT 'everyone' CHECK ("audience" IN ('everyone', 'staff', 'managers', 'sales', 'people', 'private')),
  "attendee_ids" TEXT NOT NULL DEFAULT '[]',
  "lead_id" TEXT REFERENCES "crm_leads" ("id") ON DELETE SET NULL,
  "client_id" TEXT REFERENCES "clients" ("id") ON DELETE SET NULL,
  "created_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists calendar_events_start_idx on calendar_events (starts_at);

-- ---------------------------------------------------------------- letter e-signatures
create table if not exists "signature_requests" (
  "id" TEXT PRIMARY KEY,
  "letter_id" TEXT NOT NULL REFERENCES "letters" ("id") ON DELETE CASCADE,
  "signer_name" TEXT NOT NULL,
  "signer_email" TEXT NOT NULL,
  "signer_phone" TEXT NOT NULL,
  "signer_title" TEXT,
  -- Which [[signature]] area (0-based) the signature goes into.
  "anchor" INTEGER NOT NULL DEFAULT 0,
  -- SHA-256 of the link token; the token itself is only ever in the email.
  "token_hash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'viewed', 'signed', 'declined', 'cancelled')),
  "otp_hash" TEXT,
  "otp_expires_at" TEXT,
  "otp_attempts" INTEGER NOT NULL DEFAULT 0,
  "otp_sent_count" INTEGER NOT NULL DEFAULT 0,
  "email_verified_at" TEXT,
  "signature_url" TEXT,
  "signature_method" TEXT,
  "signed_name" TEXT,
  "signed_at" TEXT,
  "signed_ip" TEXT,
  "signed_user_agent" TEXT,
  "geo_lat" REAL,
  "geo_lng" REAL,
  "geo_accuracy" REAL,
  "geo_status" TEXT,
  "ip_city" TEXT,
  "ip_country" TEXT,
  -- SHA-256 of the letter text the signer saw; shows later edits on the certificate.
  "document_hash" TEXT,
  "decline_reason" TEXT,
  "viewed_at" TEXT,
  "expires_at" TEXT NOT NULL,
  "created_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists signature_requests_token_idx on signature_requests (token_hash);
create index if not exists signature_requests_letter_idx on signature_requests (letter_id);

-- ---------------------------------------------------------------- portfolio & products
create table if not exists "work_categories" (
  "id" TEXT PRIMARY KEY,
  "slug" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "description" TEXT,
  "order" INTEGER NOT NULL DEFAULT 0,
  "active" INTEGER NOT NULL DEFAULT 1,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists work_categories_slug_idx on work_categories (slug);

insert or ignore into work_categories (id, slug, label, "order") values
  ('cat-websites', 'websites', 'Websites', 1),
  ('cat-landing', 'landing-pages', 'Landing pages', 2),
  ('cat-brand', 'brand-identity', 'Brand identity', 3),
  ('cat-graphic', 'graphic-design', 'Graphic design', 4),
  ('cat-stationery', 'stationery', 'Stationery & print', 5),
  ('cat-social', 'social-media', 'Social media', 6),
  ('cat-apps', 'apps-software', 'Apps & software', 7);

-- How a project is shown: website preview, design / identity gallery, or a product.
alter table projects add column kind text not null default 'website'
  check (kind in ('website', 'landing_page', 'brand_identity', 'graphic_design', 'app', 'product'));
alter table projects add column live_url text;
alter table projects add column video_url text;
alter table projects add column gallery text not null default '[]';
alter table projects add column client_name text;

-- Lynvo's own products (shown on lynvo.tech/products).
create table if not exists "products" (
  "id" TEXT PRIMARY KEY,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "tagline" TEXT,
  "description" TEXT,
  "category" TEXT,
  "built_for" TEXT,
  "product_url" TEXT,
  "video_url" TEXT,
  "image_url" TEXT,
  "gallery" TEXT NOT NULL DEFAULT '[]',
  "status" TEXT NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft', 'published')),
  "featured" INTEGER NOT NULL DEFAULT 0,
  "order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists products_slug_idx on products (slug);

-- Reviews: what the client worked with us on.
alter table reviews add column project_label text;
