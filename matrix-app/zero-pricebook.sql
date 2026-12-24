CREATE TABLE IF NOT EXISTS matrix_app.zero_pricebook (
 revision text PRIMARY KEY, catalog jsonb NOT NULL CHECK (jsonb_typeof(catalog)='object'),
 created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON matrix_app.zero_pricebook FROM PUBLIC;
GRANT SELECT ON matrix_app.zero_pricebook TO matrix_runtime;
