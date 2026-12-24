CREATE TABLE IF NOT EXISTS matrix_app.authority_checks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), asset_id uuid NOT NULL, asset_rev integer NOT NULL, checked_at timestamptz NOT NULL DEFAULT now(), result jsonb NOT NULL, actor uuid NOT NULL REFERENCES matrix_app.users(id)
);
CREATE INDEX IF NOT EXISTS matrix_authority_asset ON matrix_app.authority_checks(asset_id, asset_rev, checked_at DESC);
CREATE TABLE IF NOT EXISTS matrix_app.local_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), asset_id uuid NOT NULL, asset_rev integer NOT NULL, batch uuid NOT NULL, report text NOT NULL, state text NOT NULL CHECK (state IN ('local_draft','missing')), reason text, html text, created_at timestamptz NOT NULL DEFAULT now(), actor uuid NOT NULL REFERENCES matrix_app.users(id), UNIQUE(batch,report)
);
CREATE INDEX IF NOT EXISTS matrix_local_report_asset ON matrix_app.local_reports(asset_id,created_at DESC);
REVOKE ALL ON matrix_app.authority_checks,matrix_app.local_reports FROM PUBLIC;
GRANT SELECT,INSERT ON matrix_app.authority_checks,matrix_app.local_reports TO matrix_runtime;
