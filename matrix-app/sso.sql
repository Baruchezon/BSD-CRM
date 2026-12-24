CREATE TABLE IF NOT EXISTS matrix_app.sso_links (
 source_user uuid PRIMARY KEY, matrix_user uuid NOT NULL UNIQUE REFERENCES matrix_app.users(id), enabled boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS matrix_app.sso_tickets (
 ticket_hash text PRIMARY KEY, matrix_user uuid NOT NULL REFERENCES matrix_app.users(id), source_user uuid NOT NULL REFERENCES matrix_app.sso_links(source_user), challenge text NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz
);
REVOKE ALL ON matrix_app.sso_links,matrix_app.sso_tickets FROM PUBLIC;
GRANT SELECT ON matrix_app.sso_links TO matrix_runtime;
GRANT SELECT,INSERT ON matrix_app.sso_tickets TO matrix_runtime;
GRANT UPDATE(used_at) ON matrix_app.sso_tickets TO matrix_runtime;
