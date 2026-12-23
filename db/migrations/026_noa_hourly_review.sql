CREATE TABLE IF NOT EXISTS noa_sales_review_runs (
  environment text NOT NULL,
  review_hour timestamptz NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  result jsonb,
  PRIMARY KEY (environment, review_hour)
);
INSERT INTO schema_migrations(id) VALUES ('026_noa_hourly_review') ON CONFLICT DO NOTHING;
