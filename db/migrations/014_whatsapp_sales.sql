ALTER TABLE wa_chats ADD COLUMN IF NOT EXISTS sales_version text;
ALTER TABLE wa_chats ADD COLUMN IF NOT EXISTS conversation_started_at timestamptz;
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS message_type text NOT NULL DEFAULT 'text';
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS asset_id text;
CREATE TABLE IF NOT EXISTS wa_customers (
  environment text NOT NULL,
  contact_id text NOT NULL,
  facts jsonb NOT NULL DEFAULT '{}'::jsonb,
  analysis jsonb NOT NULL DEFAULT '{}'::jsonb,
  analyzed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (environment, contact_id),
  FOREIGN KEY (environment, contact_id) REFERENCES wa_chats(environment, contact_id)
);
CREATE TABLE IF NOT EXISTS wa_customer_updates (
  id bigserial PRIMARY KEY,
  environment text NOT NULL,
  contact_id text NOT NULL,
  message_id text NOT NULL,
  facts jsonb NOT NULL,
  analysis jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wa_checkout_links (
  id uuid PRIMARY KEY,
  environment text NOT NULL,
  contact_id text NOT NULL,
  order_id text REFERENCES orders(order_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  revoked_at timestamptz,
  FOREIGN KEY (environment, contact_id) REFERENCES wa_chats(environment, contact_id)
);
CREATE INDEX IF NOT EXISTS wa_checkout_contact ON wa_checkout_links (environment,contact_id,created_at);
INSERT INTO schema_migrations (id) VALUES ('014_whatsapp_sales') ON CONFLICT DO NOTHING;
