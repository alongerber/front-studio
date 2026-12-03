CREATE TABLE IF NOT EXISTS noa_workshops (
  order_id text PRIMARY KEY REFERENCES orders(order_id),
  turns jsonb NOT NULL DEFAULT '[]', draft text NOT NULL DEFAULT '',
  revision integer NOT NULL DEFAULT 0, approved_at timestamptz
);
CREATE TABLE IF NOT EXISTS noa_ad_counts (
  environment text NOT NULL, day date NOT NULL, ad text NOT NULL, event text NOT NULL,
  qa boolean NOT NULL, total bigint NOT NULL DEFAULT 0,
  PRIMARY KEY(environment,day,ad,event,qa)
);
CREATE TABLE IF NOT EXISTS noa_meta_daily (
  environment text NOT NULL, day date NOT NULL, ad text NOT NULL, outbound integer NOT NULL,
  landing integer, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(environment,day,ad)
);
CREATE TABLE IF NOT EXISTS wa_delivery_receipts (
  environment text NOT NULL, provider_id text NOT NULL, status text NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(environment,provider_id)
);
INSERT INTO schema_migrations(id) VALUES ('019_noa_workshop') ON CONFLICT DO NOTHING;
