-- Additive operational overlay. Legacy import and immutable archive remain untouched.
CREATE TABLE IF NOT EXISTS matrix_app.estate_versions (
 table_name text NOT NULL CHECK(table_name IN ('estate_records','estate_visuals','estate_measurements','estate_deal_files','estate_report_jobs','estate_authority_sources')),
 row_id uuid NOT NULL,
 rev integer NOT NULL CHECK(rev>=1),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND octet_length(payload::text)<1600000),
 actor uuid NOT NULL REFERENCES matrix_app.users(id),
 saved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(table_name,row_id,rev)
);
REVOKE ALL ON matrix_app.estate_versions FROM PUBLIC;
GRANT SELECT,INSERT ON matrix_app.estate_versions TO matrix_runtime;
