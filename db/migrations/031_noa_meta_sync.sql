-- A failed poll is operational information only. It never resets a cost or starts a window.
CREATE TABLE IF NOT EXISTS noa_meta_sync (
  environment text NOT NULL,
  experiment text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  state text NOT NULL,
  last_success_at timestamptz,
  reports jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY(environment,experiment)
);
INSERT INTO schema_migrations(id) VALUES ('031_noa_meta_sync') ON CONFLICT DO NOTHING;
