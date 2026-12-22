-- First-party operational sales ledger. No visitor ID before a CTA. Handoff codes are generated and
-- transmitted only when the visitor elects to contact Noa; they contain no identity or click ID.
CREATE TABLE IF NOT EXISTS noa_revenue_handoffs (
 environment text NOT NULL, code text NOT NULL, ad text NOT NULL, channel text NOT NULL,
 qa boolean NOT NULL, clicked_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(environment,code)
);
CREATE TABLE IF NOT EXISTS noa_revenue_leads (
 environment text NOT NULL, route_id text NOT NULL, lead_id text NOT NULL UNIQUE,
 contact_key text NOT NULL, channel text NOT NULL, ad text NOT NULL DEFAULT 'unassigned',
 ad_source text NOT NULL DEFAULT 'unassigned', handoff_code text, qa boolean NOT NULL DEFAULT false,
 pilot text NOT NULL DEFAULT 'observe', state jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 claim text, claim_until timestamptz,
 PRIMARY KEY(environment,route_id)
);
CREATE INDEX IF NOT EXISTS noa_revenue_leads_cohort ON noa_revenue_leads(environment,qa,created_at,channel,ad);
CREATE INDEX IF NOT EXISTS noa_revenue_leads_contact ON noa_revenue_leads(environment,contact_key);
CREATE TABLE IF NOT EXISTS noa_revenue_turns (
 environment text NOT NULL, message_id text NOT NULL, lead_id text NOT NULL REFERENCES noa_revenue_leads(lead_id),
 kind text NOT NULL, reply text NOT NULL, objection text, need text, error text, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(environment,message_id)
);
CREATE INDEX IF NOT EXISTS noa_revenue_turns_lead ON noa_revenue_turns(lead_id,created_at);
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS noa_ad text;
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS noa_ad_source text;
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS noa_handoff_code text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS noa_revenue_lead_id text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS noa_approved_hash text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS noa_approved_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS orders_noa_revenue_lead ON orders(noa_revenue_lead_id);
INSERT INTO schema_migrations(id) VALUES ('022_noa_revenue') ON CONFLICT DO NOTHING;
