-- Fixed campaign labels only; no visitor records or identifiers. Historical counts are not backfilled.
CREATE TABLE IF NOT EXISTS diagnostic_campaign_counts (
  environment text NOT NULL,
  hour timestamptz NOT NULL,
  campaign text NOT NULL,
  event_name text NOT NULL,
  browser_context text NOT NULL,
  is_test boolean NOT NULL,
  total bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (environment, hour, campaign, event_name, browser_context, is_test)
);
INSERT INTO schema_migrations (id) VALUES ('012_campaign_load_counts') ON CONFLICT DO NOTHING;
