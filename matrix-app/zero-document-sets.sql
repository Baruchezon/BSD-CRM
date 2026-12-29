CREATE TABLE IF NOT EXISTS matrix_app.zero_document_sets (
 report_id uuid PRIMARY KEY REFERENCES matrix_app.zero_reports(id), asset_id uuid NOT NULL, asset_rev integer NOT NULL CHECK(asset_rev>0), version_no integer NOT NULL CHECK(version_no>0),set_hash text NOT NULL UNIQUE CHECK(set_hash ~ '^[a-f0-9]{64}$'),descriptor jsonb NOT NULL,actor uuid NOT NULL REFERENCES matrix_app.users(id),prepared_at timestamptz NOT NULL DEFAULT now(),UNIQUE(asset_id,version_no));
CREATE TABLE IF NOT EXISTS matrix_app.zero_document_artifacts (
 report_id uuid NOT NULL REFERENCES matrix_app.zero_document_sets(report_id),role text NOT NULL CHECK(role IN ('full','short','full_explanation','short_explanation')),body bytea NOT NULL,size_bytes integer NOT NULL CHECK(size_bytes BETWEEN 100 AND 15728640),sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),PRIMARY KEY(report_id,role),CHECK(octet_length(body)=size_bytes));
CREATE UNIQUE INDEX IF NOT EXISTS matrix_zero_certificate_version ON matrix_app.zero_reports(asset_id,((result->'reportVariants'->'documentSetCertificate'->>'versionNo')::integer)) WHERE jsonb_typeof(result->'reportVariants'->'documentSetCertificate')='object';
REVOKE ALL ON matrix_app.zero_document_sets,matrix_app.zero_document_artifacts FROM PUBLIC;
GRANT SELECT,INSERT ON matrix_app.zero_document_sets,matrix_app.zero_document_artifacts TO matrix_runtime;
