ALTER TABLE orders ADD COLUMN IF NOT EXISTS noa_materials_done_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS noa_materials_note text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS noa_client_approved_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS noa_updates_consent boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS noa_document_url text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS noa_delivery_version integer NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS noa_files (
 id uuid PRIMARY KEY, order_id text NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
 name text NOT NULL, size_bytes integer NOT NULL CHECK(size_bytes BETWEEN 1 AND 26214400),
 received integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(received BETWEEN 0 AND size_bytes)
);
CREATE INDEX IF NOT EXISTS noa_files_order ON noa_files(order_id);
CREATE TABLE IF NOT EXISTS noa_parts (
 file_id uuid REFERENCES noa_files(id) ON DELETE CASCADE, part integer NOT NULL,
 bytes bytea NOT NULL, PRIMARY KEY (file_id,part)
);
CREATE TABLE IF NOT EXISTS noa_service_updates (
 order_id text REFERENCES orders(order_id) ON DELETE CASCADE,
 event text NOT NULL, state text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 provider_id text, PRIMARY KEY(order_id,event)
);
INSERT INTO schema_migrations(id) VALUES ('029_noa_customer') ON CONFLICT DO NOTHING;
