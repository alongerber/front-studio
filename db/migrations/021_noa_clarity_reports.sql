CREATE TABLE IF NOT EXISTS noa_clarity_reports (
  environment text NOT NULL,
  project text NOT NULL,
  checked_at timestamptz NOT NULL,
  state text NOT NULL CHECK (state IN ('ready','pending','unavailable')),
  period_start timestamptz,
  period_end timestamptz,
  sessions integer CHECK (sessions >= 0),
  scroll_percent numeric CHECK (scroll_percent BETWEEN 0 AND 100),
  dead_click_percent numeric CHECK (dead_click_percent BETWEEN 0 AND 100),
  quick_back_percent numeric CHECK (quick_back_percent BETWEEN 0 AND 100),
  PRIMARY KEY (environment,project,checked_at),
  CHECK ((state='ready' AND period_start < period_end AND period_start IS NOT NULL AND period_end IS NOT NULL
    AND num_nonnulls(sessions,scroll_percent,dead_click_percent,quick_back_percent)>0)
    OR (state<>'ready' AND num_nonnulls(period_start,period_end,sessions,scroll_percent,dead_click_percent,quick_back_percent)=0))
);
INSERT INTO schema_migrations(id) VALUES ('021_noa_clarity_reports') ON CONFLICT DO NOTHING;
