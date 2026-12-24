ALTER TABLE matrix_app.users ADD COLUMN IF NOT EXISTS matrix_origin text NOT NULL DEFAULT 'legacy_disabled' CHECK(matrix_origin IN ('legacy_disabled','owner','matrix'));
ALTER TABLE matrix_app.users ADD COLUMN IF NOT EXISTS referral text NOT NULL DEFAULT '';
ALTER TABLE matrix_app.users ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';
ALTER TABLE matrix_app.users ADD COLUMN IF NOT EXISTS permissions_configured boolean NOT NULL DEFAULT false;
ALTER TABLE matrix_app.users ADD COLUMN IF NOT EXISTS features text[] NOT NULL DEFAULT '{}';
ALTER TABLE matrix_app.users ADD COLUMN IF NOT EXISTS asset_ids uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE matrix_app.users ADD COLUMN IF NOT EXISTS all_assets boolean NOT NULL DEFAULT false;
ALTER TABLE matrix_app.users ADD COLUMN IF NOT EXISTS archived_at timestamptz;
DO $$ BEGIN
 IF (SELECT count(*) FROM matrix_app.users WHERE matrix_origin='owner')=0 THEN
  IF (SELECT count(*) FROM matrix_app.users WHERE role='admin' AND enabled AND password_hash IS NOT NULL AND matrix_origin='legacy_disabled')<>1 THEN RAISE EXCEPTION 'Expected one verified owner'; END IF;
  UPDATE matrix_app.users SET matrix_origin='owner', permissions_configured=true WHERE role='admin' AND enabled AND password_hash IS NOT NULL AND matrix_origin='legacy_disabled';
 END IF;
END $$;
ALTER TABLE matrix_app.brokers ADD COLUMN IF NOT EXISTS office_name text NOT NULL DEFAULT '';
ALTER TABLE matrix_app.brokers ADD COLUMN IF NOT EXISTS city text NOT NULL DEFAULT '';
ALTER TABLE matrix_app.brokers ADD COLUMN IF NOT EXISTS address text NOT NULL DEFAULT '';
ALTER TABLE matrix_app.brokers ADD COLUMN IF NOT EXISTS referral text NOT NULL DEFAULT '';
ALTER TABLE matrix_app.brokers ADD COLUMN IF NOT EXISTS license_number text NOT NULL DEFAULT '';
ALTER TABLE matrix_app.brokers ADD COLUMN IF NOT EXISTS website text NOT NULL DEFAULT '';
ALTER TABLE matrix_app.brokers ADD COLUMN IF NOT EXISTS specialties text NOT NULL DEFAULT '';
