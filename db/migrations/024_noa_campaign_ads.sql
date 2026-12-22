ALTER TABLE noa_media_flights ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;

-- One cumulative Meta snapshot per ad. A missing cost or arm has no inferred value.
CREATE TABLE IF NOT EXISTS noa_campaign_ads (
  environment text NOT NULL,
  campaign text NOT NULL,
  ad text NOT NULL CHECK (ad ~ '^[0-9]{5,22}$'),
  arm text CHECK (arm IN ('site_ad_a','site_ad_b')),
  spend_ils numeric(12,2) CHECK (spend_ils >= 0 AND spend_ils < 'Infinity'::numeric),
  metrics_at timestamptz,
  qa boolean NOT NULL DEFAULT false,
  PRIMARY KEY (environment,ad),
  FOREIGN KEY (environment,campaign) REFERENCES noa_media_flights(environment,campaign),
  CHECK (spend_ils IS NULL OR metrics_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS noa_ads_by_campaign ON noa_campaign_ads(environment,campaign);
CREATE INDEX IF NOT EXISTS noa_links_by_order ON wa_checkout_links(environment,order_id) WHERE order_id IS NOT NULL;

-- Preserve the old website allowlist only where that historical flight actually exists.
-- The two ads ran on different days. Neither is evidence of a particular experiment arm.
INSERT INTO noa_campaign_ads (environment,campaign,ad)
SELECT environment,campaign,ad FROM noa_media_flights
CROSS JOIN (VALUES ('120253469089810391'),('120253469091030391')) AS old_ads(ad)
WHERE campaign='120253469086080391' AND channel='site_ad'
ON CONFLICT DO NOTHING;
INSERT INTO schema_migrations(id) VALUES ('024_noa_campaign_ads') ON CONFLICT DO NOTHING;
