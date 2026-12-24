CREATE TABLE IF NOT EXISTS matrix_app.drive_oauth_states (
 state_hash text PRIMARY KEY, cookie_hash text NOT NULL, session_hash text NOT NULL, actor uuid NOT NULL REFERENCES matrix_app.users(id), sealed_verifier text NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE TABLE IF NOT EXISTS matrix_app.drive_oauth_credentials (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, sealed_refresh text NOT NULL, scope text NOT NULL, root_id text NOT NULL, authorized_by uuid NOT NULL REFERENCES matrix_app.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON matrix_app.drive_oauth_states,matrix_app.drive_oauth_credentials FROM PUBLIC;
GRANT SELECT,INSERT ON matrix_app.drive_oauth_states,matrix_app.drive_oauth_credentials TO matrix_runtime;
GRANT UPDATE(used_at) ON matrix_app.drive_oauth_states TO matrix_runtime;
GRANT USAGE,SELECT ON SEQUENCE matrix_app.drive_oauth_credentials_id_seq TO matrix_runtime;
