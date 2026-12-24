-- A registration has no delivery window or media cost. Keep 028 and its history intact.
ALTER TABLE noa_media_flights
  ADD COLUMN IF NOT EXISTS experiment text,
  ADD COLUMN IF NOT EXISTS registered_at timestamptz,
  ALTER COLUMN starts_at DROP NOT NULL,
  ALTER COLUMN ends_at DROP NOT NULL,
  ALTER COLUMN checked_at DROP NOT NULL,
  ALTER COLUMN budget_ils DROP NOT NULL,
  DROP CONSTRAINT IF EXISTS noa_window_check,
  ADD CONSTRAINT noa_window_check CHECK (
    (experiment IS NULL AND starts_at IS NOT NULL AND ends_at IS NOT NULL
      AND checked_at IS NOT NULL AND budget_ils IS NOT NULL)
    OR (experiment IS NOT NULL AND registered_at IS NOT NULL AND (
      (starts_at IS NULL AND ends_at IS NULL AND metrics_at IS NULL AND spend_ils IS NULL AND impressions IS NULL)
      OR (starts_at IS NOT NULL AND ends_at IS NOT NULL AND checked_at IS NOT NULL
        AND ends_at=starts_at+interval '72 hours' AND checked_at>=starts_at
        AND ((metrics_at IS NULL AND spend_ils IS NULL AND impressions IS NULL)
          OR (metrics_at IS NOT NULL AND metrics_at>starts_at AND metrics_at<=ends_at AND metrics_at<=checked_at)))
    ))
  );
CREATE UNIQUE INDEX IF NOT EXISTS noa_experiment_route ON noa_media_flights(environment,experiment,channel)
  WHERE experiment IS NOT NULL AND NOT is_test;

-- Exclude only the untouched PR 32 placeholders from selection and overlap checks.
CREATE OR REPLACE VIEW noa_reporting_flights AS
SELECT * FROM noa_media_flights WHERE NOT is_test AND NOT (
  environment='production' AND campaign IN ('52612780302723','52612780317123')
  AND delivery='PAUSED' AND starts_at=checked_at AND metrics_at IS NULL
  AND spend_ils IS NULL AND impressions IS NULL
);

-- Both parent IDs verified through the campaign filters in Ads Manager.
-- No live status, activation time, budget or spend inferred from the approval message.
INSERT INTO noa_media_flights(environment,campaign,channel,experiment,registered_at,delivery)
VALUES ('production','120253770359450391','wa_ad','noa-20261224',now(),'UNKNOWN'),
       ('production','120253770514270391','site_ad','noa-20261224',now(),'UNKNOWN')
ON CONFLICT(environment,campaign) DO NOTHING;

INSERT INTO noa_campaign_ads(environment,campaign,ad,arm)
VALUES ('production','120253770359450391','120253770359440391','wa_ad_a'),
       ('production','120253770359450391','120253770446600391','wa_ad_b'),
       ('production','120253770514270391','120253770514260391','site_ad_a'),
       ('production','120253770514270391','120253770540820391','site_ad_b')
ON CONFLICT(environment,ad) DO NOTHING;
INSERT INTO schema_migrations(id) VALUES ('030_noa_verified_flights') ON CONFLICT DO NOTHING;
