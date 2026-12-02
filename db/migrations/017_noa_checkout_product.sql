-- Existing WhatsApp links remain tied to the original studio offer.
ALTER TABLE wa_checkout_links ADD COLUMN IF NOT EXISTS product text NOT NULL DEFAULT 'ad_1290';
CREATE INDEX IF NOT EXISTS wa_checkout_contact_product ON wa_checkout_links(environment,contact_id,product,created_at);
INSERT INTO schema_migrations (id) VALUES ('017_noa_checkout_product') ON CONFLICT DO NOTHING;
