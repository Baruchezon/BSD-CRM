-- Install only on a MATRIX preview branch. The immutable source snapshot stays in matrix_private.
CREATE SCHEMA matrix_app;
REVOKE ALL ON SCHEMA matrix_app FROM PUBLIC;
CREATE TABLE matrix_app.brokers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), first_name text NOT NULL, last_name text NOT NULL, phone text NOT NULL, email text, notes text, broker_scope text NOT NULL DEFAULT 'estate', source_id uuid UNIQUE, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE matrix_app.assets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, reference_code text, city text, street text, house text, category text, price text, block text, parcel text, broker_id uuid REFERENCES matrix_app.brokers(id), origin text, archived boolean NOT NULL DEFAULT false, source_id uuid UNIQUE, updated_at timestamptz DEFAULT now()
);
CREATE TABLE matrix_app.users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), username text NOT NULL UNIQUE CHECK(username ~ '^[a-z][a-z0-9._]{2,49}$'), display_name text NOT NULL, email text, phone text, role text NOT NULL CHECK(role IN ('admin','member')), enabled boolean NOT NULL DEFAULT true, password_hash text, invite_hash text UNIQUE, invite_until timestamptz, last_login timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX matrix_users_email_unique ON matrix_app.users (lower(btrim(email))) WHERE email IS NOT NULL;
CREATE TABLE matrix_app.grants (
 user_id uuid NOT NULL REFERENCES matrix_app.users(id), asset_id uuid NOT NULL REFERENCES matrix_app.assets(id), action text NOT NULL CHECK(action IN ('view','edit','report','upload','download')), PRIMARY KEY(user_id,asset_id,action)
);
CREATE TABLE matrix_app.sessions (
 token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES matrix_app.users(id), created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, last_seen timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE matrix_app.audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id uuid, asset_id uuid, action text NOT NULL, detail jsonb NOT NULL DEFAULT '{}'::jsonb, at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_user_time ON matrix_app.audit(user_id,at DESC);
CREATE INDEX audit_asset_time ON matrix_app.audit(asset_id,at DESC);
CREATE INDEX matrix_session_user_idx ON matrix_app.sessions(user_id);
CREATE TABLE matrix_app.login_attempts (key text PRIMARY KEY, attempts integer NOT NULL, window_start timestamptz NOT NULL);
CREATE TABLE matrix_app.release_log (commit_sha text PRIMARY KEY, release_day date NOT NULL, minor integer NOT NULL CHECK(minor >= 0), deployed_at timestamptz NOT NULL DEFAULT now(), UNIQUE(release_day,minor));
CREATE TABLE matrix_app.migration_status (name text PRIMARY KEY, rows integer NOT NULL, verified boolean NOT NULL);
INSERT INTO matrix_app.brokers(id,first_name,last_name,phone,email,notes,broker_scope,source_id)
SELECT (payload->>'id')::uuid,COALESCE(payload->>'first_name',''),COALESCE(payload->>'last_name',''),COALESCE(payload->>'phone',''),payload->>'email',concat_ws(E'\n',payload->>'short_note',payload->>'notes'),COALESCE(payload->>'broker_scope','estate'),(payload->>'id')::uuid
FROM matrix_private.snapshot_rows WHERE file_name='brokers_estate_minimal.json';
INSERT INTO matrix_app.assets(id,title,reference_code,city,street,house,category,price,block,parcel,broker_id,origin,archived,source_id,updated_at)
SELECT (r.payload->>'id')::uuid,r.payload->>'title',r.payload->>'reference_code',r.payload#>>'{payload,city}',r.payload#>>'{payload,street}',r.payload#>>'{payload,house}',r.payload#>>'{payload,type}',r.payload#>>'{payload,price}',r.payload#>>'{payload,block}',r.payload#>>'{payload,parcel}',b.id,r.payload#>>'{payload,origin}',COALESCE((r.payload->>'archived')::boolean,false),(r.payload->>'id')::uuid,(r.payload->>'updated_at')::timestamptz
FROM matrix_private.snapshot_rows r LEFT JOIN matrix_app.brokers b ON b.id::text=r.payload#>>'{payload,agentId}' WHERE r.file_name='estate_records.json' AND r.payload->>'kind'='asset';
INSERT INTO matrix_app.migration_status(name,rows,verified)
SELECT file_name,expected_rows,true FROM matrix_private.snapshot_files;
REVOKE ALL ON ALL TABLES IN SCHEMA matrix_app FROM PUBLIC;
