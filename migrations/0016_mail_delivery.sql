-- Delivery tracking for mail sent through Resend (bounces, complaints, delivered).
-- Filled by the Resend webhook at /api/webhooks/resend.
alter table mail_messages add column "resend_id" TEXT;
alter table mail_messages add column "delivery_status" TEXT;
alter table mail_messages add column "delivery_detail" TEXT;
create index if not exists mail_messages_resend_idx on mail_messages (resend_id);
