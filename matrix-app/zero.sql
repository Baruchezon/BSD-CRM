CREATE TABLE IF NOT EXISTS matrix_app.zero_reports (
 id uuid PRIMARY KEY, asset_id uuid NOT NULL, asset_rev integer NOT NULL,
 model jsonb NOT NULL, result jsonb NOT NULL, html text NOT NULL, input_hash text NOT NULL,
 actor uuid NOT NULL REFERENCES matrix_app.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS matrix_zero_asset ON matrix_app.zero_reports(asset_id,created_at DESC);
CREATE TABLE IF NOT EXISTS matrix_app.zero_drive (
 report_id uuid PRIMARY KEY REFERENCES matrix_app.zero_reports(id), file_id text NOT NULL UNIQUE,
 folder_id text NOT NULL, reserved_at timestamptz NOT NULL DEFAULT now(), uploaded_at timestamptz
);
REVOKE ALL ON matrix_app.zero_reports,matrix_app.zero_drive FROM PUBLIC;
GRANT SELECT,INSERT ON matrix_app.zero_reports,matrix_app.zero_drive TO matrix_runtime;
GRANT UPDATE(uploaded_at) ON matrix_app.zero_drive TO matrix_runtime;
