# MATRIX independent preview

This is a staged separation, not a production cutover. Original Connect360 and its database remain authoritative until migration is accepted. All source snapshot files have matching SHA256 fingerprints in the isolated Neon archive; it is intentionally inaccessible to the web service. Only three property projections and the one real-estate broker are exposed to the preview backend. Original records, visuals, measurements, sources, jobs and file manifests remain intact in the private archive. The Render runtime uses a non-owner login, with append-only audit writes.

Local checks: node --test test.cjs; node --check server.cjs; node --check public/app.js.

Required runtime env: DATABASE_URL (least-privilege Neon preview role, TLS), MATRIX_EXTERNAL_ENABLED=false. Never store actual secrets, raw records, invite tokens, or database connection URLs in Git.

Release gates:
* Port existing property-card features, evidence, research, authority integrations, report generation and durable worker jobs, measurements, tours, Q&A and scoped Google Drive access. No legacy jobs are triggered here.
* Keep member login disabled until authorization tests and privacy review pass. Test per-field and per-asset access, cross-user denial, downloads/uploads, user suspension, session expiry and invite replay. Add admin MFA. Bind invitation delivery to scoped email/077; personal WhatsApp should use prepared activation links, not passwords. Remove unneeded tracking and enforce retention.
* SSO from Connect360: authenticate current Connect360 session on a server-only bridge, verify access to the real-estate module, map the trusted Connect360 account identifier to a specific MATRIX account, create cryptographically random, single-use ticket with expiry no more than 60 seconds and MATRIX audience, exchange server-to-server over TLS, bind to browser state and rotate MATRIX session. No shared password, public browser service key, role inferred from URL, referrer, or query string, or automatic creation/grant. Reject unknown, revoked and expired accounts, ticket replay and unrelated origin. Keep existing button pointing to original module until bridge and full regression tests pass. Member external login stays independent.
* Synchronize broker contact fields only over validated server-to-server endpoints, with conflict review, allowlisted fields and stable source IDs; don't share Connect360 credentials or other tables.
* Refresh source data before cutover; verify hashes/integrity and retain rollback. Do not activate on this snapshot without confirming no later source changes.
* This preview is not a substitute for the complete module. Asset/contact edits are preview-only.

## Versioning
The header shows the daily MATRIX working version. Day 1 is December 24, 2026. The operational day starts at 06:00 in Asia/Jerusalem; the major number advances daily. Successful runtime startup registers the unique Render Git commit in the private release ledger, incrementing the minor version once per new code revision. An unchanged restart does not increment it. Time rollover displays the next daily baseline version even without a code deploy. The commit ID is not exposed publicly.


## Independent Google Drive authorization (MATRIX only)

The existing personal Drive grant for Connect360 must not be reused, copied,
revoked or changed during this setup. The transactions folder stays in its
current place and remains owned by the verified owner. Do not share the parent
BSD real-estate folder, the general BSD folder, or My Drive.

1. Select a dedicated, otherwise empty Google user account for MATRIX; it must
   not be the personal owner or a user account with access to other BSD or
   personal files. Share only the existing transactions folder with that exact
   address as a named editor, with no public or domain-wide permission.
   On a personal My Drive, Google service accounts cannot own uploaded files;
   a shared-drive service-account migration would be a separate change.
2. Create a new Google Cloud project and OAuth web client for MATRIX, not the
   existing Connect360 project or client. Enable Drive API; the callback is
   https://matrix-bsd.onrender.com/api/drive/callback . Configure Google consent
   for the dedicated identity and verify production eligibility as required by
   Google. The request is for identity/email and Drive for the dedicated
   account only; it does not request any Gmail access. The full Drive scope is
   required for unattended read/write of pre-existing shared folders; because
   Google authorization is per identity, never consent using the owner.
   `drive.file` alone does not grant automatic access to existing descendants.
3. Set these private variables in the MATRIX web service only:
   `MATRIX_DRIVE_CLIENT_ID`, `MATRIX_DRIVE_CLIENT_SECRET`,
   `MATRIX_DRIVE_ACCOUNT_EMAIL` (dedicated user),
   `MATRIX_DRIVE_OWNER_EMAIL` (verified current folder owner),
   `MATRIX_DRIVE_FORBIDDEN_PARENT_IDS` (two verified ancestor IDs, comma-separated).
   Keep the existing `MATRIX_DRIVE_SEAL_KEY` unchanged. Never put values in Git,
   send secrets in chat, or copy the Connect360 refresh token.
4. An admin initiates authorization from MATRIX, using only the dedicated
   account. The callback checks the verified email, exact OAuth scopes, root
   ownership and private writer grant; both broader BSD parent IDs must be
   inaccessible. Only then is the encrypted refresh credential stored in the
   independent database. Old grant formats are rejected. Every access token
   refresh reruns the checks; missing, expired or suspect authorization fails closed.
   If the wrong account was selected, remove the grant to the new MATRIX OAuth
   client only; never remove the existing Connect360 grant.
5. Live acceptance: confirm healthy service and admin-only authorization;
   assert denied access to both parent IDs and unauthorized users/assets;
   download a known PDF without exposing its content; create a named test report
   only in a dedicated approved test transaction folder and verify returned
   file ID, checksum, retry without duplicates. Verify actual ownership and
   storage of new files, and verify the existing Connect360 service still uses
   its unchanged deployment and grant. Do not enable outside users or call
   this integration production-ready before these tests succeed. No permanent
   delete or sharing API is exposed by this integration.
