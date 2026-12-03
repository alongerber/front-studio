-- Private preview fixture for QA, no payment provider or customer data.
INSERT INTO orders(order_id,token_hash,environment,status,product,amount,currency,paid_at,paid_via,brief) VALUES ('FR-QADE-MO94','395e32accaa389c31c41caca11257bab45cf3259b0ab3a5c0a74b8d7f5d9fcb1','preview','paid','noa_590',590,'ILS',now(),'qa_fixture','{"business_name":"מאפיית הדגמה","promote":"מגשי קרואסונים לישיבות צוות"}'::jsonb) ON CONFLICT DO NOTHING;
INSERT INTO report_exclusions(entity_type,entity_id,reason) VALUES ('order','FR-QADE-MO94','isolated workshop QA') ON CONFLICT DO NOTHING;
INSERT INTO schema_migrations(id) VALUES ('020_preview_workshop_fixture') ON CONFLICT DO NOTHING;
