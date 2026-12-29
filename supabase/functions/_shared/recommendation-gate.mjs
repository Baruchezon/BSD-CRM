// Shared recommendation/distribution gate (delegated-decisions isolated copy).
// One decision for match-suggestions-report, alert-match, bsd-alert-auto, bsd-alert-digest, and business-advisor.
// Pure JS. No I/O, no writes.

const TEST_RE = /is_test|\btraining\b|הדרכה|כרטיס בדיקה|רשומת בדיקה/i;

export function isTestOrTraining(row) {
  if (!row) return false;
  if (row.is_test === true || row.training === true) return true;
  const type = String(row.buyer_type || row.record_type || row.crm_stage || '').toLowerCase();
  if (type === 'training' || type === 'test') return true;
  const name = String(row.full_name || row.internal_name || row.first_name || '').trim();
  if (/^בדיקה(\s|$)/.test(name) || /בדיקה וואטסאפ/.test(name)) return true;
  const blob = [row.notes, row.intake_important_details, row.manager_notes, row.internal_business_summary].filter(Boolean).join(' ');
  return TEST_RE.test(blob);
}

export function subscriberMapping(subscriber) {
  if (!subscriber) return { status: 'uncertain', buyerId: null };
  const buyerId = subscriber.lead_id || subscriber.buyer_id || subscriber.crm_lead_id || null;
  if (buyerId) return { status: 'mapped', buyerId: String(buyerId) };
  return { status: 'uncertain', buyerId: null };
}

export function priorMatchExists(matches, buyerId, businessId) {
  if (!buyerId || !businessId || !Array.isArray(matches)) return false;
  return matches.some(m => m && String(m.buyer_id || '') === String(buyerId) && String(m.business_id || '') === String(businessId));
}

/**
 * Matches missing buyer_id cannot be guessed and must not be deleted.
 * Returns the set of business_ids that have at least one match row with missing buyer_id,
 * so the shared gate forces safe review / blocks automatic outreach on those businesses.
 */
export function businessesWithUnmappedMatches(matches) {
  const out = new Set();
  if (!Array.isArray(matches)) return out;
  for (const m of matches) {
    if (m && !m.buyer_id && m.business_id) out.add(String(m.business_id));
  }
  return out;
}

const WORD_NUM = {
  'אחד': 1, 'אחת': 1, 'שתיים': 2, 'שניים': 2, 'שני': 2, 'שתי': 2,
  'שלושה': 3, 'שלוש': 3, 'ארבעה': 4, 'ארבע': 4, 'חמישה': 5, 'חמש': 5,
  'שישה': 6, 'שש': 6, 'שבעה': 7, 'שבע': 7, 'שמונה': 8, 'תשעה': 9, 'תשע': 9, 'עשרה': 10, 'עשר': 10
};

/**
 * Reject fuzzy range-floor phrases from notes/correspondence (e.g. "גבוהים מארבעה–חמישה מיליון" / "מעל 4–5 מיליון")
 * as a binding budget floor. Only explicit verified fields/criteria may bind.
 */
