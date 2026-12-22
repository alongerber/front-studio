ALTER TABLE wa_chats ADD COLUMN IF NOT EXISTS opted_out_at timestamptz;
ALTER TABLE wa_chats ADD COLUMN IF NOT EXISTS handoff_at timestamptz;
ALTER TABLE wa_chats ADD COLUMN IF NOT EXISTS handoff_reason text;
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS noa_brief_quote text;
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS noa_action_quote text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS noa_delivery_url text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS noa_revision_notes text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS noa_accounting_ref text;

INSERT INTO schema_migrations (id) VALUES ('023_noa_launch') ON CONFLICT DO NOTHING;
