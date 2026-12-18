-- Store the version of the actual reply and the customer's explicit approval, not a model verdict.
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS noa_draft_code text;
ALTER TABLE wa_checkout_links ADD COLUMN IF NOT EXISTS noa_draft_id text;
ALTER TABLE wa_checkout_links ADD COLUMN IF NOT EXISTS noa_approval_id text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS noa_draft_approved_at timestamptz;
CREATE INDEX IF NOT EXISTS wa_noa_drafts ON wa_messages(environment,contact_id,conversation_id,created_at DESC)
  WHERE noa_draft_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS wa_checkout_noa_draft ON wa_checkout_links(environment,contact_id,noa_draft_id)
  WHERE noa_draft_id IS NOT NULL;
INSERT INTO schema_migrations (id) VALUES ('022_noa_warm_whatsapp') ON CONFLICT DO NOTHING;
