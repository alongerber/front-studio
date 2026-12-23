ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS noa_sales_review jsonb;
ALTER TABLE noa_model_usage ADD COLUMN IF NOT EXISTS sales_reviews integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS wa_noa_sales_reviews
  ON wa_messages (environment,created_at DESC)
  WHERE direction='out' AND status='accepted' AND NOT is_test AND noa_sales_review IS NOT NULL;
INSERT INTO schema_migrations(id) VALUES ('025_noa_sales_review') ON CONFLICT DO NOTHING;
