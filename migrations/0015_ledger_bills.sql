-- 0015: keep the bill (PDF or photo) with an expense entry. Files live in R2
-- under private/bills/, which the public /media route never serves; only the
-- signed-in /admin/accounts/bill/<id> route does, for people with Accounts access.
alter table ledger_entries add column "attachment_key" TEXT;
alter table ledger_entries add column "attachment_name" TEXT;
