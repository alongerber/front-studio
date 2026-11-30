-- Additive: support requests keep their original behavior and references.
ALTER TABLE support_requests ADD COLUMN IF NOT EXISTS contact_name text;
ALTER TABLE support_requests ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE support_requests ADD COLUMN IF NOT EXISTS request_kind text NOT NULL DEFAULT 'support';
ALTER TABLE support_requests ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;
ALTER TABLE support_requests ADD COLUMN IF NOT EXISTS contact_consent_at timestamptz;
INSERT INTO schema_migrations (id) VALUES ('011_contact_requests') ON CONFLICT DO NOTHING;
