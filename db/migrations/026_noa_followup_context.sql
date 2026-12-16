-- The opt-in remains immutable. Track the unanswered reply independently.
ALTER TABLE noa_followups ADD COLUMN IF NOT EXISTS context_message_id text;
ALTER TABLE noa_followups ADD COLUMN IF NOT EXISTS revision_allowed boolean NOT NULL DEFAULT false;
INSERT INTO schema_migrations(id) VALUES('026_noa_followup_context') ON CONFLICT DO NOTHING;
