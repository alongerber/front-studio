-- The click that opened a WhatsApp chat from an ad, and what was reported to Meta about it. Both stay empty while
-- WA_AD_EVENTS is off. No name, phone number or word of a chat is kept here.
CREATE TABLE IF NOT EXISTS wa_ad_clicks (
  environment text NOT NULL,
  contact_id text NOT NULL,
  click_id text NOT NULL,
  clicked_at timestamptz NOT NULL,
  PRIMARY KEY (environment, contact_id, click_id)
);
CREATE TABLE IF NOT EXISTS wa_ad_events (
  environment text NOT NULL,
  id text NOT NULL,
  event_name text NOT NULL,
  status text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  error text,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  PRIMARY KEY (environment, id)
);
INSERT INTO schema_migrations(id) VALUES ('032_noa_ad_events') ON CONFLICT DO NOTHING;
