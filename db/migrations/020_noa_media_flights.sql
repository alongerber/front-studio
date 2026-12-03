CREATE TABLE IF NOT EXISTS noa_media_flights (
  environment text NOT NULL,
  campaign text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('site_ad','wa_ad')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  budget_ils numeric(12,2) NOT NULL CHECK (budget_ils > 0),
  delivery text NOT NULL,
  checked_at timestamptz NOT NULL,
  spend_ils numeric(12,2) CHECK (spend_ils >= 0),
  impressions bigint CHECK (impressions >= 0),
  metrics_at timestamptz,
  PRIMARY KEY(environment,campaign)
);
INSERT INTO schema_migrations(id) VALUES ('020_noa_media_flights') ON CONFLICT DO NOTHING;
