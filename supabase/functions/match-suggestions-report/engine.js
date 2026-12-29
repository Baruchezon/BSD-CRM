// מנוע «התאמות AI חכמות» (v10).
// עדיפות: תחום מדויק, אחר כך אותה ליגה (מסעדה/בית קפה/מאפייה), אחר כך תקציב, ורק אז מיקום ושאר הבקשות.
// שולל תחום במפורש (לא מזון / לא מסעדות / בלי הסעדה / מלבד) פוסל את העסק. בלי חקר חיצוני.
// קובץ JS טהור בלי תלות ב-Deno/דפדפן: הפונקציה index.ts מייבאת אותו, והבדיקות מריצות אותו ב-node.
// לא נשלחים נתונים לשום שירות חיצוני ולא נדרש מפתח בתשלום - הניתוח כולו מקומי:
//   * לומד את כל העסקים הפעילים (שדות, מספרים, תיאור, תקציר אנונימי, סיכום פנימי, הערות)
//   * לומד את כל הקונים הפעילים (מה ביקשו, הערות, אזור, תקציב - גם כשהתקציב כתוב רק בהערות)
//   * מציע רק צירופים שאינם כבר בטבלת ההתאמות, ורק מעל 60%
//   * לכל הצעה: משפט סיכום, "למה זה מתאים", "מה לא מתאים / לשים לב", ו"איך הגענו לאחוז" - בעברית פשוטה.

import { applySharedGate, latestCorrespondence, statedBudgetFromCorrespondence, correspondenceSaysNoDedicatedSector, isTestOrTraining, businessesWithUnmappedMatches } from '../_shared/recommendation-gate.mjs';

export const ENGINE_VERSION = 10;
export const MIN_SCORE = 61;

