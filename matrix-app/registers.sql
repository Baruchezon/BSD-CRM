CREATE TABLE IF NOT EXISTS matrix_app.register_checks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), asset_id uuid NOT NULL, asset_rev integer NOT NULL, checked_at timestamptz NOT NULL DEFAULT now(), picks smallint[] NOT NULL, result jsonb NOT NULL, actor uuid NOT NULL REFERENCES matrix_app.users(id)
);
CREATE INDEX IF NOT EXISTS matrix_register_asset ON matrix_app.register_checks(asset_id,asset_rev,checked_at DESC);
REVOKE ALL ON matrix_app.register_checks FROM PUBLIC;
GRANT SELECT,INSERT ON matrix_app.register_checks TO matrix_runtime;
