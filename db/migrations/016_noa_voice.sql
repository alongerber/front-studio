ALTER TABLE wa_chats ADD COLUMN IF NOT EXISTS noa_route_id text;
ALTER TABLE wa_chats ADD COLUMN IF NOT EXISTS noa_route_changed_at timestamptz;
INSERT INTO schema_migrations (id) VALUES ('016_noa_voice') ON CONFLICT DO NOTHING;
