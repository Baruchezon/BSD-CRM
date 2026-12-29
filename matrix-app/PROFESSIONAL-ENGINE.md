# MATRIX professional feasibility engine 3.0 (recovered local candidate)

This branch recovers the earlier isolated 3.0 profile after a workspace rollback.
The historical commit hashes are no longer present; the recovered code is
independently tested. No production deployment, database change, charge,
new client valuation or live report generation has taken place.

## API and version control

`engines/zero.cjs.calculate(model)` is the only calculation entry point. A
model with `professional.schema:"professional-v1"` invokes 3.0; malformed
profiles fail closed, never downgrade. Historical/requested legacy models with
no professional object continue engine 2.9 exactly, and must not be described
as newly professional. The live application integration must require a complete
profile for new professional PDF generation and not silently fallback. Use the
same frozen model/result calculation hash for the full report, short report
and matching 1–2 page explanatory appendix to each. External design assistance
must not change the calculations.

`examples/professional-zero-v1.synthetic.json` is a complete **fictitious**
profile with actor-bound sample field provenance; never use its values as market
or real project data. Run:
```
node -e "let x=require('./examples/professional-zero-v1.synthetic.json');let r=require('./engines/zero.cjs').calculate(x);console.log(r.version,r.ready,r.errors,r.d)"
```

## Inputs and evidence

Existing legacy fields are retained: mode, data, sources, costs, mix,
consideration, constructionCostSchedule and independent source bindings.

- `professional`: schema, YYYY-MM-DD asOf, location, projectType one of
  `new_build_land` (new_build, no demolition), `teardown_acquisition`
  (new_build with demolition, no owner replacements), `redevelopment_with_owner_replacement`
  (renewal and positive demolition), `strengthen_with_retained` (strengthen).
  Review object has title/planning/unitProgram/costBasis/market/tax/finance
  entries, each {status source_documented|assumption,date,source,note}. Missing
  reviews block; explicit assumptions stay conditional.
- `researchPreflight`: assetId, asOf, selectedType, classificationBasis, three
  searches (received, generated, official; each scope,date,note), documents
  [{id,topic,provenance,grade,date,source,locator,optional sourceRef}] and
  coverage per topic title/zoning/permit/drawings/rights/assetScope:
  {status documented|proposed|missing|conflict,documentIds,note,impact}.
  Grades approved_document|proposed_document|unverified_copy|factual_reference;
  provenance received|generated|official. For permit/zoning/rights "documented"
  requires declared approved document; registered file proof must pass exact
  source version/hash/type (application cannot impersonate issued permit).
  Actual extraction/search is an authenticated upstream task. Missing/proposed/
  conflicted coverage produces a preliminary scenario only with documented
  planning assumption and impact; never claims verified rights. Scope must bind
  the current asset. No appraisal/zero report can serve as independent input.
- `planningReconciliation`: {limitScope:"total_permitted",retainedAboveGross,
  retainedBelowGross,date,source}. Explicit unit/above/below permit limits;
  positive retained space only for strengthening. New gross cost quantities +
  retained space must fit confirmed or explicitly assumed overall rights.
  Demolition quantity must reconcile; redevelopment owner apartments have full
  construction cost and no sale proceeds; strengthening uses only extension
  quantities + separate strengthening budget.
- `mix[]` unique unitId; sale/garden/roof/commercial priced one unit per row,
  priceMode:"market" (no rate/outRate), tax:"gross". Subject area and exterior
  must match mix. pricing has method:"closed_comparables", asOf, locationSource,
  priceSource, floor {mode fixed_gross|percent_linear,referenceFloor,amount,source},
  subject, and >=2 unique closed arms-length comparables same category.
  Subject and comparable each include interior, mamadIncluded:true, matching
  areaBasis, areaSource, exterior [{kind balcony|garden|roof,area}], floor,
  elevator, kind, parking/storage {mode none|separate|embedded,quantity,
  grossUnitValue,source}. Fixed separate extras are removed from comparable
  total before rate extraction and added once for subject. Embedded extras
  demand matching count and no separate value.
- Each comparable includes id, status closed, armLength:true, date, source,
  address, location, locationMatch same_micro_market|proxy, grossPrice,
  priceTaxBasis:"gross", weight. Proxy requires proxyJustification and sourced
  location adjustment. Nonuniform weight requires weightReason. Optional
  featureAdjustments [{kind size|view|condition|specification|location,
  grossAdjustment (signed),source}], unique categories; >20% interior area
  discrepancy demands size adjustment. 12-month window is quality criterion,
  not statutory. Floor normalization inverts the reference-level adjustment,
  then applies documented subject floor premium. ExteriorRules per kind
  {firstM2,firstFactor,marginalFactor,source}; no invented coefficients.
  Interior (includes MAMAD)+first-tier+remaining marginal exterior = equivalent
  area; weighted normalized gross rates × equivalent area + floor + separate
  extras = gross unit price. VAT removed once. Owner rows no sale proceeds.
  Optional plannedContractDate/Source retains only hypothetical date and is
  bound to source gate; not proof signed contract or cash receipt.
