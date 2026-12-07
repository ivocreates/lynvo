-- Portfolio clean-up, HR document layout, branded mailboxes and updates
-- subscribers.
--
-- 1. work_source_ignores: jobs from quotes / invoices / engagements / deals
--    that should not become portfolio entries (an advance or part-payment
--    invoice of a job already listed, an internal or irrelevant job...).
--    Hidden from the "to add" list; can be restored.
-- 2. staff_documents.layout: per-document print layout as JSON
--    { signatories: "both" | "first" | "second" | "none",
--      stamp: { show, x, y, size, rotate }, header/footer toggles }.
--    Empty means "use the defaults from Document formatting".
-- 3. mailboxes.branded: mail sent from this mailbox uses the LYNVO email
--    design (logo header, brand colours). On for sales, marketing, hello and
--    contact.
-- 4. subscribers + subscriber_sends: people (clients and website visitors)
--    who get new blog posts, product releases and company updates by email.

create table if not exists "work_source_ignores" (
  "id" TEXT PRIMARY KEY,
  "source_ref" TEXT NOT NULL,
  "reason" TEXT NOT NULL DEFAULT 'irrelevant',
  "note" TEXT,
  "ignored_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists work_source_ignores_ref_idx on work_source_ignores (source_ref);

alter table staff_documents add column layout text not null default '{}';

alter table mailboxes add column branded integer not null default 0;
update mailboxes set branded = 1
  where lower(address) like 'sales@%' or lower(address) like 'marketing@%'
     or lower(address) like 'hello@%' or lower(address) like 'contact@%';

create table if not exists "subscribers" (
  "id" TEXT PRIMARY KEY,
  "email" TEXT NOT NULL,
  "name" TEXT,
  "client_id" TEXT REFERENCES "clients" ("id") ON DELETE SET NULL,
  "topics" TEXT NOT NULL DEFAULT '["blog","products","updates"]',
  "status" TEXT NOT NULL DEFAULT 'active' CHECK ("status" IN ('active', 'unsubscribed')),
  "source" TEXT NOT NULL DEFAULT 'manual',
  "token" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists subscribers_email_idx on subscribers (lower(email));
create unique index if not exists subscribers_token_idx on subscribers (token);

create table if not exists "subscriber_sends" (
  "id" TEXT PRIMARY KEY,
  "topic" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "body" TEXT NOT NULL DEFAULT '',
  "link_url" TEXT,
  "source_ref" TEXT,
  "recipients" INTEGER NOT NULL DEFAULT 0,
  "delivered" INTEGER NOT NULL DEFAULT 0,
  "sent_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists subscriber_sends_source_idx on subscriber_sends (source_ref);
