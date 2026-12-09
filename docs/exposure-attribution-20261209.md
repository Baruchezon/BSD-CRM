# Exposure attribution release

Contact channel stays in source. Customer answers are awareness_source and awareness_other. Technical observations are traffic_attribution. No historical answers are inferred.

bsd_capture_exposure is service-role only. It fills gaps and appends every response to private bsd_attribution.events. Staff edits use existing UPDATE and RLS. bsd_merge_lead_exposure requires UPDATE on both records, fills missing target fields and keeps both records and histories. It never deletes either card. Existing duplicate dialogs do not perform destructive merges. The audit trigger retains exposure events independently of later record deletion.

exposure_carry copies missing fields when a business is linked to a lead, including agreement and transfer flows. Buyer conversion keeps the same row. Original source, permissions and newest-first sorting are unchanged.

## Privacy

UTM and referrer collection follows the existing analytics consent. Click IDs additionally require marketing consent. Server allowlists validate observations independently. Landing URLs retain origin and path; referrers retain host. No new external trackers were added. A reported Facebook answer is not proof of a campaign referral.

## Reports

nexus_metrics.exposure_report(date,date) returns aggregates through finance_reader. It counts earliest registration in components connected by normalized phone, phone2 or email. Shared family/company contact details can combine records; this is a documented identity rule. Category changes and archive moves do not create leads. Tests are excluded.

Timezone is Asia/Jerusalem. Weekly average uses the previous 28 complete days divided by four. Monthly average uses the previous three complete calendar months divided by three. Baseline comparison uses up to 28 equal complete-day periods before/after first verified delivery, excluding today. Zero baseline gives no percentage; differences do not prove causality.

Meta campaign IDs 52650029630220 and 52650061580620, their URL tags and daily delivery were verified through Supermetrics on 2026-12-09. First delivery: 2026-12-03. Only matching source/medium/campaign tuples qualify. Components linked to multiple campaigns stay unassigned. CPL requires campaign-matched, same-period ILS spend and a positive new-lead denominator.

## Validation

Run npm ci and npm test in tests/exposure. Also run node --test tests/lead_lifecycle.test.mjs tests/lead_transfer.test.mjs tests/lead_side_badge.test.mjs. Browser validation uses actual rendering at widths 1366, 768 and 390, with marked test intake. Authenticated DB flow tests use an existing principal inside a rolled-back transaction: manual create, edit, business transfer, buyer conversion, merge and access controls. No customer messages or tasks are sent.

## Restore

All three repositories have backup/exposure-20261209 refs. Original deployed Edge Function code is retained in the private website repository under ops/exposure-20261209/edge-backup. Revert frontend changes and redeploy those captured functions with original JWT settings. Leave additive columns and history in place so new observations are preserved.

Protected DB snapshot: bsd_exposure_backup_20261209. It contains relevant leads, businesses, submissions, subscribers, advisor inquiries and schema/function/policy/trigger metadata with no application grants. Never overwrite entire live tables: preserve inquiries arriving after the checkpoint and reconcile individual records if necessary.

The existing daily campaign report keeps its schedule and now includes exposure_report aggregates. Temporary ingestion endpoints are disabled after release tests.
