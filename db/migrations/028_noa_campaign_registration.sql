-- Register the paused four-cell Noa experiment for measurement only.
-- No spend is recorded here and no campaign is activated by this migration.
-- WhatsApp campaign 52612780302723: Studio is wa_ad_a and Carwash is wa_ad_b.
-- Website campaign 52612780317123: Studio noa_hook_a is site_ad_a and Carwash noa_hook_b is site_ad_b.
-- The window starts at registration and lasts the planned 72 hours.
-- At activation, reset starts_at and ends_at to the actual delivery window and set delivery from Meta.
INSERT INTO noa_media_flights(environment,campaign,channel,starts_at,ends_at,budget_ils,delivery,checked_at,spend_ils,impressions,metrics_at,is_test)
VALUES
  ('production','52612780302723','wa_ad',now(),now()+interval '72 hours',600,'PAUSED',now(),NULL,NULL,NULL,false),
  ('production','52612780317123','site_ad',now(),now()+interval '72 hours',600,'PAUSED',now(),NULL,NULL,NULL,false)
ON CONFLICT(environment,campaign) DO NOTHING;
INSERT INTO noa_campaign_ads(environment,campaign,ad,arm,spend_ils,metrics_at,qa)
VALUES
  ('production','52612780302723','52612780500723','wa_ad_a',NULL,NULL,false),
  ('production','52612780302723','52612780509523','wa_ad_b',NULL,NULL,false),
  ('production','52612780317123','52612787316923','site_ad_a',NULL,NULL,false),
  ('production','52612780317123','52612787340323','site_ad_b',NULL,NULL,false)
ON CONFLICT(environment,ad) DO UPDATE SET campaign=EXCLUDED.campaign,arm=EXCLUDED.arm;
INSERT INTO schema_migrations(id) VALUES ('028_noa_campaign_registration') ON CONFLICT DO NOTHING;
