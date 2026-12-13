-- 0014: archive leads that are closed, unreachable, declined or not worth chasing.
-- Archived leads are hidden from every list and count (Leads, pipeline, call
-- mode, follow-up badges) but kept, so they still block duplicates and can be
-- restored with one click.
alter table crm_leads add column "archived_at" TEXT;
alter table crm_leads add column "archive_reason" TEXT;
create index if not exists crm_leads_archived_idx on crm_leads (archived_at);
