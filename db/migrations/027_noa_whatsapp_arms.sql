ALTER TABLE noa_campaign_ads
  DROP CONSTRAINT IF EXISTS noa_campaign_ads_arm_check,
  ADD CONSTRAINT noa_campaign_ads_arm_check CHECK (arm IN ('site_ad_a','site_ad_b','wa_ad_a','wa_ad_b'));
INSERT INTO schema_migrations(id) VALUES ('027_noa_whatsapp_arms') ON CONFLICT DO NOTHING;
