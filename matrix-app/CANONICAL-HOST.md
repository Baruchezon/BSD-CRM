# MATRIX canonical hostname – no additional paid plan

Target: https://matrix.bsd-bbi.co.il. Original service remains live and unchanged during testing. No additional spend, account upgrades, paid custom domains or resource provisioning without separate authorization.

Current state: DNS is in the user's Cloudflare zone; the matrix hostname had no A/CNAME. MATRIX is a Free Render service subject to idle sleep. Command center uses paid Render Starter; its hostname does not affect sleep on a different instance. Never interfere with HQ or change existing DNS.

- A free-service custom domain supplies the professional URL but does not solve backend sleep; confirm account-domain allowance before adding it.
- A Cloudflare static front-end can load immediately. A proxy to idle Render still waits for API. Full Worker migration must retain authentication, scrypt, Postgres transactions, Drive, document processing and reports; the 10 ms CPU cap on free Workers is a material constraint. Verify CPU, quotas and compatibility with synthetic data. Never weaken security.
- Neon Functions may be compatible, but the organization's current plan is Launch with usage billing; do not deploy paid compute.
- Sharing the paid HQ instance increases security/resource blast radius and is not an approved migration. Keep systems independent.

Release checklist:
1. Confirm Cloudflare account and the exact zone. Add only matrix hostname; confirm cost is zero. Obtain authorized admin access, never use exposed credentials.
2. Verify DNS/TLS, keep old hostname available. No private code or records in the public Git repository, no production DNS switch to synthetic design review Site.
3. Enable MATRIX_CANONICAL_ORIGIN=https://matrix.bsd-bbi.co.il only after TLS and Google OAuth authorized callback/browser origins for both exact hosts. The OAuth callback resolver now accepts the original host and explicitly enabled canonical host. Keep existing account, redirect security, scopes, root and per-file Drive grant.
4. Update Connect360 SSO relay only after confirming source origin, ticket uniqueness, host-bound cookie, admin and member roles, Drive/report features. Test both addresses. Keep old target until new target verified and users accounted for.
5. Measure true cold and warm request times after normal inactivity; no artificial keepalive that drains shared quotas. Do not claim instant full availability from the warm result.
6. Deploy only after backup/recovery and permission regressions. Keep one canonical user-facing URL afterwards; rollback host on failure.
