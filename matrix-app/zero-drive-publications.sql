CREATE TABLE IF NOT EXISTS matrix_app.zero_drive_publication_assets (
 asset_id uuid PRIMARY KEY, destination text NOT NULL UNIQUE, archive text UNIQUE CHECK(archive<>destination), archive_parent text NOT NULL CHECK(archive_parent=destination),
 current_hash text CHECK(current_hash ~ '^[a-f0-9]{64}$'), current_version integer CHECK(current_version>0), fence bigint NOT NULL DEFAULT 0 CHECK(fence>=0),
 CHECK((current_hash IS NULL)=(current_version IS NULL))
);
CREATE TABLE IF NOT EXISTS matrix_app.zero_drive_publications (
 report_id uuid PRIMARY KEY REFERENCES matrix_app.zero_document_sets(report_id), asset_id uuid NOT NULL REFERENCES matrix_app.zero_drive_publication_assets(asset_id), set_hash text NOT NULL UNIQUE REFERENCES matrix_app.zero_document_sets(set_hash),
 version_no integer NOT NULL CHECK(version_no>0), asset_rev integer NOT NULL CHECK(asset_rev>0), descriptor jsonb NOT NULL, expected_prior text CHECK(expected_prior ~ '^[a-f0-9]{64}$'),
 actor uuid NOT NULL REFERENCES matrix_app.users(id), state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','current','archive_pending','archived')), created_at timestamptz NOT NULL DEFAULT now(), published_at timestamptz, archived_at timestamptz,
 UNIQUE(asset_id,version_no)
);
CREATE UNIQUE INDEX IF NOT EXISTS zero_drive_publication_one_current ON matrix_app.zero_drive_publications(asset_id) WHERE state='current';
CREATE TABLE IF NOT EXISTS matrix_app.zero_drive_publication_files (
 report_id uuid NOT NULL REFERENCES matrix_app.zero_drive_publications(report_id), role text NOT NULL CHECK(role IN ('full','short','full_explanation','short_explanation')), remote_id text NOT NULL UNIQUE, name text NOT NULL, sha256 text NOT NULL CHECK(sha256~'^[a-f0-9]{64}$'), size_bytes integer NOT NULL CHECK(size_bytes>0),
 PRIMARY KEY(report_id,role)
);
REVOKE ALL ON matrix_app.zero_drive_publication_assets,matrix_app.zero_drive_publications,matrix_app.zero_drive_publication_files FROM PUBLIC;
GRANT SELECT,INSERT ON matrix_app.zero_drive_publication_assets,matrix_app.zero_drive_publications,matrix_app.zero_drive_publication_files TO matrix_runtime;
GRANT UPDATE(fence,current_hash,current_version,archive) ON matrix_app.zero_drive_publication_assets TO matrix_runtime;
GRANT UPDATE(state,published_at,archived_at) ON matrix_app.zero_drive_publications TO matrix_runtime;