export function statedBudgetFromCorrespondence(text) {
  const raw = String(text || '');
  if (!raw.trim()) return null;
  if (/תקציב\s*\/\s*הון עצמי\s*:\s*לא נאמרו|לא נאמר(?:ו)? תקציב|תקציב לא נאמר/.test(raw)) {
    return { kind: 'unstated' };
  }
  const words = Object.keys(WORD_NUM).join('|');
  const wordRange = raw.match(new RegExp('(?:גבוהים\\s+מ|מעל|יותר\\s+מ)?\\s*(' + words + ')\\s*[–-]\\s*(' + words + ')\\s*(מיליון|מליון|אלף)', 'u'));
  if (wordRange) {
    const around = raw.slice(Math.max(0, wordRange.index - 24), wordRange.index + wordRange[0].length + 24);
    const isFloor = /גבוהים\s+מ|מעל|יותר\s+מ|וכנראה יותר/.test(around);
    if (isFloor) {
      return { kind: 'unverified_floor_rejected', source: 'correspondence', quote: wordRange[0].trim() };
    }
    const a = WORD_NUM[wordRange[1]];
    const b = WORD_NUM[wordRange[2]];
    const mult = /מיליון|מליון/.test(wordRange[3]) ? 1e6 : 1e3;
    return { kind: 'range', lo: Math.min(a, b) * mult, hi: Math.max(a, b) * mult, source: 'correspondence', quote: wordRange[0].trim() };
  }
  const numFloor = raw.match(/(?:גבוהים\s+מ|מעל|יותר\s+מ)\s*(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*(מיליון|מליון)/u);
  if (numFloor) {
    return { kind: 'unverified_floor_rejected', source: 'correspondence', quote: numFloor[0].trim() };
  }
  return null;
}

function dateValue(dmy) {
  const m = String(dmy).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (!m) return 0;
  return Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
}

export function latestCorrespondence(lead, extraNotes = []) {
  const parts = [];
  const add = (text) => { if (text) parts.push(String(text)); };
  add(lead?.intake_conversation_summary);
  add(lead?.meeting_summary);
  add(lead?.intake_customer_wants);
  add(lead?.intake_important_details);
  for (const n of extraNotes || []) add(typeof n === 'string' ? n : n?.note_text);
  const blob = parts.join('\n');
  if (!blob.trim()) return '';
  const marks = [...blob.matchAll(/\d{1,2}\.\d{1,2}\.\d{4}/g)];
  if (!marks.length) return blob;
  let best = marks[0];
  for (const m of marks) if (dateValue(m[0]) >= dateValue(best[0])) best = m;
  const start = best.index;
  let end = blob.length;
  for (const m of marks) {
    if (m.index > start && dateValue(m[0]) !== dateValue(best[0])) { end = m.index; break; }
  }
  const section = blob.slice(start, end);
  return section.trim() ? section : blob;
}

export function correspondenceSaysNoDedicatedSector(text) {
  return /אין תחום ייעודי|בלי תחום ייעודי|ללא תחום ייעודי|לא תחום ספציפי|אין תחום ספציפי/.test(String(text || ''));
}

export function budgetPointsFor(budget, points) {
  if (!budget || budget.kind === 'unverified_floor_rejected') return 0;
  return points;
}

/**
 * Final eligibility. Does not remove a read-only suggestion; it only decides outreach.
 */
export function applySharedGate(ctx = {}) {
  const blocks = [];
  if (isTestOrTraining(ctx.buyer) || isTestOrTraining(ctx.business) || isTestOrTraining(ctx.subscriber)) blocks.push('test_record');
  if (ctx.existingMatch) blocks.push('existing_match');
  if (ctx.unmappedMatchOnBusiness) blocks.push('unmapped_match_review');
  if (ctx.distributed) blocks.push('previous_distribution');

  if (ctx.subscriberPath) {
    const mapping = ctx.mapping || subscriberMapping(ctx.subscriber);
    if (mapping.status !== 'mapped') blocks.push('mapping_uncertain');
    if (mapping.status === 'mapped' && ctx.priorMatchesChecked !== true) blocks.push('prior_match_unchecked');
    if (ctx.priorMatch) blocks.push('existing_match');
  }

  const sectorSource = ctx.sectorSource || '';
  if (ctx.sectorKind && ctx.sectorKind !== 'same') blocks.push('sector_review');
  if (sectorSource === 'notes') blocks.push('sector_review');
  if (ctx.explicitSectorUnknown) blocks.push('sector_review');
  if (ctx.noDedicatedSector) blocks.push('sector_review');

  const budget = ctx.budget;
  const price = ctx.price;
  if (ctx.explicitCriterionMissing) blocks.push('explicit_criterion_missing');
  if (!budget || budget.source === 'notes' || budget.kind === 'unverified_floor_rejected') blocks.push('budget_review');
  else if (price == null || !(Number(price) > 0)) blocks.push('budget_review');
  else if (budget.kind === 'floor' || budget.floor) {
    if (Number(price) < Number(budget.lo)) blocks.push('budget_review');
  } else if (budget.hi != null && Number(price) > Number(budget.hi)) blocks.push('budget_review');

  const requestedProfit = Number(ctx.requestedProfit);
  if (requestedProfit > 0) {
    const actual = ctx.actualProfit == null ? null : Number(ctx.actualProfit);
    if (actual == null || !Number.isFinite(actual)) blocks.push('profit_review');
    else if (actual < requestedProfit) blocks.push('profit_review');
  }

  if (ctx.geoOk === false) blocks.push('location_review');

  if (ctx.outreachEligible === false && ctx.outreachBlock && !blocks.includes(ctx.outreachBlock)) {
    blocks.push(ctx.outreachBlock);
  }

  const unique = [...new Set(blocks)];
  const eligible = unique.length === 0 && ctx.outreachEligible !== false;
  return {
    outreach_eligible: eligible,
    outreach_block: eligible ? null : (unique[0] || ctx.outreachBlock || 'review'),
    review: !eligible,
    blocks: unique,
    budget_points: (!budget || budget.source === 'notes' || budget.kind === 'unverified_floor_rejected') ? 0 : ctx.budgetPoints
  };
}
