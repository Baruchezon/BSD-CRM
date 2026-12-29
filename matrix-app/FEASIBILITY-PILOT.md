# MATRIX feasibility pilot — local staged changes

This changes the existing independent application. No database schema change or deployment is required for engine code; the existing report records hold JSONB inputs/results. No live data was written.

* Land/new-build and demolition/rebuild: existing cost engine, additional consideration before/after, optional seller pays cost allocation, and internal 18% on-cost screen. The calculation does not count units sold to a landowner as developer revenue, but includes construction cost. Tax/fee/finance adjustments require documented inputs. Unknown is not zero.
* Existing income property: lease roll, actual collections separately, all-in price, operating expenses, net operating income, financing separately, historical seller yield versus buyer yield, target maximum purchase price under stated fixed acquisition expenses, sources and separate future rights status.
* Residential valuation: at least three individually identified closed comparable transactions at a coherent area basis, explicit adjustment reasoning and weights, weighted estimate and range. No fixed tax rate or automated tax submission; official calculator link.
* The new income and valuation report modes are admin-only in the pilot. Existing member access is not widened. Separate permissions must be designed and validated before external availability.
* Dashboard category tiles are live filters of existing data, no mocked count. Categories overlap when an apartment has rental information. Black/gold theme and responsive controls reuse the existing frame and branding.

## Validation and release gates

Synthetic fixtures test the precision boundary, unknown and additional consideration including in-kind property, seller-paid amounts, all-in income yield and target price, comparable evidence requirements, and denial of access to members. Existing tests cover SSO, Drive isolation and report calculations. Run:
```
node --test test.cjs drive-security-test.cjs feasibility-test.cjs
```
A real browser integration run is still required, including desktop, mobile, actual storage and permissions. No browser executable was available for local Playwright. Three independent appraisal benchmark reproductions on supported, properly scoped properties are still required. Strengthening/extension is distinct from demolition; do not force it into the current demolition engine. Source collection, actual comparison transactions and legal/tax assertions must be independently verified. Do not populate example properties in a live database before backup/recovery and access tests. Label demo property cards, retain one source copy, block external display, outbound automation and marketing. Do not publish private documents or figures in a repository.

### Admin-only strengthening and benchmark inputs (backend pilot)

The central zero engine accepts `mode: "strengthen"` only for a renewal
asset whose subtype is strengthening; a strengthening asset must not be modeled
as a demolition/rebuild. The mode is not activated in the existing browser
form by this backend change alone. The required UI fields are:

* each existing owner unit has `area` (finished indoor area), `existingArea`
  (retained indoor floor area), and `source` (dimension evidence);
* `data.retainedCore` is existing common/service floor area retained;
  normal `core` is newly constructed common/service floor area only.
  An optional total above-grade rights cap must use the explicit
  `strengthPlanningScope: "total_including_retained"` convention;
  if a below-grade cap is entered, separate `data.retainedBelow`;
* `costs.strength` is an independent positive reinforcement/refurbishment
  budget with explicit quantity, rate, payer and sourced basis;
* retained apartments generate no sale revenue and only their extension
  is multiplied by the owner-unit new construction rate;
* no historical demolition/rebuild pricebook is applied to this mode.

For source-compatible modeling, marketing can be based on gross revenue
(default) or explicitly `marketingRevenueBasis: "net"`. If the bank's
financing percentage is applied to selected quantified cost lines, use
`financeMode: "selected_rates"`, unique `financeCostKeys`, source
`financeBaseSource`, `data.financePct`, separate `securityBase`,
`securityPct` and `guaranteePct`; guarantees cover the distinct stated
bases, not a duplicate bundled financing budget. Additional consideration
under this mode requires `consideration.financeAdditional` explicitly
true/false to determine whether incremental cash and related costs are
financed. Sensitivity and consideration recalculate net/gross revenue
marketing, applicable financing and sale guarantees.

`engines/benchmark.cjs` is an offline acceptance gate: independent model
inputs with per-field source ID, locator, source date, applicable valuation
date and basis are matched to a *separate* professional reference's exact
asset, mode, scope, date, consideration basis and stated precision. It will
not mark incomplete, reference-derived, mismatched or uncalculated cases as
matches. It is not external provenance authentication and must never be
interpreted as professional appraisal approval. No real deal data or private
reference IDs belong in the source repository.
