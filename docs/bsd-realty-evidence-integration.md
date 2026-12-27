# BSD Realty: independent evidence, calculation and property dossier package

This contribution intentionally does not modify the residential module, shared navigation, authentication, existing database, or production deployment. It can be integrated after the parallel residential build establishes its actual property record and permission model.

## Integration contract

Load, in this order, from the existing authenticated page:

    <script src="js/bsd-realty-evidence-engine.js"></script>
    <script src="js/bsd-realty-dossier-panel.js"></script>

Create a dedicated empty element inside the property dossier tab and mount once after the real CRM role and record authorization checks. The example below is illustrative; replace record, repository and host with the actual residential implementation, do not invent a new table.

    const panel = BSDRealtyDossier.mount(host, {
      initial: record.realtyAnalysis || {},
      lang: languageCode === 'en' ? 'en' : 'he',
      onSave: async data => {
        await repository.saveAnalysisForExistingProperty(record.id, data);
      }
    });

Use the existing CRM session and server-side record permission check. The persistence adapter must resolve only once durable saving is confirmed and reject on errors. Never use service-role credentials in browser code or add personally identifying data to static files. Store analysis under a dedicated versioned JSON field/table through the residential workstream's own migration. Existing ownership, client and agent data are not duplicated by this panel. Use optimistic concurrency on record versions. If persistence is not connected, the save action is disabled. No localStorage or network calls are made by either module.

For the client portal, pass only permitted property facts and sanitize source references containing personal data. The current report is an internal working dossier, not an anonymous marketing export. Use a trusted record and export only after professional review. Existing Connect360 language preference can be passed at mount; remount with panel.getData() on language change so edits are retained. Hebrew RTL and English LTR are provided; additional languages and currencies are future integration tasks. Israel-specific external references are used, and all monetary calculations are ILS. Do not apply Israeli source links to other jurisdictions.

## Source control

Every entered fact has a separately editable evidence record: manually selected status, source name, HTTPS URL for official records, reference/identifier, review date and reviewer. A source directory link alone is not verification. No scraped or synthetic market figures are inserted. Official and documented statuses mean user attestation, not independent automated verification; source access, provenance, actual review and permissions must be checked in the CRM. Changing a fact resets its status to missing. Green = manually reviewed official source, blue = manually reviewed document, amber = assumption, red = missing/unverified. Missing monetary inputs never default to zero; enter an explicit zero if known. Source URLs were checked 2026-12-23 using official government and central bank pages.

- Closed sales: Israel Tax Authority real estate information.
- Purchase tax: official simulator result entered by transaction date and buyer status; no hard-coded brackets.
- Registration: land extract; inspect document date and applicable rights.
- Planning: Planning Administration; local authority official publications and permits remain necessary.
- Financing: Bank of Israel historic average mortgage rates are an annual effective reference, not the client's lender offer. The calculator expressly distinguishes annual nominal vs effective.
- Market trend: CBS indices; preliminary published values may be revised.

## Calculation method

Loan: equal monthly installments, fixed annual nominal rate / 12 or effective annual rate converted to monthly compounding. No indexation, variable-rate mortgage paths, fees, or insurance unless explicitly entered as appropriate costs. Acquisition cost = price + explicitly entered tax, legal, brokerage, renovation, other. Operating income = rent * occupied months minus yearly operating costs. Gross yield = annual full rent / price. Net yield = NOI / total acquisition cost. Cash flow = NOI less debt payments; before personal income taxes. Break-even monthly rent = (annual costs + debt payments) / occupied months. Cash on cash = annual cash flow / positive equity. Future sale proceeds subtract selling costs, outstanding loan and manually verified sale tax; not total investment return. All figures before income tax except explicit transaction/sale tax inputs. Users must enter VAT-inclusive costs where applicable.

Comparables: closed transactions only, positive price and comparable area, unique transaction ID, actual past date, reviewer-confirmed comparability and complete manually reviewed evidence. Minimum 3 qualifying records. Unadjusted minimum, median and maximum prices per square metre applied to subject area; no automated appraisal, statistical confidence interval or legal valuation. Asking prices excluded, rejected count reported. Review comparable geographic scope, area definition, condition, transaction date, unusual sales and market movements. A future integration may add CPI adjustments only with an explicit data series and dates.

Sensitivity: illustrative rent ±10%, interest ∓1 percentage point, all remaining inputs held fixed. Report labels scenarios and remains a working draft. PDF is generated through the browser print dialog; no production Google Drive or PDF worker changes.

## Tests and deployment gate

    node tests/bsd-realty-evidence-engine.test.cjs
    node tests/bsd-realty-dossier-panel.test.cjs

Local tests exercise numeric inputs, zero rate, invalid dates, financing and yield, exclusions, missing evidence and HTML escaping. These do not substitute for browser or Supabase integration tests. Before merging with the parallel residential changes: check role-based record access/deny, save and reload, concurrent edit conflict, mobile and tablet layout, printing in both languages, no personal data in public exports, source verification and regression of the existing CRM navigation. Do not merge until the residential owner confirms the integration path.
