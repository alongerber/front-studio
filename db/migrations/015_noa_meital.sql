CREATE TABLE IF NOT EXISTS noa_dialogs (
  environment text NOT NULL,
  session_hash text NOT NULL,
  turns jsonb NOT NULL DEFAULT '[]',
  claim text,
  claim_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (environment,session_hash)
);
CREATE TABLE IF NOT EXISTS noa_model_usage (
  environment text NOT NULL,
  usage_day date NOT NULL DEFAULT CURRENT_DATE,
  requests integer NOT NULL DEFAULT 0,
  PRIMARY KEY (environment,usage_day)
);
ALTER TABLE wa_chats ADD COLUMN IF NOT EXISTS noa_pilot_eligible boolean NOT NULL DEFAULT false;
ALTER TABLE wa_chats ADD COLUMN IF NOT EXISTS noa_pilot_active boolean NOT NULL DEFAULT false;
INSERT INTO schema_migrations (id) VALUES ('015_noa_meital') ON CONFLICT DO NOTHING;
