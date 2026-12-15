CREATE TABLE IF NOT EXISTS noa_revenue_meta_daily (
 environment text NOT NULL, day date NOT NULL, ad text NOT NULL, campaign text NOT NULL,
 channel text NOT NULL CHECK(channel IN ('site_ad','wa_ad')),
 spend numeric(12,2), impressions integer, reach integer, outbound integer, landing integer,
 video_3s integer, video_complete integer, conversations integer,
 checked_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(environment,day,ad)
);
INSERT INTO schema_migrations(id) VALUES ('023_noa_revenue_meta') ON CONFLICT DO NOTHING;