// ---------------------------------------------------------------------------
// נרמול טקסט עברי
const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\u0591-\u05C7]/g, '')            // ניקוד וטעמים
    .replace(/[ךםןףץ]/g, c => FINALS[c])
    .replace(/["'״׳`]/g, '')
    .replace(/([\u05d0-\u05ea])\1+/g, '$1');      // מאפייה -> מאפיה (רק אותיות עבריות, לא ספרות)
}
export function tokens(s) {
  return norm(s).replace(/[^\u05d0-\u05eaa-z0-9]+/g, ' ').split(' ').filter(Boolean);
}
const PREFIXES = ['', 'ו', 'ה', 'ב', 'ל', 'מ', 'ש', 'כ', 'וה', 'וב', 'ול', 'ומ', 'שה', 'שב', 'לה', 'מה', 'בה', 'כש', 'וש'];
// האם המילה (token) היא צורה של מילת המפתח: עם תחילית (ו/ה/ב/ל/מ/ש) ועם סיומת קצרה (ים/ות/יה...)
function tokenIs(token, kw) {
  for (const p of PREFIXES) {
    if (p && !token.startsWith(p)) continue;
    const rest = token.slice(p.length);
    if (!rest.startsWith(kw)) continue;
    const extra = rest.length - kw.length;
    if (kw.length <= 2 ? extra === 0 : extra <= 3) return true;
  }
  return false;
}
// מחפש ביטוי (מילה אחת או כמה) בתוך רשימת מילים. מחזיר את מיקומי ההתחלה.
// Invert tokenIs once per token array. Preserve prefix/suffix rules, phrase
// positions and keyword order. Weak keys keep all private text request-local.
const indexes = new WeakMap();
const prefixSet = new Set(PREFIXES);
function indexWords(toks) {
  const positions = new Map();
  for (let i = 0; i < toks.length; i++) {
    const word = toks[i];
    for (let start = 0; start <= 2 && start < word.length; start++) {
      if (start && !prefixSet.has(word.slice(0, start))) continue;
      for (let end = word.length; end >= word.length - 3 && end > start; end--) {
        if (end < word.length && end - start <= 2) break;
        const key = word.slice(start, end);
        let list = positions.get(key);
        if (!list) positions.set(key, list = []);
        if (list[list.length - 1] !== i) list.push(i);
      }
    }
  }
  indexes.set(toks, positions);
  return positions;
}
const dictionary = new Map();
function phraseWords(phrase) {
  return dictionary.get(phrase) || tokens(phrase);
}
function findPhrase(toks, phrase) {
  const kws = phraseWords(phrase);
  if (!kws.length || !toks.length) return [];
  const first = (indexes.get(toks) || indexWords(toks)).get(kws[0]);
  if (!first) return [];
  if (kws.length === 1) return first;
  return first.filter(i => {
    if (i + kws.length > toks.length) return false;
    for (let j = 1; j < kws.length; j++) if (!tokenIs(toks[i + j], kws[j])) return false;
    return true;
  });
}

// ---------------------------------------------------------------------------
// תחומים. group = משפחה רחבה (התאמה חלקית בין תחומים שונים באותה משפחה).
export const SECTORS = [
  { id: 'food_general', label: 'מזון', group: 'food', kw: ['מזון', 'אוכל'] },
  { id: 'restaurant', label: 'מסעדה / מזון מהיר', group: 'food', kw: ['מסעדה', 'מסעדנות', 'מסעדות', 'שווארמה', 'שוורמה', 'שאורמה', 'פלאפל', 'המבורגר', 'פיצה', 'פיצריה', 'סושי', 'חומוס', 'גריל', 'מזון מהיר', 'טורטיה', 'מקסיקני', 'מקסקני', 'מקסקנית', 'מקסיקנית', 'איטלקית', 'אוכל מוכן', 'הסעדה', 'קייטרינג', 'כריכי בשר', 'מסעדת', 'גלידריה'] },
  { id: 'cafe', label: 'בית קפה', group: 'food', kw: ['בית קפה', 'בתי קפה', 'קפה', 'קונדיטוריה'] },
  { id: 'bakery', label: 'מאפייה', group: 'food', kw: ['מאפיה', 'מאפה', 'מאפים', 'לחם', 'חלות', 'עוגות', 'בית מאפה'] },
  { id: 'catering', label: 'הסעדה / קייטרינג', group: 'food', kw: ['הסעדה', 'קייטרינג', 'שירותי הסעדה'] },
  { id: 'food_prod', label: 'ייצור מזון', group: 'food', kw: ['ייצור מזון', 'יצור מזון', 'מפעל מזון', 'מאפה תעשייתי'] },
  { id: 'pub', label: 'פאב / בר', group: 'food', kw: ['פאב', 'בר', 'ביסטרו', 'מועדון לילה'] },
  { id: 'grocery', label: 'סופרמרקט / מכולת', group: 'retail_food', kw: ['סופרמרקט', 'סופר מרקט', 'סופמרקט', 'סופר', 'מינימרקט', 'מכולת', 'מרכול', 'קמעונאות מזון', 'קמאונאות מזון', 'טוטו', 'לוטו', 'קיוסק', 'פיצוציה', 'מרקט'] },
  { id: 'produce', label: 'פירות וירקות', group: 'retail_food', kw: ['ירקות', 'פירות', 'ירקן', 'ירקניה'] },
  { id: 'fashion', label: 'אופנה / ביגוד', group: 'retail', kw: ['ביגוד', 'הלבשה', 'אופנה', 'בוטיק', 'בגדים', 'נעליים'] },
  { id: 'retail', label: 'חנות / מסחר קמעונאי', group: 'retail', kw: ['חנות', 'חנויות', 'קמעונאות'] },
  { id: 'toys', label: 'צעצועים', group: 'retail', kw: ['צעצועים', 'צעצוע', 'חנות צעצועים'] },
  { id: 'gifts', label: 'מתנות / אקססוריז', group: 'retail', kw: ['מתנות', 'אקססוריז'] },
  { id: 'building_supply', label: 'חומרי בניין / חשמל', group: 'trade', kw: ['חומרי בנין', 'חומרי בניה', 'צורכי חשמל', 'צרכי חשמל', 'אינסטלציה', 'כלי עבודה'] },
  { id: 'import', label: 'ייבוא / סיטונאות / הפצה', group: 'trade', kw: ['יבוא', 'ייבוא', 'יבואן', 'סיטונאות', 'סיטונאי', 'הפצה', 'מפיץ', 'שיווק והפצה'] },
  { id: 'ecommerce', label: 'מסחר אונליין', group: 'tech', kw: ['מסחר אלקטרוני', 'מסחר מקוון', 'איקומרס', 'ecommerce', 'commerce', 'ebay', 'איביי', 'אמזון', 'amazon', 'shopify', 'שופיפיי', 'חנות אינטרנטית', 'חנויות אינטרנטיות', 'חנות אונליין', 'חנות וירטואלית', 'מכירות אונליין', 'מכירה אונליין'] },
  { id: 'factory', label: 'מפעל / ייצור', group: 'industry', kw: ['מפעל', 'מפעלים', 'יצור', 'ייצור', 'יצרן', 'תעשיה', 'תעשייתי', 'נגריה', 'מסגריה', 'הרמה', 'אלומיניום', 'עיבוד שבבי', 'cnc'] },
  { id: 'transport', label: 'הסעות / תחבורה', group: 'transport', kw: ['הסעות', 'היסעים', 'אוטובוסים', 'אוטובוס', 'מיניבוסים', 'מיניבוס', 'תחבורה', 'מוניות', 'מונית', 'הובלות', 'שליחויות', 'לוגיסטיקה'] },
  { id: 'maintenance', label: 'אחזקת מבנים / ניהול ועדי בתים', group: 'services', kw: ['אחזקת מבנים', 'אחזקות', 'אחזקה', 'ניהול מבנים', 'ועדי בתים', 'ועד בית', 'ניהול נכסים', 'ניהול בנינים', 'ניקיון', 'תחזוקת בניינים', 'תחזוקת מבנים'] },
  { id: 'construction', label: 'בנייה / קבלנות', group: 'build', kw: ['קבלן', 'קבלנות', 'חברת בניה', 'בניה', 'בנייה', 'ג1', 'ג2', 'סיווג קבלני', 'שיפוצים', 'מתועשת'] },
  { id: 'engineering', label: 'הנדסה', group: 'build', kw: ['הנדסה', 'הנדסי', 'מהנדס', 'תכנון קונסטרוקציה'] },
  { id: 'kids', label: 'ילדים / פנאי / משחקייה', group: 'leisure', kw: ['משחקיה', 'משחקיות', 'מישחקיות', 'ילדים', 'נוער', 'צהרון', 'חוגים', 'נינגה', 'טיפוס', 'ימי הולדת', 'מרכז אתגרי', 'אתגרים'] },
  { id: 'sport', label: 'ספורט / אופניים', group: 'leisure', kw: ['ספורט', 'אופניים', 'אופנים', 'רכיבה', 'כושר', 'סטודיו'] },
  { id: 'beauty', label: 'יופי / אסתטיקה', group: 'health', kw: ['אסתטיקה', 'קוסמטיקה', 'מספרה', 'יופי', 'ציפורניים', 'הזעת יתר', 'רפואה אסתטית', 'קליניקה'] },
  { id: 'ambulance', label: 'אמבולנסים והסעות רפואיות', group: 'health', kw: ['אמבולנס', 'אמבולנסים', 'הסעות רפואיות', 'הסעת חולים', 'העברת חולים', 'פינוי רפואי', 'רפואת חירום'] },
  { id: 'automotive', label: 'מוסך ואבזור רכב', group: 'vehicle', kw: ['מוסך', 'מוסכים', 'אבזור רכב', 'אביזרי רכב', 'מיגון רכב', 'ווי גרירה', 'נגררים', 'מוסכי רכב', 'תיקוני רכב', 'שירותי רכב', 'ענף הרכב'] },
  { id: 'petcare', label: 'טיפוח ושירותים לחיות מחמד', group: 'pets', kw: ['מספרת כלבים', 'מספרה לכלבים', 'טיפוח כלבים', 'חיות מחמד'] },
  { id: 'furniture', label: 'ריהוט ועיצוב הבית', group: 'retail', kw: ['רהיטים','ריהוט','עיצוב הבית','עיצוב לבית'] },
  { id: 'marine', label: 'תיירות ימית והשכרת סירות', group: 'hospitality', kw: ['תיירות ימית','השכרת סירות','השכרת יאכטות','ספורט ימי'] },
  { id: 'medical', label: 'רפואה / בריאות', group: 'health', kw: ['רפואה', 'מרפאה', 'שירותי רפואה', 'שירותים רפואיים', 'שירותי בריאות', 'בריאות', 'מכשור רפואי', 'הידרותרפיה', 'טיפולים במים'] },
  { id: 'hotel', label: 'מלון / אירוח', group: 'hospitality', kw: ['מלון', 'מלונות', 'צימר', 'צימרים', 'אירוח', 'אכסניה', 'הוסטל'] },
  { id: 'events', label: 'אירועים / הפקות', group: 'hospitality', kw: ['אולם אירועים', 'גן אירועים', 'הפקות אירועים', 'הפקת אירועים'] },
  { id: 'laundry', label: 'מכבסה', group: 'services', kw: ['מכבסה', 'מכבסות', 'ניקוי יבש'] },
  { id: 'judaica', label: 'יודאיקה', group: 'industry', kw: ['יודאיקה', 'שופרות', 'שופר'] },
  { id: 'tv_tech', label: 'טכנולוגיה / אלקטרוניקה', group: 'tech', kw: ['טלויזיה', 'טלוויזיה', 'מתקני טלויזיה', 'אלקטרוניקה', 'מחשבים', 'סלולר', 'הייטק', 'תוכנה', 'אפליקציה', 'אפליקציות', 'דיגיטל'] },
];
const SECTOR_BY_ID = Object.fromEntries(SECTORS.map(s => [s.id, s]));
const PHYSICAL = new Set(['automotive','petcare','marine','ambulance','furniture','restaurant', 'cafe', 'bakery', 'pub', 'grocery', 'produce', 'kids', 'sport', 'beauty', 'hotel', 'events', 'laundry', 'maintenance', 'transport', 'construction', 'retail', 'toys', 'gifts', 'fashion', 'building_supply']);
const GROUP_LABEL = { vehicle: 'שירותי רכב', pets: 'חיות מחמד', food: 'מזון ומסעדנות', retail_food: 'קמעונאות מזון', retail: 'מסחר קמעונאי', trade: 'מסחר וסיטונאות', tech: 'טכנולוגיה ואתרים', industry: 'תעשייה וייצור', transport: 'תחבורה והסעות', services: 'שירותים', build: 'בנייה והנדסה', leisure: 'פנאי וילדים', health: 'בריאות ויופי', hospitality: 'אירוח ואירועים' };
// ליגה = אותו group. כאן רק קרבה חלקית, מתחת לליגה.
const NEAR_GROUPS = [['food', 'retail_food'], ['retail', 'trade'], ['trade', 'industry'], ['trade', 'tech'], ['hospitality', 'food'], ['build', 'industry']];
const SECTOR_EXACT = 58;
const SECTOR_LEAGUE = 44;
const SECTOR_NEAR = 16;
const SECTOR_OPEN = 22;
// מילים שמזוהות כמפתח רק כשהן לבד (מילים קצרות/כלליות שמופיעות בהרבה הקשרים)
const WEAK_KW = new Set(['לוגיסטיקה', 'יצור', 'ייצור', 'קמעונאות', 'מאפים', 'עוגות', 'בר', 'סופר', 'קפה', 'חנות', 'חנויות', 'מרקט', 'ילדים', 'נוער', 'אחזקה', 'אחזקות', 'פלטפורמה', 'דיגיטל', 'דיגיטלי', 'אינטרנט', 'הרמה', 'אירועים', 'זכיינות', 'מתנות', 'לחם', 'טיפוס', 'סטודיו', 'כושר', 'אירוח', 'מונית', 'אוטובוס'].map(norm));

// מוצא תחומים בטקסט. מחזיר מפה sectorId -> { pos:[...], kw }
function sectorHits(toks) {
  const out = new Map();
  for (const s of SECTORS) {
    for (const kw of s.kw) {
      const pos = findPhrase(toks, kw);
      if (!pos.length) continue;
      const cur = out.get(s.id) || { pos: [], kw, strong: false };
      cur.pos.push(...pos);
      if (!WEAK_KW.has(norm(kw))) { cur.strong = true; cur.kw = kw; }
      out.set(s.id, cur);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// גיאוגרפיה
const REGIONS = {
  north: { label: 'צפון', cities: ['כרמיאל', 'נהריה', 'עכו', 'צפת', 'טבריה', 'עפולה', 'נצרת', 'נוף הגליל', 'קרית שמונה', 'מעלות', 'טמרה', 'סכנין', 'שפרעם', 'מגדל העמק', 'יקנעם', 'בית שאן', 'קצרין', 'גליל', 'עמיעד', 'ראש פינה', 'דליית אל כרמל', 'דיר אל אסד', 'גלבוע', 'עמק יזרעאל'] },
  haifa: { label: 'חיפה והקריות', cities: ['חיפה', 'קרית אתא', 'קרית ביאליק', 'קרית מוצקין', 'קרית ים', 'נשר', 'טירת כרמל', 'זכרון יעקב', 'חדרה', 'עתלית', 'דור', 'פרדס חנה', 'כרכור', 'בנימינה', 'אור עקיבא', 'קיסריה'] },
  sharon: { label: 'שרון', cities: ['נתניה', 'כפר יונה', 'כפר סבא', 'רעננה', 'הוד השרון', 'הרצליה', 'רמת השרון', 'טייבה', 'טירה', 'קלנסווה', 'אבן יהודה', 'כוכב יאיר', 'צור יגאל', 'צורן', 'קדימה', 'תל מונד', 'גליל ים', 'שרון', 'גני תקווה'] },
  center: { label: 'מרכז / גוש דן', cities: ['תל אביב', 'יפו', 'רמת גן', 'גבעתיים', 'בני ברק', 'פתח תקווה', 'פתח תקוה', 'חולון', 'בת ים', 'קרית אונו', 'אור יהודה', 'יהוד', 'גבעת שמואל', 'ראש העין', 'אלעד', 'כפר קאסם', 'סביון', 'גוש דן', 'מרכז', 'מרכז הארץ', 'פלורנטין', 'גני תקוה', 'גלגוליה', 'שוהם', 'משמר השבעה'] },
  shfela: { label: 'שפלה', cities: ['ראשון לציון', 'ראשלצ', 'ראשל', 'רחובות', 'נס ציונה', 'יבנה', 'רמלה', 'לוד', 'מודיעין', 'באר יעקב', 'גדרה', 'מזכרת בתיה', 'קרית עקרון', 'גן יבנה', 'בני דרור', 'שפלה', 'מכבים', 'רעות', 'שילת', 'מבשרת', 'בית שמש'] },
  jerusalem: { label: 'ירושלים והסביבה', cities: ['ירושלים', 'מבשרת ציון', 'בית שמש', 'מעלה אדומים', 'אפרת', 'efrat', 'גבעת זאב', 'ביתר עילית', 'מודיעין עילית', 'גילה'] },
  greece: { label: 'יוון', cities: ['רודוס','יוון','אתונה'] },
  south: { label: 'דרום', cities: ['באר שבע', 'אשדוד', 'אשקלון', 'קרית גת', 'קרית מלאכי', 'שדרות', 'נתיבות', 'אופקים', 'דימונה', 'ערד', 'אילת', 'רהט', 'להבים', 'עומר', 'מיתר', 'דרום', 'נגב'] },
};
const NEAR_REGIONS = [['center', 'sharon'], ['center', 'shfela'], ['shfela', 'jerusalem'], ['shfela', 'south'], ['sharon', 'haifa'], ['haifa', 'north']];
const ABROAD = ['יוון', 'רודוס','ארגנטינה', 'צרפת', 'פלורידה', 'מיאמי', 'ארהב', 'ארצות הברית', 'אמריקה', 'לונדון', 'אנגליה', 'קנדה', 'ונצואלה', 'חול', 'usa', 'france'];
const CITY_WORDS = new Set(Object.values(REGIONS).flatMap(r => r.cities.flatMap(c => tokens(c))));
const places = Object.entries(REGIONS).flatMap(([region,r]) => r.cities.map(city => {
  const word = tokens(city).join(' ');
  return { region, city, len: word.length + 2, exact: ' '+word+' ', b: ' ב'+word+' ', h: ' ה'+word+' ' };
})).sort((a,b) => b.len - a.len);
export function regionOf(text) {
  const t = ' ' + tokens(text).join(' ') + ' ';
  if (!t.trim()) return null;
  // עיר מדויקת קודם (תל אביב לפני "מרכז")
  for (const p of places) {
    if (t.includes(p.exact) || t.includes(p.b) || t.includes(p.h)) {
      return {region:p.region, city:p.city, len:p.len};
    }
  }
  return null;
}
function isAbroad(text) {
  const t = tokens(text);
  return ABROAD.some(a => findPhrase(t, a).length > 0);
}
const CITY_ALIASES = { 'ראשלצ': 'ראשון לציונ', 'ראשל': 'ראשון לציונ', 'רשלצ': 'ראשון לציונ', 'תא': 'תל אביב', 'פת': 'פתח תקוה', 'efrat': 'אפרת', 'ים': 'בת ים' };
function canonCity(s) { const t = tokens(s).join(' '); return CITY_ALIASES[t] || t; }
function sameCity(a, b) {
  const x = canonCity(a), y = canonCity(b);
  return !!x && !!y && (x === y || (' ' + x + ' ').includes(' ' + y + ' ') || (' ' + y + ' ').includes(' ' + x + ' '));
}
function regionsNear(a, b) { return NEAR_REGIONS.some(([x, y]) => (x === a && y === b) || (x === b && y === a)); }

// ---------------------------------------------------------------------------
// כסף: "תקציב בין 500-700 אלף", "עד 1 מיליון", "100,000 עד 150,000", "1.5 מיליון ש"ח"
export function parseMoneyMentions(text) {
  const t = norm(text).replace(/,(?=\d{3})/g, '');
  const out = [];
  const re = /(\d+(?:\.\d+)?)(?:\s*(?:[-–]|עד)\s*(\d+(?:\.\d+)?))?\s*(מיליונ|מליונ|מיליון|מליון|מלי|אלפ|אלף|k|m)?/g;
  let m;
  while ((m = re.exec(t))) {
    const unit = m[3] || '';
    const mult = /^(מיליונ|מליונ|מיליון|מליון|מלי|m)/.test(unit) ? 1e6 : /^(אלפ|אלף|k)/.test(unit) ? 1e3 : 1;
    const lo = parseFloat(m[1]) * mult;
    const hi = m[2] ? parseFloat(m[2]) * mult : lo;
    if (hi >= 50000 && hi <= 200e6) out.push({ lo, hi, at: m.index, raw: m[0].trim() });
  }
  return out;
}
// תקציב קונה מהטקסט: רק מספר שמופיע ליד מילה כמו תקציב/עד/השקעה/הון
export function budgetFromText(text) {
  const t = norm(text).replace(/,(?=\d{3})/g, '');
  const mentions = parseMoneyMentions(text);
  let best = null;
  for (const mm of mentions) {
    const before = t.slice(Math.max(0, mm.at - 40), mm.at);
    if (/(תקציב|עד|השקעה|להשקיע|הון|יכולת|מחפש השקעה|בין)/.test(before)) {
      // אם ממש לפני כתוב "מכר ב..." זה לא תקציב
      if (/מכר|מחזור|רווח|שכירות/.test(before.slice(-15))) continue;
      if (!best || mm.hi > best.hi) best = mm;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
const INTEREST = ['מתעניין', 'מתענין', 'מתעניינת', 'התעניין', 'התענין', 'התעניינה', 'מעוניין', 'מעונין', 'מעוניינת', 'מחפש', 'מחפשת', 'מחפשים', 'רוצה', 'רוצים', 'בקשר ל', 'בנוגע ל', 'לגבי', 'לרכוש', 'רכישה', 'רכישת', 'לקנות', 'להתרחב', 'עניין'];
const BACKGROUND = ['בעל', 'בעלת', 'בעלים', 'עוסק', 'עוסקת', 'עובד', 'עובדת', 'היה לו', 'היה לה', 'בעבר', 'יש לו', 'יש לה', 'מנהל', 'מנהלת', 'שכיר', 'שכירה', 'מומחה', 'שותף ב', 'הגיע מ', 'מכר את'];
const NEG_AFTER_MENTION = /^(?:\S+\s+){0,11}?(?:ו?לא\s+(?:מעוני|מעונ|מתאימ|רלונטי|רלוונטי|מתענינ|רוצה|רצה|התחבר|אהב)|פחות\s+מתאימ|ירד\s+מ|פסל)/;
const PRESENTED_BEFORE = ['הצעתי', 'שלחתי', 'הצגתי', 'נשלח', 'נשלחה', 'ניתנ לו', 'קיבל'];
const OPEN_FIELD = ['לא נעול', 'לא נעולה', 'פתוח לכל', 'פתוחה לכל', 'כל תחום', 'לא תחום ספציפי', 'לא מגיעה עם תחום', 'לא מגיע עם תחום', 'פתוחה לתחומים', 'פתוח לתחומים', 'אני פתוחה', 'אני פתוח', 'כל עסק רווחי'];
const GENERIC_NAME_WORDS = new Set(tokens('בתחומ בתחום מסחר המסחר תעשיות יזמות מוצרי ומוצרי בית מלון למכירה מספרה מספרת חנות פינת עסק חברה חברת בעמ בע מ ltd מסעדה מסעדת חנות סניף רשת קבוצת קבוצה מרכז שירותי שירותים ניהול ייבוא יבוא שיווק מפעל ישראל הקו החדש בית של את עם תל אביב ירושלים חיפה דמו').concat(SECTORS.flatMap(s => s.kw.flatMap(k => tokens(k)))));

for (const term of [...SECTORS.flatMap(s=>s.kw), ...INTEREST, ...BACKGROUND, ...ABROAD, ...OPEN_FIELD]) {
  dictionary.set(term, tokens(term));
}
const interestTokens = new Set(INTEREST.flatMap(phraseWords));
function snippet(text, start, len = 90) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (s.length <= len) return s;
  const from = Math.max(0, Math.min(start, s.length - len));
  return (from > 0 ? '…' : '') + s.slice(from, from + len).trim() + (from + len < s.length ? '…' : '');
}
// מוצא היכן בטקסט הגולמי מופיעה מילת מפתח (לציטוט קריא)
function quoteAround(raw, kw) {
  const s = String(raw || '').replace(/\s+/g, ' ');
  const n = norm(s);
  const k = norm(kw);
  const i = n.indexOf(k);
  if (i < 0) return '';
  return snippet(s, i - 35, 95);
}
function fmtMoney(n) {
  if (n == null || isNaN(n)) return '';
  if (n >= 1e6) return (Math.round(n / 1e5) / 10).toLocaleString('he-IL') + ' מיליון ₪';
  if (n >= 1e3) return Math.round(n / 1e3).toLocaleString('he-IL') + ' אלף ₪';
  return Math.round(n).toLocaleString('he-IL') + ' ₪';
}
const TO_FINAL = { 'כ': 'ך', 'מ': 'ם', 'נ': 'ן', 'פ': 'ף', 'צ': 'ץ' };
const displayWord = w => w.length > 1 && TO_FINAL[w.slice(-1)] ? w.slice(0, -1) + TO_FINAL[w.slice(-1)] : w;
const firstName = n => String(n || '').trim().split(/\s+/)[0] || 'הקונה';

// ---------------------------------------------------------------------------
// פרופיל עסק
// Only explicit descriptions of this business can corroborate its activity.
// Don't turn research on competitors, leads, reviews or nearby shops into sectors.
function researchedSectors(b) {
  const supported = new Set();
  if (b._anon_scope) return supported;
  for (const text of new Set([b.pre_research, b.market_research_brief])) {
    if (typeof text !== 'string' || !text) continue;
    let verified = false;
    for (const line of text.split(/[\n;]+/)) {
      if (/השער|לא מאומת|חלקית|לבדיקה|מתחר|שכנ[הי]|המלצות|סביבת העסק|מועמד|טעון אימות/.test(line)) { verified = false; continue; }
      if (/^\s*[✅•*]?\s*מאומת/.test(line)) verified = true;
      if (!verified && !/^\s*[•*]?\s*(?:העסק:|פעילות לפי האתר|מאומת מהאתר|מהות העסק|פעילות העסק|תחום פעילות|פעילות החברה|עיקר הפעילות|שירותי העסק|מוצרי העסק|העסק עוסק|החברה עוסקת|העסק מתמחה|החברה מתמחה)\s*[:־–—\- ]/.test(line)) continue;
      if (/השוואה|ביקור[ות]|חלופ|סביבה|שוק ה|בקרבת|סמוך|ליד |השער|לא |אינו|לשעבר|ייתכן|יתכן|ספק|טעון|אפשרות|מומלץ|הסבה|נראה ש|ללא |לאימות/.test(line)) continue;
      for (const [id,hit] of sectorHits(tokens(line))) if (hit.strong) supported.add(id);
    }
  }
  return supported;
}
function businessLocation(b) {
  const city = String(b.city || '').trim();
  const fromCity = regionOf(city);
  if (fromCity) return { city, reg: fromCity };
  // A street called Jerusalem or Eilat isn't evidence of the city.
  const parts = String(b.address || '').split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
  const last = parts.at(-1) || '';
  const addr = regionOf(last);
  const fromAddress = addr && canonCity(addr.city) === canonCity(last) ? addr : null;
  return { city: city || fromAddress?.city || '', reg: fromAddress || regionOf(b.region) };
}
export function profileBusiness(b, extraNotes = []) {
  const primaryRaw = [b.field, b.category, b.subcategory, b.anon_display_name, b.short_description, b.anon_summary].filter(Boolean).join(' . ');
  const secondaryRaw = [b.internal_business_summary, b.notes, ...extraNotes].filter(Boolean).join(' . ');
  const structRaw = [b.field, b.category, b.subcategory].filter(Boolean).join(' ');
  const pt = tokens(primaryRaw), st = tokens(secondaryRaw);
  const hitsStruct = sectorHits(tokens(structRaw));
  const hitsPrimary = sectorHits(pt);
  const researched = researchedSectors(b);
  const explicit = sectorHits(tokens(b.field));
  const specific = [...explicit.keys()].filter(id => !['food_general','retail'].includes(id));
  const compatible = id => !specific.length || specific.some(sid =>
    SECTOR_BY_ID[sid].group === SECTOR_BY_ID[id].group || id === 'ecommerce');
  // A mention of an industry in a summary is weaker than the actual activity.
  const activity = tokens([b.anon_display_name,b.short_description,b.internal_business_summary].filter(Boolean).join(' '));
  const activityHits = sectorHits(activity);
  const sectors = new Map();
  for (const [id, h] of hitsStruct) sectors.set(id, { weight: 1, source: 'field', kw: h.kw, weak: !h.strong });
  // מהתיאור: רק 2 התחומים הבולטים (תיאור ארוך מזכיר הרבה דברים בדרך אגב)
  const ranked = [...hitsPrimary.entries()].filter(([id, h]) => !sectors.has(id) && (h.strong || h.pos.length > 1) &&
    (compatible(id) || (researched.has(id) && activityHits.has(id))) &&
    (id !== 'restaurant' || !/סמוכה? ל?מסעד|צמודה? ל?מסעד|ליד מסעד|בסמוך למסעד/.test(primaryRaw) || researched.has(id)))
    .sort((a, b) => (Number(researched.has(b[0])) - Number(researched.has(a[0]))) || (b[1].strong - a[1].strong) || (b[1].pos.length - a[1].pos.length));
  for (const [id, h] of ranked.slice(0, sectors.size ? 1 : 2)) sectors.set(id, { weight: 0.9, source: 'description', kw: h.kw });
  if (!sectors.size) {
    for (const [id,h] of sectorHits(st)) if (h.strong && (researched.has(id) || h.pos.length > 1 || activityHits.has(id))) {
      sectors.set(id, { weight: 0.7, source: 'notes', kw: h.kw });
    }
  }
  // Research corroborates a classification. Never infer an activity from
  // a market report alone, even under a verified heading.
  if (sectors.has('retail') && [...sectors.keys()].some(id => id !== 'retail')) sectors.delete('retail');
  for (const id of researched) if (!sectors.has(id)) researched.delete(id);
  if (sectors.has('petcare') && !explicit.has('beauty')) sectors.delete('beauty');
  if (sectors.has('ambulance') && !explicit.has('beauty')) sectors.delete('beauty');
  const allT = pt.concat(st);
  // אונליין: רק כשהמכירה באינטרנט היא העסק עצמו (לא "נוכחות דיגיטלית" של חנות פיזית)
  const ecomHit = SECTOR_BY_ID.ecommerce.kw.find(k => findPhrase(allT, k).length);
  const physical = [...sectors.keys()].some(id => PHYSICAL.has(id));
  const online = !!ecomHit && (!physical || hitsStruct.has('ecommerce')) || findPhrase(allT, 'ללא תלות במיקום').length > 0;
  const hybridOnline = !online && !!ecomHit;
  if (online && !sectors.has('ecommerce')) sectors.set('ecommerce', { weight: 0.9, source: 'description', kw: ecomHit || 'אונליין' });
  const relocatable = !online && (sectors.has('factory') || sectors.has('judaica') || ['ניתן להעביר', 'אפשר להעביר', 'ניתן להעתיק', 'להעתיק את', 'ניתן לניוד'].some(k => findPhrase(allT, k).length));
  const semiMobile = !online && !relocatable && sectors.has('import');
  const {city, reg} = businessLocation(b);
  // שם מזהה (למשל "ריקו", "לחמא", "דרכי המלך") - לזיהוי קונה שכתוב בהערות שהתעניין בעסק הזה
  const nameTokens = [...new Set(tokens(b.internal_name))].filter(w => w.length >= 4 && !GENERIC_NAME_WORDS.has(w) && !CITY_WORDS.has(w) && !/\d/.test(w));
  return {
    id: b.id, raw: b, sectors, online, hybridOnline, relocatable, semiMobile,
    city, researched, region: reg?.region || null,
    price: Number(b.asking_price) > 0 ? Number(b.asking_price) : null,
    revenue: Number(b.annual_revenue) > 0 ? Number(b.annual_revenue) : null,
    profit: Number(b.net_profit) > 0 ? Number(b.net_profit) : (Number(b.operating_profit) > 0 ? Number(b.operating_profit) : null),
    years: Number(b.years_active) > 0 ? Number(b.years_active) : null,
    number: b.business_number || '',
    nameTokens,
    kwSet: new Set(pt.concat(st).filter(w => w.length > 2)),
    label: sectorLabel(sectors, b),
  };
}
function sectorLabel(sectors, b) {
  const f = [b.field, b.category].map(x => (x || '').trim()).filter(Boolean)[0];
  if (f) return f;
  const first = [...sectors.keys()][0];
  return first ? SECTOR_BY_ID[first].label : 'תחום לא צוין';
}

// ---------------------------------------------------------------------------
// פרופיל קונה
export function profileBuyer(l, extraNotes = []) {
  const structRaw = [l.requested_field, l.requested_categories].map(x => (Array.isArray(x) ? x.join(' / ') : String(x || '')).trim()).filter(Boolean).join(' / ');
  const notesRaw = [l.notes, l.intake_customer_wants, l.intake_important_details, l.intake_conversation_summary, l.meeting_summary, ...extraNotes].filter(Boolean).join(' . ');
  const nt = tokens(notesRaw);
  const wanted = new Map();      // sectorId -> {weight, source, kw, quote}
  const background = new Map();  // תחומים שהקונה עוסק/עסק בהם (ניסיון)
  const excluded = new Map();    // "לא מזון", "לא מסעדות"
  const pastRejected = new Map(); // "התעניין בסופרמרקט ב... לא מתאים לו" - הצעה קודמת שנדחתה
  const structT = tokens(structRaw), combined = structT.concat(nt);
  const structHits = sectorHits(structT);
  const normalizedNotes = norm(notesRaw);
  const quotes = new Map();
  let plain, folded;
  const quote = word => {
    if (!quotes.has(word)) {
      if (plain === undefined) {
        plain = notesRaw.replace(/\s+/g, ' ').trim();
        folded = norm(plain);
      }
      const i = folded.indexOf(norm(word));
      const start = Math.max(0,Math.min(i - 35,plain.length - 95));
      quotes.set(word, i < 0 ? '' : (start ? '…' : '') + plain.slice(start,start+95).trim() + (plain.length > start+95 ? '…' : ''));
    }
    return quotes.get(word);
  };
  const bp_structHas = id => structHits.has(id);
  for (const [id, h] of structHits) wanted.set(id, { weight: id === 'retail' && !h.strong ? 0.65 : 1, weak: id === 'retail' && !h.strong, source: 'field', kw: h.kw, quote: structRaw });

  // חלונות: אחרי מילת עניין = מה שהוא רוצה; אחרי "בעל/עוסק/בעבר" = רקע
  const interestPos = [], backgroundPos = [];
  for (const w of INTEREST) for (const p of findPhrase(nt, w)) interestPos.push(p + phraseWords(w).length);
  for (const w of BACKGROUND) for (const p of findPhrase(nt, w)) backgroundPos.push(p + phraseWords(w).length);
  const interestEnds = new Set(interestPos);
  const backgroundEnds = new Set(backgroundPos);
  const lastNear = (ends,pos,span) => {
    for (let i=pos; i>=pos-span; i--) if (ends.has(i)) return i;
    return -1;
  };
  const NEG = new Set(['לא', 'בלי', 'ללא', 'מלבד', 'חוץ', 'למעט', 'פרט']);
  const INTEREST_TOKS = interestTokens;
  const NEG_FILLER = new Set(['תחום', 'התחום', 'עסקי', 'עסק', 'של', 'את', 'מאוד', 'כל', 'גם', 'או', 'אבל']);
  // השלילה חלה על התחום שאחריה באותו משפט, כולל "לא מעוניין ב..." ורשימה עם ו'.
  // היא נעצרת במילה אחרת, כדי ש"לא מזון. מחפש סופר" לא יפסול את הסופר.
  const sectorNegated = (pos) => {
    let i = pos - 1, hops = 0;
    while (i >= 0 && hops < 6) {
      const w = nt[i];
      if (w === 'רק' && i > 0 && NEG.has(nt[i - 1])) return false;
      if (NEG.has(w)) return true;
      if (w.length === 1 || NEG_FILLER.has(w) || INTEREST_TOKS.has(w)) { i--; hops++; continue; }
      if (hops === 0 && String(nt[pos] || '').startsWith('ו')) { i--; hops++; continue; }
      return false;
    }
    return false;
  };
  for (const [id, h] of sectorHits(nt)) {
    for (const pos of h.pos) {
      if (sectorNegated(pos)) { excluded.set(id, { kw: h.kw, quote: quote(nt[pos - 1] + ' ' + nt[pos]) || quote(h.kw), label: SECTOR_BY_ID[id].label }); continue; }
      const tail = nt.slice(pos + 1, pos + 13).join(' ') + ' ';
      if (NEG_AFTER_MENTION.test(tail)) {
        const prev = pastRejected.get(id);
        pastRejected.set(id, { kw: h.kw, quote: quote(nt[pos]) || quote(h.kw), near: ((prev && prev.near) || '') + ' ' + nt.slice(pos + 1, pos + 6).join(' ') });
        if (!bp_structHas(id)) continue;
      }
      const interestEnd = lastNear(interestEnds, pos, 8);
      const inBackground = lastNear(backgroundEnds, pos, 5) >= 0;
      if (interestEnd >= 0 && !(inBackground && lastNear(backgroundEnds, pos, 5) > interestEnd)) {
        if (!wanted.has(id) || wanted.get(id).weight < 0.9) wanted.set(id, { weight: h.strong ? 0.9 : 0.5, weak: !h.strong, source: 'notes', kw: h.kw, quote: quote(h.kw) });
      } else if (inBackground) {
        background.set(id, { kw: h.kw, quote: quote(h.kw) });
      } else if (!interestPos.length && h.strong && !wanted.has(id)) {
        wanted.set(id, { weight: 0.6, source: 'notes', kw: h.kw, quote: quote(h.kw) });
      }
    }
  }
  for (const id of excluded.keys()) wanted.delete(id);
  if ([...wanted.keys()].some(id => id !== 'retail')) wanted.delete('retail');
  // מילה כללית (למשל "חנות" ב"חנות חומרי בניין") לא נחשבת כשיש תחום מפורש
  if ([...wanted.values()].some(w => !w.weak)) for (const [id, w] of [...wanted]) if (w.weak) wanted.delete(id);
  const open = OPEN_FIELD.some(k => findPhrase(combined, k).length > 0);
  const openOffers = ['פתוח להצעות', 'פתוחה להצעות', 'גמיש במחיר', 'גמישה במחיר', 'פתוח במחיר', 'אין תקציב קבוע', 'תלוי בעסקה', 'פתוח למשא ומתן', 'פתוחה למשא ומתן'].some(k => findPhrase(combined, k).length > 0);

  // תקציב: שדה מובנה, הון עצמי, או מהטקסט
  let budget = null;
  if (Number(l.budget) > 0) budget = { lo: Number(l.budget), hi: Number(l.budget), source: 'field' };
  else if (Number(l.equity) > 0) budget = { lo: Number(l.equity), hi: Number(l.equity), source: 'equity' };
  else {
    const bt = budgetFromText(notesRaw);
    if (bt) budget = { lo: bt.lo, hi: bt.hi, source: 'notes', quote: quote(bt.raw.split(/\s/)[0]) };
  }

  // מיקום: אזור מבוקש > "רק ב..." בהערות > עיר מגורים
  const areaRaw = (l.requested_area || '').trim();
  const cityRaw = (l.city || '').trim();
  const areaReg = regionOf(areaRaw);
  const areas = areaRaw.split(/[,;/|]|\s+או\s+|\s+וגם\s+/).map(regionOf).filter(Boolean);
  const nationwide = /כל הארץ|בכל הארץ|ללא הגבלת מיקומ|ללא מגבלת מיקומ/.test(norm(areaRaw + ' ' + notesRaw));
  const cityReg = regionOf(cityRaw);
  let strictArea = /(?:^|\s)(?:רק|בלבד)(?:\s|$)/.test(areaRaw) && areas.length === 1 ? areaReg : null;
  const strictM = normalizedNotes.match(/(?:רק|אך ורק|בלבד)\s+(?:ב|באזור\s+)?([\u05d0-\u05ea]+(?:\s+[\u05d0-\u05ea]+)?)|([\u05d0-\u05ea]+(?:\s+[\u05d0-\u05ea]+)?)\s+בלבד/);
  if (strictM) { const r = regionOf(strictM[1] || strictM[2] || ''); if (r) strictArea = r; }
  const abroad = isAbroad(cityRaw) || (!cityReg && isAbroad(notesRaw.slice(0, 200)));
  const notAreas = [];
  for (const m of normalizedNotes.matchAll(/לא\s+([\u05d0-\u05ea]+(?:\s+[\u05d0-\u05ea]+)?)/g)) {
    const cand = [m[1], m[1].replace(/^ב/, ''), m[1].split(' ')[0], m[1].split(' ')[0].replace(/^ב/, '')];
    for (const c of cand) { const r = regionOf(c); if (r && sameCity(r.city, c)) { notAreas.push(r.city); break; } }
  }


  // Explicit card fields and the latest correspondence override inference from notes.
  const explicitField = String(l.requested_field || '').trim() || (Array.isArray(l.requested_categories) ? l.requested_categories.join(' ') : String(l.requested_categories || '')).trim();
  const fieldIds = new Set(structHits.keys());
  const correspondence = latestCorrespondence(l, extraNotes);
  const noDedicatedSector = !explicitField && correspondenceSaysNoDedicatedSector(correspondence);
  if (noDedicatedSector) {
    for (const id of [...wanted.keys()]) if (wanted.get(id).source === 'notes') wanted.delete(id);
  } else if (explicitField) {
    if (fieldIds.size) {
      for (const [id, w] of [...wanted]) if (w.source === 'notes' && !fieldIds.has(id)) wanted.delete(id);
    } else {
      for (const [id, w] of [...wanted]) if (w.source === 'notes') wanted.delete(id);
    }
  }
  const explicitSectorUnknown = !!explicitField && fieldIds.size === 0;

  let budgetCriterionMissing = false;
  if (!(Number(l.budget) > 0) && !(Number(l.equity) > 0)) {
    const stated = statedBudgetFromCorrespondence(correspondence) || statedBudgetFromCorrespondence([l.financing_capacity, l.notes, l.intake_conversation_summary, l.intake_customer_wants].filter(Boolean).join('\n'));
    if (stated && stated.kind === 'unstated') budget = null;
    else if (stated && stated.kind === 'unverified_floor_rejected') {
      budget = null;
      budgetCriterionMissing = true;
    } else if (stated && stated.kind === 'range') {
      budget = { lo: stated.lo, hi: stated.hi == null ? Number.POSITIVE_INFINITY : stated.hi, source: 'correspondence', kind: stated.kind, floor: false, quote: stated.quote || '' };
    } else if (budget && budget.source === 'notes') {
      budget = { ...budget, inferred: true };
    }
  }
  // Documented verified criteria on the buyer record override inferred notes.
  // verified_budget_max: explicit purchase ceiling. requested_profit: explicit minimum profit.
  // Unverified floor language in notes/correspondence never binds.
  const verifiedBudgetMax = Number(l.verified_budget_max);
  const verifiedExplicit = Number.isFinite(verifiedBudgetMax) && verifiedBudgetMax > 0;
  if (verifiedExplicit) {
    budget = { lo: 0, hi: verifiedBudgetMax, source: 'explicit_verified', kind: 'ceiling', floor: false, quote: '' };
    budgetCriterionMissing = false;
  }

  const female = /(מחפשת|מעונינת|מעוניינת|מתענינת|מתעניינת|התענינה|התעניינה|התקשרה|נמצאת|פנתה|שמי \S+ ואני|היא\s)/.test(normalizedNotes) && !/(מחפש\s|מעונינ\s|מתענינ\s|התקשר\s|הוא\s)/.test(normalizedNotes.slice(0, 120));
  return {
    id: l.id, raw: l, wanted, background, excluded, pastRejected, open, openOffers, budget, female,
    area: areaReg, areas, nationwide, strictArea, cityReg, city: cityRaw, abroad, notAreas,
    notesRaw, structRaw, nt, normalizedNotes, explicitSectorUnknown, noDedicatedSector, correspondence, budgetCriterionMissing, verifiedExplicit,
    kwSet: new Set(combined.filter(w => w.length > 2)),
    hasCode: /\bbsd[\s-]+b(?:us)?[\s-]+\d+/i.test(notesRaw),
    hasInfo: wanted.size > 0 || excluded.size > 0 || open || !!structRaw || !!budget || !!areaReg || nationwide,
    passive: findPhrase(nt, 'פסיבי').length > 0 || findPhrase(nt, 'פסיבית').length > 0,
    noFood: excluded.has('restaurant') || [...excluded.keys()].some(id => SECTOR_BY_ID[id]?.group === 'food'),
  };
}

// ---------------------------------------------------------------------------
const STOP = new Set(tokens('של עם את גם לא כן זה זו אני הוא היא יש אין על אל כל או אם רק כי מה עסק קונה מחפש מחפשת רוצה רוצים מתעניין מתענין מעונין מעוניין ניתן לו לה שלחתי מצגת מידע נשלחה שנה שנים עוד מאוד אחרי לפני כמו בין כיום היום התקשר התקשרה שיחה דיברתי טלפון פעיל פעילה רווחי רווחית עסקים הודעה פניה ישירה מאתר bsd מטרת לקנות תקציר אנונימי מעונינת בתחום תחום חברה חברת'));

// ציון צירוף אחד. מחזיר null כשאין בסיס.
export function scorePair(bp, zp, ctx = {}) {
  const why = [], caveats = [], how = [];
  const bname = firstName(bp.raw.full_name);
  const zname = String(zp.raw.internal_name || zp.raw.anon_display_name || 'העסק').replace(/\s+/g, ' ').trim();
  let sectorPts = 0, sectorWhy = '';

  // --- 0. אזכור ישיר של העסק בהערות הקונה ---
  let mention = null;
  const nt = bp.nt || tokens(bp.notesRaw);
  const normalizedNotes = bp.normalizedNotes ?? norm(bp.notesRaw);
  if (zp.number) {
    const code = norm(zp.number);
    const at = normalizedNotes.indexOf(code);
    if (code && at >= 0 && !/[a-z0-9]/.test(normalizedNotes[at-1] || '') && !/[a-z0-9]/.test(normalizedNotes[at+code.length] || '')) {
      mention = {word: zp.number, pos: nt.indexOf(tokens(code).at(-1))};
    }
  }
  if (!bp.hasInfo && bp.hasCode && !mention) return null;
  if (!mention) for (const w of zp.nameTokens) { const p = findPhrase(nt, w); if (p.length) { mention = { word: w, pos: p[0] }; break; } }
  // אזכור לפי הקשר: "מתעניין בסופרמרקט טוטו לוטו בראשל"צ" = תחום העסק + העיר של העסק באותו משפט
  if (!mention && zp.city) {
    for (const [sid, sh] of zp.sectors) {
      for (const kw of SECTOR_BY_ID[sid].kw) {
        if (WEAK_KW.has(norm(kw))) continue;
        for (const p of findPhrase(nt, kw)) {
          const win = nt.slice(p + 1, p + 6);
          const hit = win.find(w => [w, w.replace(/^ב/, ''), w.replace(/^ה/, '')].some(v => v.length > 1 && sameCity(v, zp.city)))
            || (win.length > 1 && [0, 1, 2, 3].some(i => win[i] && win[i + 1] && sameCity((win[i] + ' ' + win[i + 1]).replace(/^ב/, ''), zp.city)) ? zp.city : null);
          if (hit) { mention = { word: nt[p], pos: p, context: true, sector: SECTOR_BY_ID[sid].label }; break; }
        }
        if (mention) break;
      }
      if (mention) break;
    }
  }
  if (mention) {
    const after = mention.pos >= 0 ? nt.slice(mention.pos, mention.pos + 9).join(' ') : '';
    if (NEG_AFTER_MENTION.test(after.split(' ').slice(1).join(' ') + ' ')) {
      return { rejected: true, reason: (bp.female ? fem : (x => x))(`בהערות של ${bname} כתוב שהוא כבר שמע על "${zname}" ולא התאים לו: «${quoteAround(bp.notesRaw, mention.word)}»`) };
    }
  }

  // --- 1. תחום. מדויק מעל ליגה, ליגה מעל קרבה. שולל תחום = פסול. ---
  let bestSector = null;
  for (const [sid, w] of bp.wanted) {
    if (zp.sectors.has(sid)) {
      // "מזון" על הקטגוריה לא הופך מאפייה או סופר למדויק, אם לעסק יש תחום מזון ספציפי.
      const genericFood = sid === 'food_general' && [...zp.sectors.keys()].some(id => id !== 'food_general' && ['food', 'retail_food'].includes(SECTOR_BY_ID[id].group));
      const kind = genericFood || sid === 'retail' || w.weak ? 'league' : 'same';
      const pts = Math.round((kind === 'same' ? SECTOR_EXACT : SECTOR_LEAGUE) * Math.min(w.weight, zp.sectors.get(sid).weight));
      if (!bestSector || pts > bestSector.pts) bestSector = { pts, sid, zsid: sid, w, kind };
    }
  }
  if (!bestSector && !bp.open && !mention && bp.wanted.size && [...bp.wanted.keys()].every(id => ['food','retail_food'].includes(SECTOR_BY_ID[id].group)) && [...zp.sectors.keys()].every(id => !['food','retail_food'].includes(SECTOR_BY_ID[id].group))) return null;
  if (!bestSector && bp.wanted.has('food_general')) {
    const zsid = [...zp.sectors.keys()].find(id => ['food', 'retail_food'].includes(SECTOR_BY_ID[id].group));
    if (zsid) bestSector = { pts: Math.round(SECTOR_LEAGUE * bp.wanted.get('food_general').weight), sid: 'food_general', zsid, w: bp.wanted.get('food_general'), kind: 'league' };
  }
  if (!bestSector) {
    for (const [sid, w] of bp.wanted) for (const zsid of zp.sectors.keys()) {
      const g1 = SECTOR_BY_ID[sid].group, g2 = SECTOR_BY_ID[zsid].group;
      const medicalTransport = (sid === 'transport' && zsid === 'ambulance') || (sid === 'ambulance' && zsid === 'transport');
      if ((sid === 'beauty' && zsid === 'ambulance') || (sid === 'ambulance' && zsid === 'beauty')) continue;
      const kind = medicalTransport ? 'near' : g1 === g2 ? 'league' : NEAR_GROUPS.some(([a, b]) => (a === g1 && b === g2) || (a === g2 && b === g1)) ? 'near' : null;
      if (!kind) continue;
      const pts = Math.round((kind === 'league' ? SECTOR_LEAGUE : SECTOR_NEAR) * w.weight);
      if (!bestSector || pts > bestSector.pts) bestSector = { pts, sid, zsid, w, kind };
    }
  }
  for (const zsid of zp.sectors.keys()) {
    const zg = SECTOR_BY_ID[zsid].group;
    for (const [eid, ex] of bp.excluded) {
      const killsFamily = eid === 'food_general' && (zg === 'food' || zg === 'retail_food');
      if (eid !== zsid && !killsFamily) continue;
      // "לא מזון, אבל מחפש סופרמרקט" - בקשה מפורשת בהערות גוברת על פסילה משפחתית.
      const named = bp.wanted.get(zsid);
      if (killsFamily && named && named.source === 'notes') continue;
      const label = killsFamily ? 'מזון' : (ex.label || SECTOR_BY_ID[eid].label);
      return { rejected: true, score: 0, reason: `פסול: הקונה שולל תחום ${label}` };
    }
  }
  const srcWord = w => w.source === 'field' ? 'בשדה "תחום מבוקש" בכרטיס שלו' : 'בהערות עליו';
  if (bestSector && bestSector.kind === 'same') {
    sectorPts = bestSector.pts;
    const sl = SECTOR_BY_ID[bestSector.sid].label;
    sectorWhy = `${bname} מחפש ${sl}, ו"${zname}" זה בדיוק עסק כזה.`;
    why.push(`תחום: ${sectorWhy}`);
    if (zp.researched?.has(bestSector.zsid)) why.push('תחום הפעילות מופיע גם בחקר השמור בכרטיס העסק.');
    how.push({ label: 'התאמת תחום', pts: sectorPts, max: SECTOR_EXACT, text: `${srcWord(bestSector.w)} כתוב «${snippet(bestSector.w.quote, 0, 90)}», והעסק מוגדר כ"${zp.label}".` });
  } else if (bestSector) {
    sectorPts = bestSector.pts;
    const g = GROUP_LABEL[SECTOR_BY_ID[bestSector.sid].group];
    const wantLabel = SECTOR_BY_ID[bestSector.sid].label, isLabel = SECTOR_BY_ID[bestSector.zsid].label;
    sectorWhy = bestSector.kind === 'league' ? `${bname} מחפש ${wantLabel}; "${zname}" זה ${isLabel} - לא אותו דבר בדיוק, אבל אותה ליגה (${g}).` : `${bname} מחפש ${wantLabel}; "${zname}" זה ${isLabel} - תחום קרוב, לא אותה ליגה.`;
    why.push(`תחום: ${sectorWhy}`);
    caveats.push(`התחום לא זהה בדיוק למה שביקש (${wantLabel} מול ${isLabel}).`);
    how.push({ label: 'התאמת תחום', pts: sectorPts, max: SECTOR_EXACT, text: `${srcWord(bestSector.w)} כתוב «${snippet(bestSector.w.quote, 0, 90)}». ${bestSector.kind === 'league' ? 'אותה ליגה, מתחת להתאמה מדויקת.' : 'תחום קרוב בלבד, מתחת לליגה.'}` });
  } else if (bp.open || !bp.wanted.size) {
    sectorPts = bp.open ? SECTOR_OPEN : 0;
    if (bp.open) {
      why.push(`תחום: ${bname} כתב שהוא פתוח לתחומים שונים, כך שהתחום לא פוסל.`);
      how.push({ label: 'התאמת תחום', pts: sectorPts, max: SECTOR_EXACT, text: 'הקונה פתוח לכל תחום - ניקוד בינוני, בלי עדיפות של תחום מדויק.' });
    } else {
      how.push({ label: 'התאמת תחום', pts: 0, max: SECTOR_EXACT, text: 'לא כתוב באיזה תחום הקונה מחפש.' });
    }
  } else {
    // הקונה מחפש תחום אחר לגמרי
    return null;
  }
  if (mention) {
    const history = ctx.existing ? 'כבר קיימת התאמה במערכת.' : 'עדיין לא נפתחה התאמה במערכת.';
    const before = mention.pos >= 0 ? nt.slice(Math.max(0, mention.pos - 6), mention.pos).join(' ') : '';
    if (PRESENTED_BEFORE.some(w => before.includes(norm(w)))) caveats.push(`לפי ההערות, כבר סיפרו ל${bname} על העסק הזה - כדאי לבדוק מה הייתה התגובה לפני שמציגים שוב.`);
    sectorPts = Math.max(sectorPts, 30);
    if (mention.context) {
      why.unshift(`בהערות על ${bname} כתוב שהוא מתעניין ב${mention.sector} ב${zp.city}. ייתכן שהכוונה לעסק הזה לפי התחום והעיר: «${quoteAround(bp.notesRaw, mention.word)}». ${history}`);
      how.push({ label: 'אזכור בהערות', pts: 12, max: 12, text: `בהערות מופיעים גם סוג העסק וגם העיר שלו (${zp.city}).` });
    } else {
      why.unshift(`${bname} כבר הזכיר את העסק הזה בעצמו: בהערות כתוב «${quoteAround(bp.notesRaw, mention.word)}». ${history}`);
      how.push({ label: 'אזכור ישיר', pts: 12, max: 12, text: `השם/המספר של העסק ("${mention.word}") מופיע בהערות על הקונה.` });
    }
  }
  const bgSame = [...bp.background.keys()].find(id => zp.sectors.has(id));
  let expPts = 0;
  if (bgSame) { expPts = 5; why.push(`ניסיון: ${bname} כבר עוסק/עסק בתחום הזה (${SECTOR_BY_ID[bgSame].label}) - יתרון בהפעלת העסק.`); how.push({ label: 'ניסיון בתחום', pts: 5, max: 5, text: `בהערות: «${bp.background.get(bgSame).quote}».` }); }

  // --- 2. תקציב. שני בעדיפות. פתוח להצעות או בלי תקציב = לא מענישים. ---
  let budgetPts = 0;
  let budgetFar = false;
  if (bp.openOffers && !bp.budget && zp.price) {
    budgetPts = 8;
    why.push(`כסף: ${bname} פתוח להצעות, בלי להעניש על מחיר.`);
    how.push({ label: 'תקציב מול מחיר', pts: budgetPts, max: 20, text: 'צוין שהוא פתוח להצעות - ניקוד חיובי קטן, בלי קנס.' });
  } else if (bp.budget && zp.price) {
    const hi = bp.budget.hi, lo = bp.budget.lo;
    const budgetTxt = bp.budget.floor ? `מ-${fmtMoney(lo)} ומעלה` : lo !== hi ? `${fmtMoney(lo)}-${fmtMoney(hi)}` : fmtMoney(hi);
    const src = bp.budget.source === 'notes' ? ` (מהערות: «${bp.budget.quote}»)` : bp.budget.source === 'equity' ? ' (הון עצמי)' : '';
    const r = bp.budget.floor ? (zp.price < lo ? 2 : 1) : zp.price / hi;
    if (r <= 1) {
      budgetPts = zp.price < lo * 0.25 ? 12 : 20;
      why.push(`כסף: המחיר המבוקש ${fmtMoney(zp.price)} בתוך התקציב של ${bname} (${budgetTxt}).`);
      if (budgetPts === 12) caveats.push(`העסק קטן בהרבה מהתקציב שלו (${fmtMoney(zp.price)} מול ${budgetTxt}).`);
      how.push({ label: 'תקציב מול מחיר', pts: budgetPts, max: 20, text: `תקציב ${budgetTxt}${src}, מחיר ${fmtMoney(zp.price)}.` });
    } else if (r <= 1.2) {
      budgetPts = 10;
      why.push(`כסף: המחיר ${fmtMoney(zp.price)} מעט מעל התקציב (${budgetTxt}) - עד 20%.`);
      caveats.push(`המחיר גבוה ב-${Math.round((r - 1) * 100)}% מהתקציב שלו.`);
      how.push({ label: 'תקציב מול מחיר', pts: 10, max: 20, text: `תקציב ${budgetTxt}${src}, מחיר ${fmtMoney(zp.price)} - עד 20% מעל.` });
    } else {
      budgetFar = true;
      budgetPts = r <= 2 ? -12 : -18;
      caveats.push(`המחיר ${fmtMoney(zp.price)} רחוק מהתקציב (${budgetTxt}).`);
      how.push({ label: 'תקציב מול מחיר', pts: budgetPts, max: 20, text: `תקציב ${budgetTxt}${src}, מחיר ${fmtMoney(zp.price)} - מעבר ל-20%, הורדנו ניקוד.` });
    }
  } else if (bp.budget && bp.budget.source === 'notes') {
    budgetPts = 0;
    caveats.push('התקציב הוסק מהערות בלבד - לא נספר כתקציב מפורש.');
    how.push({ label: 'תקציב מול מחיר', pts: 0, max: 20, text: 'תקציב מהערות בלבד - 0 נקודות, לבדיקה.' });
  } else {
    budgetPts = 0;
    if (!bp.budget) caveats.push('לא צוין תקציב לקונה - יש לברר.');
    if (!zp.price) caveats.push('לעסק לא רשום מחיר מבוקש.');
    how.push({ label: 'תקציב מול מחיר', pts: budgetPts, max: 20, text: !bp.budget ? 'לא צוין תקציב - לא הורדנו ניקוד.' : 'אין מחיר מבוקש לעסק - לא הורדנו ניקוד.' });
  }

  // --- 3. מיקום (עד 20, או הורדה) ---
  let geoPts = 0;
  const zcity = zp.city || 'לא צוינה עיר';
  const bWantReg = bp.strictArea || bp.areas?.find(a => sameCity(a.city, zp.city)) || bp.areas?.find(a => a.region === zp.region) || bp.area;
  const bHomeReg = bp.cityReg;
  if (bp.notAreas.some(c => sameCity(c, zp.city))) {
    return { rejected: true, reason: `${bname} כתב שלא מתאים לו ${zp.city}.` };
  } else if (bp.nationwide && !bp.strictArea && zp.region !== 'greece') {
    geoPts = 10;
    why.push('מיקום: הקונה מחפש בכל הארץ.');
    how.push({ label: 'מיקום', pts: 10, max: 10, text: 'בקשת הקונה היא לכל הארץ, ללא הגבלת אזור.' });
  } else if (zp.online) {
    geoPts = 8;
    why.push(`מיקום: "${zname}" פועל בעיקר באינטרנט, כך שהמרחק פחות חשוב.`);
    how.push({ label: 'מיקום', pts: 8, max: 10, text: 'עסק אונליין - לא תלוי במיקום של הקונה.' });
  } else if (zp.hybridOnline && false) {
  } else if (!zp.region && !zp.city) {
    caveats.push('לא רשומה עיר לעסק - לא בדקנו מרחק.');
    how.push({ label: 'מיקום', pts: 0, max: 10, text: 'אין עיר לעסק.' });
  } else if (bWantReg || bHomeReg) {
    const ref = bWantReg || bHomeReg;
    const refTxt = bWantReg ? `האזור שהוא מבקש (${REGIONS[ref.region].label})` : `המקום שהוא גר בו (${bp.city})`;
    const refTo = 'ל' + refTxt.slice(1), refFrom = 'מ' + refTxt;
    const cityHit = (bWantReg && sameCity(bWantReg.city, zp.city)) || (!bWantReg && sameCity(bp.city, zp.city));
    if (cityHit) { geoPts = 10; why.push(`מיקום: העסק ב${zcity} - בדיוק ${bWantReg ? 'העיר שהוא מבקש' : 'העיר שהוא גר בה'}.`); }
    else if (zp.region && zp.region === ref.region) { geoPts = 7; why.push(`מיקום: העסק ב${zcity}, באותו אזור כמו ${refTxt}.`); }
    else if (zp.region && regionsNear(zp.region, ref.region)) { geoPts = 3; why.push(`מיקום: ${zcity} באזור סמוך ${refTo}.`); caveats.push(`לא באותו אזור בדיוק (${zcity}, ${REGIONS[zp.region].label}).`); }
    else if (zp.hybridOnline) { geoPts = 0; caveats.push(`העסק ב${zcity}, רחוק ${refFrom}. לעסק יש גם מכירות באינטרנט, אבל החנות עצמה במקום קבוע.`); }
    else if (zp.relocatable) { geoPts = 2; caveats.push(`העסק ב${zcity}, רחוק ${refFrom} - אבל זה מפעל/ייצור, וייתכן שאפשר להעביר אותו.`); }
    else if (zp.semiMobile) { geoPts = 1; caveats.push(`העסק ב${zcity}, רחוק ${refFrom}. בעסק ייבוא/הפצה המיקום פחות קריטי, אבל כדאי לבדוק.`); }
    else if (bp.strictArea) { geoPts = -12; caveats.push(`${bname} כתב שהוא רוצה רק ב${REGIONS[bp.strictArea.region].label}, והעסק ב${zcity}.`); }
    else { geoPts = -4; caveats.push(`העסק ב${zcity} - רחוק ${refFrom}.`); }
    if (!zp.region && !cityHit) caveats.push(`לא זיהינו באיזה אזור נמצאת ${zcity}.`);
    how.push({ label: 'מיקום', pts: geoPts, max: 10, text: `העסק ב${zcity}${zp.region ? ` (${REGIONS[zp.region].label})` : ''}; הקונה: ${bWantReg ? `מבקש ${REGIONS[bWantReg.region].label}` : `גר ב${bp.city}`}.${zp.relocatable ? ' מפעל - ייתכן שאפשר להעביר.' : ''}` });
  } else if (bp.abroad) {
    caveats.push(`${bname} גר כרגע בחו"ל - לבדוק לאן הוא מתכנן לעבור.`);
    how.push({ label: 'מיקום', pts: 0, max: 10, text: 'הקונה בחו"ל.' });
  } else {
    how.push({ label: 'מיקום', pts: 0, max: 10, text: 'אין מיקום לקונה - לא הורדנו ניקוד.' });
  }
  if (zp.relocatable && geoPts >= 6) why.push('מפעל/ייצור: גם אם יידרש, אפשר לשקול העברה.');

  // --- 4. מילים משותפות בתיאורים (עד 10) ---
  const sharedAll = [];
  for (const w of bp.kwSet) if (!STOP.has(w) && zp.kwSet.has(w) && !/^\d+$/.test(w)) sharedAll.push(w);
  // בלי כפילויות כמו "ירושלים"/"בירושלים"
  const shared = sharedAll.filter(w => !(/^[בהולמש]/.test(w) && sharedAll.includes(w.slice(1))));
  const textPts = Math.min(shared.length * 3, 10);
  if (shared.length) how.push({ label: 'מילים משותפות בהערות', pts: textPts, max: 10, text: `מופיעות גם אצל הקונה וגם בתיאור העסק: ${shared.slice(0, 6).map(displayWord).join(', ')}.` });

  // --- 5. העדפות נוספות מהטקסט ---
  let prefPts = 0;
  if (/רוחי|רווחי/.test(normalizedNotes) && zp.profit) { prefPts += 3; why.push(`רווחיות: ${bname} מחפש עסק רווחי, ולעסק רשום רווח של ${fmtMoney(zp.profit)} בשנה.`); }
  if (bp.passive && zp.sectors.has('restaurant')) caveats.push(`${bname} מחפש השקעה פסיבית, ומסעדה בדרך כלל דורשת מעורבות יומיומית.`);
  if (/ותיק|וותיק/.test(normalizedNotes) && zp.years && zp.years >= 7) prefPts += 2;
  if (prefPts) how.push({ label: 'העדפות נוספות', pts: prefPts, max: 5, text: 'רווחיות/ותק שהקונה ביקש מופיעים בנתוני העסק.' });

  const pr = [...bp.pastRejected.keys()].find(id => zp.sectors.has(id));
  if (pr && zp.city && tokens(zp.city).some(w => w.length > 2 && bp.pastRejected.get(pr).near.includes(w))) {
    return { rejected: true, reason: `לפי ההערות, כבר הציעו ל${bname} ${SECTOR_BY_ID[pr].label} ב${zp.city} וזה לא התאים לו: «${bp.pastRejected.get(pr).quote}»` };
  }
  if (pr && !mention) caveats.push(`בעבר הוצע ל${bname} עסק אחר מאותו סוג (${SECTOR_BY_ID[pr].label}) והוא לא התאים לו - כדאי לבדוק למה: «${bp.pastRejected.get(pr).quote}».`);
  if (ctx.distributedAt) caveats.push(`כבר נשלח ל${bname} תקציר אנונימי של העסק הזה (${ctx.distributedAt})${ctx.existing ? '.' : ' - אבל לא נפתחה התאמה.'}`);
  if (!zp.raw.anon_summary && !zp.raw.short_description) caveats.push('לעסק אין עדיין תיאור/תקציר מסודר להצגה.');

  let score = sectorPts + (mention ? 12 : 0) + expPts + budgetPts + geoPts + Math.min(textPts, 6) + prefPts;
  // רק תחום מדויק יכול לעבור 74. תקציב רחוק או תחום חסר נעצרים ב-60.
  const sectorKind = bestSector ? bestSector.kind : (bp.open ? 'open' : 'none');
  let ceiling = sectorKind === 'same' ? 99 : sectorKind === 'league' ? 64 : 59;
  if (!bp.budget || !zp.price || geoPts < 7) ceiling = Math.min(ceiling, 64);
  if (!bp.wanted.size && !bp.open && !mention) ceiling = 60;
  if (budgetFar) ceiling = Math.min(ceiling, 60);
  if (bp.strictArea && !zp.online) {
    const regional = ['צפון','דרום','מרכז','מרכז הארץ','שרון','שפלה','גוש דן','נגב','גליל','יוון'].includes(bp.strictArea.city);
    if (zp.region !== bp.strictArea.region || (!regional && !sameCity(bp.strictArea.city, zp.city))) {
      ceiling = Math.min(ceiling, 60);
      caveats.push(`הקונה הגביל את החיפוש ל${bp.strictArea.city} בלבד. יש לוודא שהמיקום מתאים.`);
    }
  }
  if (zp.region === 'greece' && !zp.online && bp.nationwide && bWantReg?.region !== 'greece') {
    caveats.push('העסק ביוון. חיפוש בכל הארץ אינו מעיד על נכונות לעסקה בחו״ל.');
    ceiling = Math.min(ceiling, 60);
  }
  for (const [key, actual, label] of [['requested_revenue', zp.revenue, 'מחזור'], ['requested_profit', zp.profit, 'רווח']]) {
    const requested = Number(bp.raw[key]);
    if (requested > 0 && (!actual || actual < requested)) {
      caveats.push(actual ? `${label} העסק נמוך מהסכום שהקונה מבקש.` : `אין נתון ${label} לעסק להשוואה לדרישת הקונה.`);
      if (actual && actual < requested * 0.7) ceiling = 60;
    }
  }
  if (score > ceiling && ceiling <= 60) how.push({ label: 'מגבלת התאמה', pts: ceiling - score, max: 99, text: 'הציון מוגבל בגלל פער מהותי בתקציב או בדרישות, או בגלל תחום מבוקש חסר.' });
  score = Math.max(0, Math.min(ceiling, Math.round(score)));
  if (!why.length) return null;
  const tier = score >= 75 ? 'high' : score >= 60 ? 'good' : 'check';
  const summary = buildSummary({ bname, zname, zp, bp, score, mention, sectorKind, geoPts, budgetPts });
  const F = bp.female ? fem : (x => x);
  const outreachBlock = ctx.existing ? 'existing_match' : (ctx.distributed || ctx.distributedAt) ? 'previous_distribution' : mention ? 'prior_mention_review' : sectorKind !== 'same' || (bestSector?.w.weight ?? 0) < 0.9 ? 'sector_review' : !bp.budget || !zp.price || (bp.budget.floor ? zp.price < bp.budget.lo : zp.price > bp.budget.hi) ? 'budget_review' : geoPts < 7 || (!bp.area && !bp.nationwide && !zp.online) ? 'location_review' : score < 65 ? 'score_review' : null;
  const budgetRow = how.find(h => h.label === 'תקציב מול מחיר');
  if (budgetRow && (!bp.budget || bp.budget.source === 'notes')) budgetRow.pts = 0;
  const actualProfit = zp.profit ?? zp.raw?.operating_profit ?? zp.raw?.net_profit ?? null;
  const gated = applySharedGate({
    buyer: bp.raw,
    business: zp.raw,
    existingMatch: !!ctx.existing,
    unmappedMatchOnBusiness: !!ctx.unmappedMatchOnBusiness,
    explicitCriterionMissing: !!bp.budgetCriterionMissing,
    distributed: !!(ctx.distributed || ctx.distributedAt),
    sectorSource: bestSector?.w?.source || '',
    sectorKind,
    explicitSectorUnknown: !!bp.explicitSectorUnknown,
    noDedicatedSector: !!bp.noDedicatedSector,
    budget: bp.budget,
    price: zp.price,
    requestedProfit: bp.raw?.requested_profit,
    actualProfit,
    geoOk: !(geoPts < 7 || (!bp.area && !bp.nationwide && !zp.online)),
    outreachEligible: !outreachBlock,
    outreachBlock,
    budgetPoints: budgetRow ? budgetRow.pts : 0,
  });
  return { score, tier, outreach_eligible: gated.outreach_eligible, outreach_block: gated.outreach_block, review: gated.review, gate_blocks: gated.blocks, why: why.map(F), caveats: caveats.map(F), how: how.map(h => ({ ...h, text: F(h.text) })), summary: F(summary), mentioned: !!mention };
}

// לשון נקבה לקונה (רק מחוץ לציטוטים «...»)
const FEM = { 'מחפש': 'מחפשת', 'הזכיר': 'הזכירה', 'שמע': 'שמעה', 'ביקש': 'ביקשה', 'כתב': 'כתבה', 'פתוח': 'פתוחה', 'עוסק/עסק': 'עוסקת/עסקה', 'שלו': 'שלה', 'לו': 'לה', 'אליו': 'אליה', 'הוא': 'היא', 'שהוא': 'שהיא', 'גר': 'גרה', 'מבקש': 'מבקשת', 'מתכנן': 'מתכננת', 'עליו': 'עליה', 'לך': 'לך' };
export function fem(text) {
  return String(text).split(/(«[^»]*»)/).map(part => part.startsWith('«') ? part
    : part.replace(/(^|[^\u05d0-\u05ea\/])([\u05d0-\u05ea]+(?:\/[\u05d0-\u05ea]+)?)(?=$|[^\u05d0-\u05ea\/])/g, (m, pre, w) => pre + (FEM[w] || w))).join('');
}

function buildSummary({ bname, zname, zp, bp, score, mention, sectorKind, geoPts, budgetPts }) {
  const parts = [];
  if (mention && mention.context) parts.push(`${bname} כתב שהוא מתעניין ב${mention.sector} ב${zp.city} וייתכן שמדובר בעסק "${zname}"`);
  else if (mention) parts.push(`${bname} כבר הזכיר את "${zname}" בעצמו`);
  else if (sectorKind === 'same') parts.push(`"${zname}" באותו תחום ש${bname} מחפש`);
  else if (sectorKind === 'league') parts.push(`"${zname}" באותה ליגה של מה ש${bname} מחפש, לא בדיוק אותו תחום`);
  else parts.push(`"${zname}" (${zp.label}${zp.city ? `, ${zp.city}` : ''}) מתאים חלקית למה ש${bname} מחפש`);
  if (zp.online) parts.push('פועל אונליין כך שהמרחק פחות חשוב');
  else if (bp.nationwide && zp.region !== 'greece') parts.push('בתחום החיפוש הארצי שלו');
  else if (geoPts >= 7) parts.push('קרוב אליו');
  if (budgetPts >= 20) parts.push('ובתוך התקציב');
  else if (budgetPts === 10) parts.push('המחיר מעט מעל התקציב');
  else if (budgetPts === 8 && bp.openOffers) parts.push('והוא פתוח להצעות');
  else if (budgetPts === 8 && !bp.budget) parts.push('בלי תקציב שמצריך קנס');
  const lvl = score >= 75 ? 'התאמה גבוהה' : score >= 60 ? 'התאמה טובה' : 'שווה בדיקה';
  return `${lvl}: ${parts.join(', ')}.`;
}

// ---------------------------------------------------------------------------
// הרצה מלאה
/**
 * @param {{ buyers?: any[], businesses?: any[], matches?: any[], distributions?: any[], notes?: any[] }} data
 * @param {{ minScore?: number }} [opts]
 * @returns {{ engine_version: number, min_score: number, stats: any, suggestions: any[], already_matched: any[], rejected: any[] }}
 */
function duplicateIds(rows, keysOf) {
  const groups = new Map();
  for (const row of rows || []) {
    for (const key of keysOf(row)) {
      const k = String(key || '').trim();
      if (!k) continue;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(String(row.id));
    }
  }
  const siblings = new Map();
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    for (const id of ids) {
      if (!siblings.has(id)) siblings.set(id, new Set());
      for (const other of ids) siblings.get(id).add(other);
    }
  }
  return siblings;
}

function relatedIds(id, siblings) {
  const set = siblings.get(String(id));
  return set ? [...set] : [String(id)];
}

export function buildSuggestions({ buyers = [], businesses = [], matches = [], distributions = [], notes = [], historyIncomplete = false }, opts = {}) {
  const min = opts.minScore ?? MIN_SCORE;
  const notesBy = new Map();
  for (const n of notes) {
    const k = n.table_name + ':' + n.record_id;
    if (!notesBy.has(k)) notesBy.set(k, []);
    notesBy.get(k).push(n.note_text);
  }
  const existing = new Map();
  const unmappedMatchBiz = businessesWithUnmappedMatches(matches);
  let unmappedMatchesCount = 0;
  for (const m of matches) {
    if (m.buyer_id && m.business_id) existing.set(m.buyer_id + '|' + m.business_id, m);
    else if (!m.buyer_id && m.business_id) unmappedMatchesCount++;
  }
  const dist = new Map();
  const unmappedDistBiz = new Set();
  for (const d of distributions) {
    if (d && !d.buyer_id && d.business_id) unmappedDistBiz.add(String(d.business_id));
    if (d && d.buyer_id && d.business_id) {
      const k = d.buyer_id + '|' + d.business_id;
      const at = d.sent_at || d.created_at || '';
      if (!dist.has(k) || (at && at > (dist.get(k) || ''))) dist.set(k, at);
    }
  }
  const buyerSiblings = duplicateIds(buyers, b => [b.client_number, b.phone, b.phone2]);
  const bizSiblings = duplicateIds(businesses, z => [z.business_number, z.id_number]);
  const pairHas = (map, buyerId, businessId) => {
    for (const bId of relatedIds(buyerId, buyerSiblings)) {
      for (const zId of relatedIds(businessId, bizSiblings)) {
        if (map.has(bId + '|' + zId)) return map.get(bId + '|' + zId);
      }
    }
    return undefined;
  };
  const bps = buyers.map(b => profileBuyer(b, notesBy.get('leads:' + b.id) || []));
  const zps = businesses.map(z => profileBusiness(z, notesBy.get('businesses:' + z.id) || []));
  const suggestions = [], alreadyMatched = [], rejected = [], fullMatches = [], needsReview = [], excluded = [];
  let pairs = 0, skippedNoInfo = 0;
  for (const bp of bps) {
    if (!bp.hasInfo && !bp.hasCode) { skippedNoInfo++; continue; }
    for (const zp of zps) {
      pairs++;
      const key = bp.id + '|' + zp.id;
      const d = pairHas(dist, bp.id, zp.id);
      const distributed = d !== undefined || unmappedDistBiz.has(String(zp.id));
      const unmapped = unmappedMatchBiz.has(String(zp.id)) || unmappedDistBiz.has(String(zp.id));
      const r = scorePair(bp, zp, { existing: pairHas(existing, bp.id, zp.id) !== undefined, unmappedMatchOnBusiness: unmapped, distributed, distributedAt: d ? fmtDate(d) : '' });
      if (!r) continue;
      if (r.rejected) {
        const row = { buyer_id: bp.id, business_id: zp.id, reason: r.reason };
        rejected.push(row); excluded.push(row); continue;
      }
      if (historyIncomplete) {
        r.outreach_eligible = false;
        r.review = true;
        r.outreach_block = r.outreach_block || 'history_incomplete';
        r.gate_blocks = [...new Set([...(r.gate_blocks || []), 'history_incomplete'])];
      }
      if (r.score < min) continue;
      const item = { buyer_id: bp.id, business_id: zp.id, ...r, distributed_at: d || null, business_sector: zp.label, online: zp.online, relocatable: zp.relocatable };
      const ex = pairHas(existing, bp.id, zp.id);
      if (ex) alreadyMatched.push({ ...item, existing_match: { id: ex.id, status: ex.status || '', created_at: ex.created_at || null } });
      else suggestions.push(item);
      if (!ex && r.outreach_eligible) fullMatches.push(item);
      else if (!r.outreach_eligible || r.review) needsReview.push(item);
    }
  }
  const byScore = (a, b) => b.score - a.score || (b.mentioned - a.mentioned);
  suggestions.sort(byScore); alreadyMatched.sort(byScore); fullMatches.sort(byScore); needsReview.sort(byScore);
  return {
    engine_version: ENGINE_VERSION,
    min_score: min,
    stats: { buyers: buyers.length, businesses: businesses.length, buyers_without_info: skippedNoInfo, pairs_checked: pairs, new_suggestions: suggestions.length, full_matches: fullMatches.length, needs_review: needsReview.length, excluded: excluded.length, already_matched: alreadyMatched.length, rejected_by_notes: rejected.length, existing_matches: existing.size, unmapped_matches_count: unmappedMatchesCount, history_incomplete: !!historyIncomplete },
    suggestions, full_matches: fullMatches, needs_review: needsReview, excluded, already_matched: alreadyMatched, rejected,
  };
}
function fmtDate(iso) { try { return new Date(iso).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' }); } catch (_e) { return String(iso).slice(0, 10); } }

/**
 * 06.10.2026 (אושר ע"י ברוך): סוכן שאינו אדמין/מנהל רואה בהתאמות AI רק עסקים
 * ששוחררו אליו, לפי אותו מודל הרשאות של שאר המערכת (get_business_access_level):
 *   'full'      - יוצר/מטפל/הרשאה מלאה מפורשת: כמו קודם (בלי טלפון בעלים).
 *   'anonymous' - שדות אנונימיים בלבד (כמו מסך «עסקים אנונימיים»): שם תצוגה אנונימי,
 *                 מספר עסק, תחום, עיר/אזור, מחזור, מחיר מבוקש רק אם «הצג מחיר».
 *                 לעולם לא: שם העסק האמיתי, אתר, כתובת, רווח, טלפון. ורק אם יש
 *                 תקציר אנונימי (בדיוק כמו ה-view businesses_anonymous_card).
 *   'none'/אחר  - העסק לא נכלל בכלל.
 * בעסק אנונימי גם הטקסטים הפנימיים (תיאור מלא/הערות/תקציר פנימי) לא נכנסים למנוע -
 * ההתאמה נעשית לפי התחום והתקציר האנונימי בלבד, כך ששום מילה פנימית לא תופיע בהסבר.
 * @param {any[]} businesses
 * @param {Record<string,string>} levels  business_id -> access level
 */
export function scopeBusinessesForAgent(businesses, levels) {
  const out = [];
  for (const b of businesses || []) {
    const lvl = levels ? levels[b.id] : null;
    if (lvl === 'full') { out.push({ ...b, owner_phone: null }); continue; }
    if (lvl !== 'anonymous') continue;
    if (!String(b.anon_summary || '').trim()) continue;
    const label = String(b.field || b.category || '').trim();
    out.push({
      ...b,
      internal_name: null,
      anon_display_name: String(b.anon_display_name || '').trim() || (label ? `עסק בתחום ${label}` : 'עסק למכירה'),
      website: null, address: null, owner_phone: null, pre_research: null, market_research_brief: null,
      operating_profit: null, net_profit: null,
      short_description: null, notes: null, internal_business_summary: null, sale_reason: null,
      _anon_scope: true,
      asking_price: b.anon_card_show_price ? b.asking_price : null,
    });
  }
  return out;
}

function oneLine(v){ return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
function asText(v){
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join(', ');
  if (typeof v === 'object') return '';
  return oneLine(v);
}
function clipText(v, max){
  const t = oneLine(v);
  if (t.length <= max) return t;
  return t.slice(0, max - 1).trimEnd() + '…';
}
function moneyPhrase(n){
  const x = Number(n);
  if (!x || !Number.isFinite(x)) return '';
  if (x >= 1000000) return (Math.round(x / 100000) / 10).toLocaleString('he-IL') + ' מיליון ₪';
  if (x >= 1000) return Math.round(x / 1000).toLocaleString('he-IL') + ' אלף ₪';
  return Math.round(x).toLocaleString('he-IL') + ' ₪';
}
function newestNote(notes){
  const rows = (notes || []).map(n => ({
    text: oneLine(n && (n.note_text || n.text || (typeof n === 'string' ? n : ''))),
    at: n && n.created_at ? Date.parse(n.created_at) || 0 : 0,
  })).filter(n => n.text);
  rows.sort((a, b) => b.at - a.at);
  return rows[0] || null;
}
function briefFromSources(sources){
  const rows = (sources || []).map(s => ({ label: s.label, text: oneLine(s.text), at: s.at || 0 })).filter(s => s.text);
  const dated = rows.filter(s => s.at).sort((a, b) => b.at - a.at);
  const pick = dated[0] || rows[0];
  if (!pick) return { latest: '', more: '' };
  const latest = clipText(pick.label + ': ' + pick.text, 170);
  const shown = latest.replace(/^[^:]+:\s*/, '');
  const more = pick.text.length > shown.length + 12 ? clipText(pick.text, 420) : '';
  return { latest, more };
}

/**
 * תקציר קצר לכרטיס ההתאמה, בלי לפתוח את הכרטיס.
 * עסק אנונימי: רק תחום, אזור, מחיר אם מותר, ותקציר אנונימי. בלי הערות פנימיות.
 * תקציר שיחה נכלל רק אם הועבר (הקריאה מעבירה אותו למנהל/אדמין בלבד).
 * @param {'buyer'|'business'} kind
 * @param {any} row
 * @param {{ notes?: any[], call?: { gist?: string, at?: string } | null, anon?: boolean }} [extras]
 * @returns {{ looking: string, latest: string, more: string }}
 */
export function buildPartyBrief(kind, row, extras = {}) {
  row = row || {};
  const notes = Array.isArray(extras.notes) ? extras.notes : [];
  const anon = !!(extras.anon || row._anon_scope);
  if (kind === 'buyer') {
    const field = asText(row.requested_field) || asText(row.requested_categories);
    const bits = [field, asText(row.requested_area)].filter(Boolean);
    const budget = moneyPhrase(row.budget);
    const equity = moneyPhrase(row.equity);
    if (budget) bits.push('תקציב ' + budget);
    else if (equity) bits.push('הון עצמי ' + equity);
    const other = [asText(row.involvement_level), asText(row.partnership_willingness)].filter(Boolean);
    if (other.length) bits.push(other.join(', '));
    const note = newestNote(notes);
    const spoken = briefFromSources([
      extras.call && extras.call.gist ? { label: 'שיחה אחרונה', text: extras.call.gist, at: Date.parse(extras.call.at || '') || 0 } : null,
      note ? { label: 'הערה אחרונה', text: note.text, at: note.at } : null,
      { label: 'סיכום פגישה', text: row.meeting_summary, at: 0 },
      { label: 'שיחת היכרות', text: row.intake_conversation_summary || row.intake_customer_wants, at: 0 },
    ].filter(Boolean));
    return { looking: bits.length ? clipText('מחפש: ' + bits.join(' · '), 180) : '', latest: spoken.latest, more: spoken.more };
  }
  const field = asText(row.field) || asText(row.category);
  const place = asText(row.city) || asText(row.region);
  const price = (!anon || row.anon_card_show_price) ? moneyPhrase(row.asking_price) : '';
  const bits = [field, place, price ? 'מחיר ' + price : ''].filter(Boolean);
  const looking = bits.length ? clipText((anon ? 'העסק: ' : 'למכירה: ') + bits.join(' · '), 180) : '';
  if (anon) {
    const summary = asText(row.anon_summary);
    const spoken = briefFromSources(summary ? [{ label: 'תקציר', text: summary, at: 0 }] : []);
    return { looking, latest: spoken.latest, more: spoken.more };
  }
  const note = newestNote(notes);
  const spoken = briefFromSources([
    note ? { label: 'הערה אחרונה', text: note.text, at: note.at } : null,
    { label: 'תיאור', text: row.short_description, at: 0 },
    { label: 'סיבת מכירה', text: row.sale_reason, at: 0 },
  ].filter(Boolean));
  return { looking, latest: spoken.latest, more: spoken.more };
}

// מוסיף לכל הצעה פרטי תצוגה (שם, מספר, עיר, קישורים) - משותף לפונקציה ולבדיקות.
// פרטי קשר (טלפון/מייל/טלפון בעל העסק) רק כש-fullAccess (מנהל/אדמין).
/**
 * @param {any[]} list
 * @param {{ buyers: any[], businesses: any[], fullAccess: boolean, notes?: any[], callsByBuyer?: Map<string, { gist: string, at: string }> }} ctx
 * @returns {any[]}
 */
export function originFields(row) {
  if (row?._anon_scope || row?._anonymous) return { _anonymous: true };
  return {
    referred_by_agent_name: row?.referred_by_agent_name || '',
    origin_entered_by_name: row?.origin_entered_by_name || '',
    original_source: row?.original_source || row?.source || ''
  };
}

export function decorateForClient(list, { buyers, businesses, fullAccess, notes = [], callsByBuyer = null }) {
  const buyerById = new Map(buyers.map(b => [b.id, b]));
  const bizById = new Map(businesses.map(b => [b.id, b]));
  const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
  const clean = v => String(v || '').replace(/\s+/g, ' ').trim();
  const grouped = new Map(), buyerBriefs = new Map(), businessBriefs = new Map();
  for (const n of notes || []) if (n) {
    const key = n.table_name + ':' + n.record_id;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(n);
  }
  const notesFor = (table,id) => grouped.get(table + ':' + id) || [];
  return list.map(s => {
    const b = buyerById.get(s.buyer_id) || {};
    const z = bizById.get(s.business_id) || {};
    const buyerName = clean(b.full_name) || '—';
    const bizName = clean(z.internal_name || z.anon_display_name) || '—';
    const call = fullAccess && callsByBuyer ? callsByBuyer.get(b.id) || null : null;
    if (!buyerBriefs.has(b.id)) buyerBriefs.set(b.id, buildPartyBrief('buyer', b, { notes: notesFor('leads', b.id), call }));
    if (!businessBriefs.has(z.id)) businessBriefs.set(z.id, buildPartyBrief('business', z, { notes: z._anon_scope ? [] : notesFor('businesses', z.id), anon: !!z._anon_scope }));
    return {
      ...s,
      level: s.tier,                                   // high | good | check
      tier: s.score > 60 ? 'blue' : 'yellow',          // תאימות לדף הישן (צבע)
      buyer: buyerName, business: bizName,             // תאימות לדף הישן
      reason: s.summary,                               // תאימות לדף הישן
      financing: false,
      buyer_brief: buyerBriefs.get(b.id),
      business_brief: businessBriefs.get(z.id),
      buyer_info: {
        ...originFields(b),
        id: b.id, name: buyerName, client_number: b.client_number || '', city: clean(b.city),
        agreement_status: b.agreement_status || '', status: b.status || '',
        phone: fullAccess ? (b.phone || '') : '', phone2: fullAccess ? (b.phone2 || '') : '', email: fullAccess ? (b.email || '') : '',
      },
      business_info: {
        ...originFields(z),
        id: z.id, name: bizName, number: z.business_number || '', city: clean(z.city), sector: s.business_sector,
        asking_price: num(z.asking_price), annual_revenue: num(z.annual_revenue), net_profit: num(z.net_profit),
        website: z.website || '', owner_phone: fullAccess ? (z.owner_phone || '') : '',
      },
    };
  });
}

export { REGIONS, ABROAD, GENERIC_NAME_WORDS };
