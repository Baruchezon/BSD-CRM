// Integer agorot are the only amounts passed to the payment provider.
export function feeBreakdown(text) {
  if (typeof text !== 'string' || !/^(?:0|[1-9]\d{0,5})(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const net_agorot = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(net_agorot) || net_agorot > 20_000_000) return null;
  const vat_agorot = Math.floor((net_agorot * 18 + 50) / 100);
  return { net_agorot, vat_agorot, amount_agorot: net_agorot + vat_agorot };
}

// Never derive a payment from editable client fields, a forecast, or a default.
export function resolveSellerOpeningFee({ links, prefillToken, displayedFee, table, recordId, now }) {
  const review = (reason) => ({ status: 'review_required', reason });
  if (!['businesses', 'leads'].includes(table) || typeof prefillToken !== 'string' || !prefillToken || !Array.isArray(links)) return review('missing_agreement_evidence');
  const candidates = [];
  for (const link of links) {
    if (link.record_table !== table || link.record_id !== recordId || link.kind !== 'agreement' || !link.created_by || !link.code || link.revoked_at) continue;
    const created = Date.parse(link.created_at);
    const expires = link.expires_at ? Date.parse(link.expires_at) : Infinity;
    if (!Number.isFinite(created) || created > now || !(expires > now)) continue;
    let url;
    try { url = new URL(link.target_url); } catch { continue; }
    if (url.origin !== 'https://baruchezon.github.io' || url.username || url.password || url.pathname !== '/bsd-contracts/bsd-contract-signing-seller.html') continue;
    if (url.searchParams.getAll('pf').length !== 1 || url.searchParams.get('pf') !== prefillToken) continue;
    candidates.push({ link, url });
  }
  if (candidates.length !== 1) return review('ambiguous_or_missing_sent_link');
  const { link, url } = candidates[0];
  if (['notes', 'notesId'].some(k => url.searchParams.get(k)?.trim())) return review('custom_terms_require_review');
  const fees = url.searchParams.getAll('oneTimePayment');
  const breakdown = fees.length === 1 ? feeBreakdown(fees[0]) : null;
  const shown = feeBreakdown(displayedFee);
  if (!breakdown || !shown || breakdown.net_agorot !== shown.net_agorot) return review('fee_mismatch_or_invalid');
  return { status: breakdown.net_agorot === 0 ? 'no_charge' : 'calculated', source_code: link.code, ...breakdown };
}
