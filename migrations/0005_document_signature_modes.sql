-- How an HR document is signed, and an audit trail of the signature.
--
-- signature_mode (chosen by the admin per document; only used when
-- signature_required = 1):
--   'upload' – the recipient uploads an image of their signature
--   'esign'  – the recipient signs on screen (draw or type) and confirms
--              their full name and consent
--   'any'    – the recipient chooses either way
--
-- recipient_signature_method records what was actually used
-- ('upload' | 'draw' | 'type'); recipient_signature_name is the full name the
-- signer confirmed; recipient_signature_ip is the request IP at signing time.

alter table staff_documents add column signature_mode text not null default 'any'
  check (signature_mode in ('upload', 'esign', 'any'));
alter table staff_documents add column recipient_signature_method text;
alter table staff_documents add column recipient_signature_name text;
alter table staff_documents add column recipient_signature_ip text;
