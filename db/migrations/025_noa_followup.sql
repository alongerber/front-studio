-- One consented, conversation-specific reminder. No backfill and no separate copy of contact details.
CREATE TABLE IF NOT EXISTS noa_followups (
 environment text NOT NULL,
 route_id text NOT NULL,
 contact_id text NOT NULL,
 consent_message_id text NOT NULL,
 consented_at timestamptz NOT NULL,
 due_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','preparing','sending','sent','cancelled','expired','failed','uncertain')),
 claim text,
 prepare_until timestamptz,
 outbound_id text,
 result_code text,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(environment,route_id),
 UNIQUE(environment,consent_message_id),
 CHECK (due_at < expires_at)
);
CREATE INDEX IF NOT EXISTS noa_followups_due ON noa_followups(environment,status,due_at)
 WHERE status IN ('queued','preparing');
INSERT INTO schema_migrations(id) VALUES('025_noa_followup') ON CONFLICT DO NOTHING;
