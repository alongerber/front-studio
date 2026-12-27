-- The pictures of a customer's own film: part 0 is the card's cover, 1 to 4 the frames of the page.
CREATE TABLE IF NOT EXISTS noa_frames (
  environment text NOT NULL, message_id text NOT NULL, part integer NOT NULL CHECK (part BETWEEN 0 AND 4),
  bytes bytea NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (environment, message_id, part)
);
INSERT INTO schema_migrations(id) VALUES ('033_noa_frames') ON CONFLICT DO NOTHING;
