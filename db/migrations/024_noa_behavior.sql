-- Page-load-level aggregate behavior. No visitor identifiers, coordinates, input contents, URLs or recordings.
CREATE TABLE IF NOT EXISTS noa_behavior_counts (
 environment text NOT NULL, day date NOT NULL, channel text NOT NULL, ad text NOT NULL,
 browser_context text NOT NULL, qa boolean NOT NULL, event text NOT NULL, total bigint NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(environment,day,channel,ad,browser_context,qa,event)
);
INSERT INTO schema_migrations(id) VALUES ('024_noa_behavior') ON CONFLICT DO NOTHING;
