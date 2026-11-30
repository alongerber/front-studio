-- Aggregate operational counters: no request rows or visitor identifiers.
CREATE TABLE IF NOT EXISTS diagnostic_counts (
  environment text NOT NULL,
  hour timestamptz NOT NULL,
  event_name text NOT NULL,
  browser_context text NOT NULL,
  is_test boolean NOT NULL,
  total bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (environment, hour, event_name, browser_context, is_test)
);
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS report_exclusions (
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  reason text NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
);
-- Confirmed historical test identifiers are entered through the private database, never committed to the public repository.
CREATE OR REPLACE VIEW reporting_sessions AS
SELECT s.* FROM sessions s
WHERE COALESCE(s.first_touch->>'utm_source','') <> 'qa' AND COALESCE(s.last_touch->>'utm_source','') <> 'qa'
AND NOT EXISTS (SELECT 1 FROM report_exclusions x WHERE x.entity_type='session' AND x.entity_id=s.session_id);
CREATE OR REPLACE VIEW reporting_conversations AS
SELECT c.* FROM conversations c WHERE NOT c.is_test
AND NOT EXISTS (SELECT 1 FROM report_exclusions x WHERE (x.entity_type='conversation' AND x.entity_id=c.conversation_id) OR (x.entity_type='session' AND x.entity_id=c.session_id) OR (x.entity_type='order' AND x.entity_id=c.order_id))
AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.session_id=c.session_id AND (s.first_touch->>'utm_source'='qa' OR s.last_touch->>'utm_source'='qa'));
CREATE OR REPLACE VIEW reporting_events AS
SELECT e.* FROM events e
WHERE NOT EXISTS (SELECT 1 FROM report_exclusions x WHERE (x.entity_type='session' AND x.entity_id=e.session_id) OR (x.entity_type='conversation' AND x.entity_id=e.conversation_id) OR (x.entity_type='order' AND x.entity_id=e.order_id))
AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.session_id=e.session_id AND (s.first_touch->>'utm_source'='qa' OR s.last_touch->>'utm_source'='qa'))
AND NOT EXISTS (SELECT 1 FROM conversations c WHERE c.conversation_id=e.conversation_id AND c.is_test);
CREATE OR REPLACE VIEW reporting_orders AS
SELECT o.* FROM orders o
WHERE NOT EXISTS (SELECT 1 FROM report_exclusions x WHERE (x.entity_type='order' AND x.entity_id=o.order_id) OR (x.entity_type='session' AND x.entity_id=o.session_id))
AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.session_id=o.session_id AND (s.first_touch->>'utm_source'='qa' OR s.last_touch->>'utm_source'='qa'));
INSERT INTO schema_migrations (id) VALUES ('010_funnel_diagnostics') ON CONFLICT DO NOTHING;
