-- Module access, in-app connections (Meta, Telegram, Twilio, Google), WhatsApp
-- team inbox, Excel call lists, prospecting research, email sequences, Drive.

-- ---------------------------------------------------------------- module permissions
-- New keys: social, whatsapp, prospecting, call_lists, phone, drive.
-- Nobody loses access: whoever had "crm" keeps WhatsApp, prospecting, call
-- lists and phone; whoever had "website" or "crm" keeps the social studio
-- (that's who could open those pages before).
insert or ignore into role_permissions (role, permission)
  select role, p.permission from role_permissions
  cross join (select 'whatsapp' as permission union all select 'prospecting' union all select 'call_lists' union all select 'phone') p
  where role_permissions.permission = 'crm';
insert or ignore into role_permissions (role, permission)
  select distinct role, 'social' from role_permissions where permission in ('crm', 'website');

insert or ignore into staff_permissions (user_id, permission, allowed, granted_by)
  select user_id, p.permission, allowed, granted_by from staff_permissions
  cross join (select 'whatsapp' as permission union all select 'prospecting' union all select 'call_lists' union all select 'phone') p
  where staff_permissions.permission = 'crm';
insert or ignore into staff_permissions (user_id, permission, allowed, granted_by)
  select user_id, 'social', max(allowed), max(granted_by) from staff_permissions where permission in ('crm', 'website') group by user_id;

-- ---------------------------------------------------------------- connections
-- API keys and tokens pasted in LYNVO OS → Connections, encrypted with
-- AES-GCM (key derived from BETTER_AUTH_SECRET). Worker secrets with the same
-- name still work and are used when nothing is saved here.
create table if not exists "integration_secrets" (
  "name" TEXT PRIMARY KEY,
  "value" TEXT NOT NULL,
  "iv" TEXT NOT NULL,
  "hint" TEXT,
  "updated_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ---------------------------------------------------------------- WhatsApp team inbox
alter table wa_contacts add column "tags" TEXT NOT NULL DEFAULT '[]';
alter table wa_contacts add column "note" TEXT;
alter table wa_contacts add column "status" TEXT NOT NULL DEFAULT 'open';

create table if not exists "wa_quick_replies" (
  "id" TEXT PRIMARY KEY,
  "shortcut" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "created_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists wa_quick_replies_shortcut_idx on wa_quick_replies (shortcut);

create table if not exists "wa_broadcasts" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "template_name" TEXT NOT NULL,
  "template_language" TEXT NOT NULL DEFAULT 'en',
  -- JSON array of parameter sources for the template body: "{{name}}", "{{company}}" or fixed text.
  "params" TEXT NOT NULL DEFAULT '[]',
  -- JSON: { kind: 'tag' | 'all' | 'call_list' | 'lead_status', value }
  "audience" TEXT NOT NULL DEFAULT '{}',
  "status" TEXT NOT NULL DEFAULT 'queued' CHECK ("status" IN ('queued', 'sending', 'done', 'cancelled')),
  "total" INTEGER NOT NULL DEFAULT 0,
  "created_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

create table if not exists "wa_broadcast_recipients" (
  "id" TEXT PRIMARY KEY,
  "broadcast_id" TEXT NOT NULL REFERENCES "wa_broadcasts" ("id") ON DELETE CASCADE,
  "phone" TEXT NOT NULL,
  "name" TEXT,
  -- JSON array of the filled-in template parameters.
  "params" TEXT NOT NULL DEFAULT '[]',
  -- queued, sent, delivered, read, failed, skipped
  "status" TEXT NOT NULL DEFAULT 'queued',
  "wa_message_id" TEXT,
  "error" TEXT,
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists wa_broadcast_recipients_queue_idx on wa_broadcast_recipients (broadcast_id, status);
create index if not exists wa_broadcast_recipients_wamid_idx on wa_broadcast_recipients (wa_message_id);

-- ---------------------------------------------------------------- Excel call lists
create table if not exists "call_lists" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "source_file" TEXT,
  -- JSON array of the sheet's column headers, in order.
  "columns" TEXT NOT NULL DEFAULT '[]',
  "assigned_to" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "archived" INTEGER NOT NULL DEFAULT 0,
  "created_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

create table if not exists "call_list_rows" (
  "id" TEXT PRIMARY KEY,
  "list_id" TEXT NOT NULL REFERENCES "call_lists" ("id") ON DELETE CASCADE,
  "position" INTEGER NOT NULL DEFAULT 0,
  -- JSON object: the original row, header → value.
  "data" TEXT NOT NULL DEFAULT '{}',
  "name" TEXT,
  "company" TEXT,
  "phone" TEXT,
  "email" TEXT,
  "city" TEXT,
  -- The marker: new, no_answer, called, interested, follow_up, not_interested, wrong_number, converted
  "status" TEXT NOT NULL DEFAULT 'new',
  "note" TEXT,
  "follow_up_on" TEXT,
  "lead_id" TEXT REFERENCES "crm_leads" ("id") ON DELETE SET NULL,
  "updated_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists call_list_rows_list_idx on call_list_rows (list_id, position);
create index if not exists call_list_rows_status_idx on call_list_rows (list_id, status);

-- ---------------------------------------------------------------- prospecting research
alter table crm_leads add column "signals" TEXT NOT NULL DEFAULT '[]';
-- valid, risky, guess, invalid, manual (typed in by a person)
alter table crm_leads add column "email_status" TEXT;
alter table crm_leads add column "researched_at" TEXT;

-- ---------------------------------------------------------------- email sequences
create table if not exists "email_sequences" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "mailbox_id" TEXT REFERENCES "mailboxes" ("id") ON DELETE SET NULL,
  -- JSON array of { delayDays, subject, body }; step 1 has delayDays 0.
  "steps" TEXT NOT NULL DEFAULT '[]',
  "daily_limit" INTEGER NOT NULL DEFAULT 30,
  -- Sending hours in the recipient's (IST) day, and weekdays only.
  "window_start" INTEGER NOT NULL DEFAULT 10,
  "window_end" INTEGER NOT NULL DEFAULT 18,
  "weekdays_only" INTEGER NOT NULL DEFAULT 1,
  "active" INTEGER NOT NULL DEFAULT 1,
  "created_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

create table if not exists "sequence_enrollments" (
  "id" TEXT PRIMARY KEY,
  "sequence_id" TEXT NOT NULL REFERENCES "email_sequences" ("id") ON DELETE CASCADE,
  "lead_id" TEXT REFERENCES "crm_leads" ("id") ON DELETE CASCADE,
  "email" TEXT NOT NULL,
  -- Index of the next step to send.
  "step" INTEGER NOT NULL DEFAULT 0,
  "next_send_at" TEXT,
  -- active, replied, finished, stopped, opted_out, failed
  "status" TEXT NOT NULL DEFAULT 'active',
  "last_sent_at" TEXT,
  "error" TEXT,
  "enrolled_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists sequence_enrollments_once_idx on sequence_enrollments (sequence_id, email);
create index if not exists sequence_enrollments_due_idx on sequence_enrollments (status, next_send_at);
