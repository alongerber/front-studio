-- Channel-specific records; never counted as website visits, purchases or qualified leads.
CREATE TABLE IF NOT EXISTS wa_chats (
  environment text NOT NULL,
  contact_id text NOT NULL,
  phone text,
  bsuid text,
  conversation_id text,
  last_inbound_at timestamptz,
  paused_until timestamptz,
  dispatch_token text,
  dispatch_until timestamptz,
  is_test boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (environment, contact_id)
);
CREATE TABLE IF NOT EXISTS wa_messages (
  environment text NOT NULL,
  id text NOT NULL,
  contact_id text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in','out','owner')),
  body text,
  message_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL,
  conversation_id text,
  provider_id text,
  delivery_status text,
  error text,
  related_ids jsonb,
  is_test boolean NOT NULL DEFAULT false,
  PRIMARY KEY (environment, id)
);
CREATE INDEX IF NOT EXISTS wa_messages_contact_time ON wa_messages (environment, contact_id, created_at);
CREATE INDEX IF NOT EXISTS wa_messages_provider ON wa_messages (environment, provider_id);
CREATE TABLE IF NOT EXISTS wa_reply_claims (
  environment text NOT NULL,
  user_message_id text NOT NULL,
  reply_id text NOT NULL,
  PRIMARY KEY (environment, user_message_id)
);
INSERT INTO schema_migrations (id) VALUES ('013_whatsapp_bridge') ON CONFLICT DO NOTHING;
