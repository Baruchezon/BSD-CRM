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
