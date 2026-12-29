# match-suggestions-report

Read-only buyer/business matching report. Engine version 10.

This function scores active buyers against active businesses and returns three buckets:

- `suggestions` / `full_matches`: outreach-eligible recommendations only
- `needs_review`: scored pairs that failed the shared gate or have incomplete history
- `excluded`: pairs rejected by buyer notes or explicit exclusions

Zero full matches returns zero recommendations. Review or blocked pairs are never presented as recommendations.

## Safety

- The handler does not insert, update, or delete database rows.
- `dry_run: true` blocks every email send, including when `send_email: true`.
- Live business reads keep the existing restriction `.is('crm_stage', null)`.
- History includes matches and distributions with missing `buyer_id`, undated rows, and duplicate cards that share a client number, phone, or business number.
- If matches, distributions, or notes fail to load, pairs are marked needs-review and are not shown as matches.

## Documented buyer inputs

Verified purchase criteria come from buyer record fields, not from a hard-coded person:

- `budget` / `equity`
- `verified_budget_max` (explicit purchase ceiling)
- `requested_profit` (explicit minimum profit)

Unverified floor language in notes is ignored.

## Deploy

Do not merge or deploy this function without the owner's separate direct approval.