- `constructionCostSchedule` inherits 2.9 independent scope with all direct
  categories or explicit exclusion, unique components and totals, source
  date, nonOverlapConfirmed. Components also require rateBasis {status quoted|
  market_benchmark|assumption,source,asOf,location,type,vatBasis:
  net_recoverable_vat_excluded}; nonlocal rates require locationAdjustment.
  Direct cost quantity independent of marketing area. Positive non-direct
  costs require evidence {status quoted|documented|assumption,source,date,note};
  explicit zero may document not_applicable, otherwise labelled assumed zero.
  Manual consultant/architect rows except legal may use calculation
  percent_direct and rate without qty; reserves, insurance, marketing (net
  basis) and legal dependencies recalculated. No overlapping area/cost copies.
- `financeMode:"monthly"`, no legacy monthlyFinance/quarterly flow or old
  finance/guarantee budgets. professional.financeForecast has
  {timingSource,costExcludesFinance:true,cashBasis:"net_recoverable_vat_excluded",
  terms:{status quoted|assumption,source,asOf,facilityLimit,annualInterestPct,
  openingFeePct,unusedAnnualPct,guaranteeAnnualPct,monthlySupervisionFee,
  interestBasis opening|average|closing}, rows:[{month,directPct,otherPct,
  salesPct,equityPct,guaranteeExposurePct}]}. All four allocation series sum to
  100%; salesPct is receipt timing (not sale contract timing). Guarantee
  exposure is active balance percent of modeled gross sales, cannot exceed
  collected gross or persist after closing. A quote >90 days old must be
  relabelled assumption or renewed (internal quality rule). Monthly draw to
  cover cash deficit including charges; excess repays, interest using actual
  modeled balances, facility/unused fee, guarantee fee and supervision. Exact
  legacy ledger independently checks amounts/debt. Reforecast on every
  sensitivity. Credit shortfall or unpaid debt blocks; no unlimited credit.
  Gross/net modeled revenue and scheduled receipts reconcile independently,
  peakDebtMonth and peakEquity/Month (cumulative scheduled injections, not
  independently computed new equity requirement). No automatic surcharge,
  20/80 subsidy, Bank of Israel draft/final rule or financing guarantee encoded.
  Cash timing excludes recoverable VAT, daily timing and multitranches are
  not separately modeled. Additional consideration requires its own reforecast
  and is deliberately blocked rather than extrapolating a before result.

## Outputs

Canonical d.gross/vatAmount/net/direct/cost/profit/onCost/margin/onEquity.
d.constructionScope.totals and lines[].constructionComponents show direct
scope reconciliation. professional.{schema,status,asOf,location,projectType,
researchPreflight,planningReconciliation,review,pricing,constructionRateBasis,
indirectEvidence,finance,assumedZeroCostKeys,assumedCostKeys,profitDefinitions,
independentVerification:false,references}. Pricing rows contain index,label,
source,subject equivalent area/parts/amenities/floor, comparable adjusted
price/equivalentM2, rate, base, floorAdjustment, grossUnitPrice and optional
hypothetical plannedContractDate. Finance contains terms, modeledRevenueGross/
Net, collectedGross/Net (scheduled), peakDebt/Month, peakEquity/Month (scheduled
injection), peakGuarantees, interest, fees, finance, guarantees, endingDebt/Cash.
monthlyFlow retains previous fields and adds grossReceipts/netReceipts,
cumulativeInjectedEquity, constructionCost/otherCost, openingFee/unusedFee/
supervisionFee, guaranteeExposure/Fee. stress.directConstruction and sensitivity
contain 4×4 grid (-10,-5,0,+5 sales, -5,0,+5,+10 direct cost), null blocked
metrics and errors, or net,total,profit,onCost,margin,onEquity,finance,guarantees,
peakDebt/Month,peakEquity/Month. No all-cost grid presented as professional.
18% is BSD's internal profit/cost threshold, not a statutory/lender threshold.
ROE is profit/injected equity across the whole period, not annualized.

Use existing source gate `Independent.modelPaths` on exact raw input, including
professional/constructionCostSchedule/mix.pricing, actor and timestamps; sources
declared by user are assumptions unless independently tied to current registered
evidence. Do not permit a target appraisal in independent inputs. ready=false
blocks creation. conditional_estimate vs documented_estimate does not mean
licensed appraisal or independent title/permit or lender approval. UI/API must
explicitly construct profile or show missing fields; no automatic upgrading a
historical result. Keep source/evidence details private per existing role rules.

Sources and methods: Israel land appraisers June 2026 published construction
benchmarks (ex VAT, gross permit quantity, separate exclusions):
https://landvalue.org.il/index2.php?id=20313
https://s3.il-central-1.amazonaws.com/irgu/landvalue/loadedFiles/1783338676-KVFVS.pdf
Government closed transactions:
https://www.gov.il/he/service/real_estate_information/
Standard 21.1 is pinui-binui planning economics only:
https://www.gov.il/BlobFolder/policy/standard_21/he/hithadshut_ironit_documents_standard_21_1.pdf
No universal rate defaults or benchmark appraisal copying.

The synthetic regression suite tests normalization, VAT, 16 independent stress
reforecasts, malformed inputs and source gates, 4 different planning paths,
late receipts vs identical modeled contract prices, insufficient credit,
and escrow/guarantee expense reconciliation. All fictional fixture values
remain synthetic.
