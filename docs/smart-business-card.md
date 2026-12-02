# Unified business card

The existing business row and field IDs remain the source of truth for the website,
seller portal, distribution tools, sale-file generator and financial integrations.
No existing API, view, RLS policy or storage path is renamed or replaced.

## Navigation and accessibility

Five main tabs: internal buyer-call brief, business details, calls and meetings,
files and anonymous summaries, distribution and portal. Old tab links are mapped
to these sections. Contact and agreement actions stay at the top. Readable Arial
type, high contrast borders, full business names, and 44px minimum action targets
are scoped to the business card. Existing photo upload nodes are moved intact.

The central distribution module exports mount(host, businessId); both views use
the same rows, renderer, saveRow, existing RPCs and change notifications. Local
pending changes survive refreshes. Cross-tab notifications and existing 45s
cross-device refresh remain in use.

## Current facts and sources

The brief reads asking_price and the existing financial fields directly from the
open form. Manual yearly figures are additional businesses.brief_financial_years
records with year, period and source. Existing averages remain averages and are
never presented as figures for each year. Operational intake fields are stored
in businesses.intake_details instead of being available only in the intake PDF.

business-card-brief requires an active authenticated profile with full access to
the business. Source queries and storage downloads also use that user's RLS. It
reads paginated business notes, meetings, explicitly linked seller calls and lead
notes, active sale files, attachments and the intake PDF. Deleted sale files are
excluded. AI extraction is cached in a private-by-policy business_card_briefs
table; it never changes the canonical price or financial fields. Conflicting
yearly amounts, zero, losses, partial periods and missing data remain explicit.

Source fingerprints include relevant business fields and source records/file
metadata. Unrelated distribution checkbox changes do not trigger extraction.
An open card refreshes current fields and source status; an out-of-date source
version triggers one automatic extraction attempt for that fingerprint. A changed
source set during extraction returns a conflict rather than saving a stale result.

PDFs and text/CSV/JSON attachments up to 8MB are read in batches. Images are not
treated as a source for financial figures. Unsupported or unreadable files are
listed explicitly. More than 16 extraction batches aborts without saving partial
results. Financial conflicts are displayed instead of selecting a convenient
number. Failed extraction leaves the previous cache identifiable as stale.

## Anonymous summaries and PDF downloads

businesses.anon_summary_guidance is an editable instruction field. Instructions
are subordinate to evidence and existing anonymity rules. The existing draft,
manual edit, explicit approval and PDF versioning pipeline is retained. Source
loading is paginated instead of stopping after five calls/meetings, and includes
business/linked-lead notes, intake details and a current extracted brief.

The internal brief has a direct branded PDF download. Existing summary PDF
generation also opens the latest successfully saved file for download. Existing
file uploads and the single chosen website image remain on their original APIs.

## Price changes and distribution limits

A database trigger updates explicitly labelled asking-price occurrences in the
current descriptions, internal/anonymous summaries and website marketing text.
It does not globally replace matching amounts: annual revenue, dated historical
notes, signed agreements and historical source documents remain unchanged.
The live website view still reads the canonical asking_price field.

business_content_changes records changed fields and active destination channels
and marks the brief stale. This is an honest pending-work queue, not evidence
that an external post was edited. Old Facebook posts, raster images and PDFs
already downloaded or sent cannot be rewritten through the CRM alone. No Facebook
post-edit connection is available in this implementation. They remain pending
until a permitted publisher/file regeneration workflow processes them. The card
shows this limitation rather than claiming every channel has synchronized.

## Validation and rollback

Run the six scoped Node test files documented in the commit. They cover the
brief, source rules, shared distribution, grants, contacts, popup fallback,
anonymous summaries, photo upload limits/cover selection and meeting history.
Database verification uses a transaction with notifications suppressed and rolls
back its test update. New tables deny anonymous reads and use full-business-access
SELECT policies. Restore the previous frontend commit to roll back the UI; additive
columns/tables can remain without changing old clients. The prior deployed
generate-anonymous-card version was 24, before this change's version 25.
