-- LYNVO mailboxes, portfolio sources and content clean-up.
--
-- 1. Mailboxes: Cloudflare Email Routing sends every @lynvo.studio and
--    @lynvo.tech message to the Worker (catch-all -> Worker); worker.ts stores
--    it here and the team reads and replies in the app (/staff/mail). Replies
--    go out through Resend from the mailbox address.
--    Access: the owner of a personal mailbox, anyone listed in
--    mailbox_members, anyone whose job role is in job_roles, and anyone at or
--    above min_role. Super admins see every mailbox.
-- 2. projects.source_ref: which quote / invoice / engagement a portfolio
--    entry was drafted from ("billing:<id>", "engagement:<id>", "lead:<id>").
-- 3. Content: the team page showed staff profiles named after their email
--    address; seed placeholder projects and a self-written review are taken
--    off the public site (kept as drafts, nothing is deleted).

create table if not exists "mailboxes" (
  "id" TEXT PRIMARY KEY,
  "address" TEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "purpose" TEXT,
  "kind" TEXT NOT NULL DEFAULT 'shared' CHECK ("kind" IN ('shared', 'personal')),
  "owner_id" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "min_role" TEXT,
  "job_roles" TEXT NOT NULL DEFAULT '[]',
  "forward_to" TEXT,
  "signature" TEXT,
  "catch_all" INTEGER NOT NULL DEFAULT 0,
  "active" INTEGER NOT NULL DEFAULT 1,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists mailboxes_address_idx on mailboxes (lower(address));

create table if not exists "mailbox_members" (
  "id" TEXT PRIMARY KEY,
  "mailbox_id" TEXT NOT NULL REFERENCES "mailboxes" ("id") ON DELETE CASCADE,
  "profile_id" TEXT NOT NULL REFERENCES "profiles" ("id") ON DELETE CASCADE,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists mailbox_members_pair_idx on mailbox_members (mailbox_id, profile_id);
create index if not exists mailbox_members_profile_idx on mailbox_members (profile_id);

create table if not exists "mail_messages" (
  "id" TEXT PRIMARY KEY,
  "mailbox_id" TEXT NOT NULL REFERENCES "mailboxes" ("id") ON DELETE CASCADE,
  "direction" TEXT NOT NULL CHECK ("direction" IN ('in', 'out')),
  "folder" TEXT NOT NULL DEFAULT 'inbox' CHECK ("folder" IN ('inbox', 'sent', 'archive', 'spam', 'trash')),
  "from_address" TEXT NOT NULL,
  "from_name" TEXT,
  "to_addresses" TEXT NOT NULL DEFAULT '[]',
  "cc_addresses" TEXT NOT NULL DEFAULT '[]',
  "reply_to" TEXT,
  "subject" TEXT NOT NULL DEFAULT '',
  "text_body" TEXT,
  "html_body" TEXT,
  "snippet" TEXT,
  "message_id" TEXT,
  "in_reply_to" TEXT,
  "thread_id" TEXT,
  "attachments" TEXT NOT NULL DEFAULT '[]',
  "raw_key" TEXT,
  "read_at" TEXT,
  "starred" INTEGER NOT NULL DEFAULT 0,
  "sent_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "received_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists mail_messages_box_idx on mail_messages (mailbox_id, folder, received_at);
create index if not exists mail_messages_thread_idx on mail_messages (thread_id);
create index if not exists mail_messages_message_id_idx on mail_messages (message_id);

-- Shared mailboxes by role. Partners (junior partner and up) see the shared ones.
insert or ignore into mailboxes (id, address, display_name, purpose, kind, min_role, job_roles, catch_all) values
  ('mbx-contact',  'contact@lynvo.tech',    'LYNVO',              'Website contact form and general enquiries. Also receives mail sent to addresses that do not exist yet.', 'shared', 'junior_partner', '["marketing","sales","partner"]', 1),
  ('mbx-hello',    'hello@lynvo.studio',    'LYNVO Studio',       'Studio enquiries and replies to outreach (websites, branding, SEO).', 'shared', 'junior_partner', '["marketing","sales","content_writer","partner"]', 0),
  ('mbx-sales',    'sales@lynvo.studio',    'LYNVO Sales',        'Cold outreach and proposals, India and international.', 'shared', 'junior_partner', '["marketing","sales","partner"]', 0),
  ('mbx-support',  'support@lynvo.tech',    'LYNVO Support',      'Client support for websites, apps and software.', 'shared', 'junior_partner', '["web_developer","software_developer","partner"]', 0),
  ('mbx-security', 'security@lynvo.tech',   'LYNVO Security',     'VAPT engagements, audit reports and vulnerability disclosures.', 'shared', 'admin', '[]', 0),
  ('mbx-design',   'design@lynvo.studio',   'LYNVO Design',       'Design briefs, brand assets and print vendors.', 'shared', 'junior_partner', '["graphic_designer","ui_designer"]', 0),
  ('mbx-careers',  'careers@lynvo.studio',  'LYNVO Careers',      'Job and internship applications.', 'shared', 'admin', '[]', 0),
  ('mbx-accounts', 'accounts@lynvo.studio', 'LYNVO Accounts',     'Invoices, payments, GST and the CA.', 'shared', 'admin', '[]', 0);

-- Personal mailboxes for the current team (firstname@lynvo.studio).
insert or ignore into mailboxes (id, address, display_name, purpose, kind, owner_id)
select 'mbx-p-' || p.id,
       lower(substr(trim(p.display_name), 1, instr(trim(p.display_name) || ' ', ' ') - 1)) || '@lynvo.studio',
       trim(p.display_name),
       'Personal mailbox',
       'personal',
       p.id
from profiles p
where p.role <> 'client' and p.is_active = 1 and p.display_name is not null and p.display_name not like '%@%';

alter table projects add column source_ref text;
create index if not exists projects_source_ref_idx on projects (source_ref);

-- Real names instead of email addresses (the public team page showed them).
update profiles set display_name = 'Ivo Pereira', title = coalesce(title, 'Founder')
  where id = '44b34cd7-ddbb-46ff-b59c-fa8edcac2e0e' and display_name like '%@%';
update profiles set display_name = 'Pritesh Naik'
  where id = '4b61d4d5-f834-4af6-8b8e-9ea575abfc43' and display_name like '%@%';
insert or ignore into mailboxes (id, address, display_name, purpose, kind, owner_id)
select 'mbx-p-' || id, 'ivo@lynvo.studio', 'Ivo Pereira', 'Personal mailbox', 'personal', id
from profiles where id = '44b34cd7-ddbb-46ff-b59c-fa8edcac2e0e';
insert or ignore into mailboxes (id, address, display_name, purpose, kind, owner_id)
select 'mbx-p-' || id, 'pritesh@lynvo.studio', 'Pritesh Naik', 'Personal mailbox', 'personal', id
from profiles where id = '4b61d4d5-f834-4af6-8b8e-9ea575abfc43';

-- Placeholder portfolio entries and the self-written review from the original
-- seed: hidden from the public site until real, approved work replaces them.
update projects set status = 'draft', featured = 0
  where slug in ('e-commerce-platform', 'fintech-startup-branding', 'saas-product-dashboard', 'nft-marketplace-dapp');
update reviews set status = 'pending' where author_name = 'LYNVO';
