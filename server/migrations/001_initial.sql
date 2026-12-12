-- Apply manually to a NEW database dedicated to Financier; never an unrelated cluster database.
BEGIN;
CREATE TABLE IF NOT EXISTS financier_users (
    id uuid PRIMARY KEY,
    email text NOT NULL UNIQUE,
    payload jsonb NOT NULL,
    CHECK (payload->>'id' = id::text),
    CHECK (payload->>'email' = email)
);
CREATE INDEX IF NOT EXISTS financier_session_lookup ON financier_users USING gin (payload jsonb_path_ops);
COMMIT;
