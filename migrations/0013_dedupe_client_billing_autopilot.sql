-- 0013: one record per business (lead keys), client payment preferences,
-- maintenance plans with a free period, automatic reminders, and the weekly
-- AI content autopilot with partner approval.

-- ---------------------------------------------------------------- lead de-duplication
-- Every phone, email, website domain and business name+city of a lead is a
-- key. A key belongs to one lead only, so a second record for the same
-- business or person can't be created: it is merged into the first instead.
create table if not exists "lead_keys" (
  "key" TEXT PRIMARY KEY,
  "lead_id" TEXT NOT NULL REFERENCES "crm_leads" ("id") ON DELETE CASCADE,
  "kind" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists lead_keys_lead_idx on lead_keys (lead_id);

-- ---------------------------------------------------------------- clients: how they pay and hear from us
-- JSON array of allowed methods: bank_transfer, upi, cheque, cash, card, gateway.
alter table clients add column "payment_methods" TEXT NOT NULL DEFAULT '["bank_transfer","upi"]';
alter table clients add column "preferred_payment" TEXT;
-- JSON array of channels for reminders and notices: email, whatsapp, sms.
alter table clients add column "notify_channels" TEXT NOT NULL DEFAULT '["email"]';
alter table clients add column "reminders_paused" INTEGER NOT NULL DEFAULT 0;
alter table clients add column "country" TEXT;

-- ---------------------------------------------------------------- maintenance plans
-- A plan is a client_subscription. Maintenance is free until free_until
-- (go-live + 3 months by default); the first invoice is raised then, and every
-- cycle after (monthly / quarterly / half-yearly / yearly).
alter table client_subscriptions add column "go_live_on" TEXT;
alter table client_subscriptions add column "free_until" TEXT;
alter table client_subscriptions add column "auto_invoice" INTEGER NOT NULL DEFAULT 1;
alter table client_subscriptions add column "engagement_id" TEXT REFERENCES "client_engagements" ("id") ON DELETE SET NULL;
alter table client_subscriptions add column "free_notice_sent_at" TEXT;

-- ---------------------------------------------------------------- reminders sent
-- One row per message sent, so the same reminder never goes twice.
create table if not exists "client_notifications" (
  "id" TEXT PRIMARY KEY,
  "client_id" TEXT REFERENCES "clients" ("id") ON DELETE CASCADE,
  "document_id" TEXT REFERENCES "billing_documents" ("id") ON DELETE CASCADE,
  "subscription_id" TEXT REFERENCES "client_subscriptions" ("id") ON DELETE CASCADE,
  -- invoice_issued, due_soon, due_today, overdue_3, overdue_10, overdue_30, free_ending, payment_received, manual
  "kind" TEXT NOT NULL,
  "channel" TEXT NOT NULL CHECK ("channel" IN ('email', 'whatsapp', 'sms')),
  "recipient" TEXT,
  "status" TEXT NOT NULL DEFAULT 'sent' CHECK ("status" IN ('sent', 'failed', 'skipped')),
  "error" TEXT,
  "sent_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists client_notifications_client_idx on client_notifications (client_id, created_at);
create unique index if not exists client_notifications_once_idx on client_notifications (document_id, kind, channel) where document_id is not null and kind <> 'manual';

-- ---------------------------------------------------------------- AI content autopilot
-- Drafts the AI makes each week wait here for a partner's yes or no.
alter table social_posts add column "approval" TEXT;
alter table social_posts add column "origin" TEXT;
alter table social_posts add column "format" TEXT;
alter table social_posts add column "notes" TEXT;
alter table blog_posts add column "approval" TEXT;
alter table blog_posts add column "origin" TEXT;
alter table blog_posts add column "syndication" TEXT NOT NULL DEFAULT '{}';
create index if not exists social_posts_approval_idx on social_posts (approval);
create index if not exists blog_posts_approval_idx on blog_posts (approval);
