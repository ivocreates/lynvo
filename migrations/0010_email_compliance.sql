-- Email compliance for outreach, in India and abroad (CAN-SPAM, GDPR/PECR,
-- CASL, the Australian Spam Act; Gmail/Yahoo bulk-sender rules).
--
-- 1. email_suppressions: the do-not-contact list. Anyone who opts out (the
--    link in an outreach email, a one-click unsubscribe, replying
--    "unsubscribe", or added by hand) is never emailed again from a
--    mailbox, the CRM or subscriber updates. Kept permanently as proof.
-- 2. mailboxes.outreach: mail from this mailbox is commercial outreach.
--    It gets the sender's postal address, an opt-out link and
--    List-Unsubscribe headers, and the do-not-contact list is checked
--    before sending. On for sales, marketing and hello.

create table if not exists "email_suppressions" (
  "id" TEXT PRIMARY KEY,
  "email" TEXT NOT NULL,
  "reason" TEXT NOT NULL DEFAULT 'opt_out' CHECK ("reason" IN ('opt_out', 'reply', 'complaint', 'bounce', 'manual')),
  "source" TEXT,
  "note" TEXT,
  "created_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists email_suppressions_email_idx on email_suppressions (lower(email));

alter table mailboxes add column outreach integer not null default 0;
update mailboxes set outreach = 1
  where lower(address) like 'sales@%' or lower(address) like 'marketing@%' or lower(address) like 'hello@%';
