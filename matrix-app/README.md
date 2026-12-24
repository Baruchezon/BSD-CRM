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

Use the existing personal Google owner, not a second Gmail account. Do not
reuse, copy, revoke or change Connect360's existing access. Keep the private
transactions folder at its existing location. Create a separate Google Cloud
project and OAuth web client for MATRIX in the same Google account.

1. Enable Google Drive and Google Picker APIs in the new project. Create a web
   application OAuth client, with exact redirect URI
   https://matrix-bsd.onrender.com/api/drive/callback and JavaScript origin
   https://matrix-bsd.onrender.com . Configure the OAuth consent screen for
   production use, subject to Google's verification requirements. Request
   only openid, userinfo.email and drive.file. Do not add full Drive, read-only
   Drive or Gmail scopes. Create an API key restricted to the Google Picker
   API and to https://matrix-bsd.onrender.com/*.
2. Configure MATRIX service only: MATRIX_DRIVE_CLIENT_ID,
   MATRIX_DRIVE_CLIENT_SECRET, MATRIX_DRIVE_PROJECT_NUMBER (numeric Cloud project
   number), MATRIX_DRIVE_PICKER_API_KEY, MATRIX_DRIVE_OWNER_EMAIL and
   MATRIX_DRIVE_FORBIDDEN_PARENT_IDS (two verified ancestor IDs). Keep the
   existing MATRIX_DRIVE_SEAL_KEY unchanged. Never put secrets in Git or chat.
3. The owner admin starts authorization. OAuth verifies the owner email,
   exact scopes, and denial of access to both BSD parent IDs. If the private
   transactions root is not yet authorized, it stores the encrypted narrow
   credential and reports selection required; file operations remain blocked.
   The owner-only Picker lets the owner select the exact transactions folder,
   then separately select required property folders, nested folders and
   existing documents. A folder selection does NOT authorize its existing
   descendants; manually uploaded files must be explicitly selected, while
   files created by this OAuth client are available to it. Existing access
   by Connect360 remains unchanged. Every new access token is checked for
   isolation; the server validates ancestry and asset manifest on file access.
   An expired or suspect grant fails closed. An unauthorized choice is never
   accepted by MATRIX, although Google may grant per-file access when the
   owner selects a file in Picker. Only choose the intended documents.
4. Live acceptance: confirm service health; enforce owner-only selection;
   verify Google scope and both negative parent probes; select transactions
   root and required test folders/files. Read a selected PDF and verify hash;
   write an approved test report, confirm file ID and hash and retry without
   duplicates. Verify Connect360 remains unchanged. Root authorization alone
   does not establish that every existing document is accessible or that live
   read/write tests have passed. No permanent deletion or sharing exposed.
