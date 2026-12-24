/* Catalog codes stay stable when the interface language changes. */
(function (root) {
  "use strict";
  const dictionary = Object.fromEntries(
    `homes|דירות מגורים|Residential|Κατοικίες
subtype|תת סוג|Subtype|Υποκατηγορία
renewal|התחדשות עירונית|Urban renewal|Αστική ανάπλαση
other|אחר|Other|Άλλο
flat|דירה|Apartment|Διαμέρισμα
garden|דירת גן|Garden apartment|Με κήπο
penthouse|פנטהאוז|Penthouse|Ρετιρέ
duplex|דופלקס|Duplex|Μεζονέτα
villa|בית פרטי|House|Μονοκατοικία
cottage|דו משפחתי|Semi detached|Διπλοκατοικία
building|בניין מגורים|Residential building|Πολυκατοικία
plot|מגרש לבנייה|Building lot|Οικόπεδο
farm|קרקע חקלאית|Farmland|Αγροτεμάχιο
reserve|קרקע להשקעה|Land investment|Επενδυτική γη
tradeLot|קרקע למסחר ותעשייה|Commercial land|Εμπορική γη
evacuation|פינוי בינוי|Redevelopment|Ανάπλαση
strengthen|חיזוק ועיבוי|Reinforcement|Ενίσχυση
rebuild|הריסה ובנייה מחדש|Reconstruction|Ανοικοδόμηση
hall|אולם|Hall|Αίθουσα
shop|חנות|Shop|Κατάστημα
offices|בניין משרדים|Office building|Κτίριο γραφείων
mall|מרכז מסחרי|Shopping centre|Εμπορικό κέντρο
clinic|קליניקה|Clinic|Ιατρείο
hotel|מלון ואירוח|Hospitality|Φιλοξενία
restaurant|מסעדה ובית קפה|Food service|Εστίαση
showroom|אולם תצוגה|Showroom|Εκθεσιακός χώρος
warehouse|מחסן|Warehouse|Αποθήκη
logistics|מרכז לוגיסטי|Logistics|Εφοδιαστική
factory|מפעל|Factory|Εργοστάσιο
workshop|בית מלאכה|Workshop|Εργαστήριο
parking|חניה|Parking|Στάθμευση
mixed|שימושים מעורבים|Mixed use|Μικτή χρήση
detailType|פירוט הסוג|Type details|Περιγραφή
unknown|טרם נבדק|Unchecked|Άγνωστο
na|לא חל|Not applicable|Δεν ισχύει
planStage|מצב התב״ע הנבדקת|Plan stage|Στάδιο σχεδίου
noPlan|ללא תב״ע בתוקף|No effective plan|Χωρίς ενεργό σχέδιο
prepare|בהכנה|In preparation|Προετοιμασία
submitted|הוגשה|Submitted|Υποβλήθηκε
deposit|בהפקדה|Deposited|Κατάθεση
objections|דיון בהתנגדויות|Objections|Ενστάσεις
approved|אושרה וטרם נכנסה לתוקף|Approved, not effective|Έγκριση πριν την ισχύ
effective|תב״ע בתוקף|In force|Σε ισχύ
rejected|נדחתה|Rejected|Απόρριψη
planRef|מספר התוכנית|Plan ID|Αριθμός σχεδίου
planBase|תוכנית תקפה נוספת|Other active plan|Άλλο ενεργό σχέδιο
permitStage|מצב ההיתר|Permit stage|Άδεια
prePermit|טרם הוגשה בקשה|Before filing|Πριν την αίτηση
info|תיק מידע|Information file|Φάκελος
applied|בקשה להיתר בבדיקה|Under review|Έλεγχος
conditions|אישור בתנאים|Conditional|Υπό όρους
design|בקרת תכן|Design review|Έλεγχος μελέτης
fees|חשבון אגרות|Fees stage|Τέλη
issued|היתר הונפק|Permit issued|Εκδόθηκε
expired|היתר פג תוקף|Expired|Έληξε
permitRef|מספר בקשה או היתר|Application or permit|Αριθμός άδειας
buildStage|מצב הבנייה|Construction|Κατασκευή
vacant|קרקע פנויה|Vacant|Αδόμητο
existing|מבנה קיים|Existing|Υφιστάμενο
demolition|בהריסה|Demolition|Κατεδάφιση
buildingNow|בבנייה|Under construction|Υπό κατασκευή
complete|בנייה הסתיימה|Completed|Ολοκληρώθηκε
occupancy|מצב אכלוס|Occupancy|Κατοίκηση
unoccupied|טרם אוכלס|Unoccupied|Κενό
occupied|מאוכלס|Occupied|Κατοικείται
formStage|אישור אכלוס|Occupancy approval|Άδεια κατοίκησης
awaiting|ממתין לאישור אכלוס|Awaiting approval|Σε αναμονή
form4|טופס 4|Form 4|Έντυπο 4
authorised|אישור אכלוס ניתן|Occupancy approved|Εγκρίθηκε
finished|תעודת גמר|Completion certificate|Πιστοποιητικό ολοκλήρωσης
deal|מבנה העסקה|Deal structure|Συναλλαγή
full|רכישה מלאה|Full purchase|Πλήρης αγορά
part|רכישה חלקית|Partial purchase|Μερική αγορά
partner|שותפות|Partnership|Συνεργασία
combo|קומבינציה|Combination|Αντιπαροχή
lease|שכירות|Rental|Μίσθωση
longLease|חכירה|Leasehold|Μακροχρόνια μίσθωση
option|אופציה|Option|Προαίρεση
rights|רכישת זכויות|Rights purchase|Αγορά δικαιωμάτων
shares|רכישת מניות|Share purchase|Αγορά μετοχών
swap|החלפה|Swap|Ανταλλαγή
study|בדיקה בלבד|Research only|Μόνο έρευνα
terms|מה מבקש המוכר ותנאי העסקה|Seller requirements|Όροι πωλητή
owner|בעל הנכס|Owner|Ιδιοκτήτης
ownerName|שמות הבעלים|Owners|Ιδιοκτήτες
ownerPhone|טלפון הבעלים|Owner phone|Τηλέφωνο ιδιοκτήτη
ownerEmail|דוא״ל הבעלים|Owner email|Email ιδιοκτήτη
unidentified|פרטי הבעלים טרם התקבלו|Owner details pending|Εκκρεμή στοιχεία
origin|מקור ההפניה|Referral source|Πηγή
agentId|מתווך מפנה|Referring broker|Μεσίτης
friend|חבר או מכר|Friend|Γνωστός
client|לקוח|Client|Πελάτης
developer|יזם|Developer|Εργολάβος
web|פרסום באינטרנט|Online listing|Αγγελία
internal|מחקר פנימי|Internal research|Εσωτερική έρευνα
referrer|שם המפנה או הפרסום|Contact or listing|Συστήνων
refPhone|טלפון המפנה|Referral phone|Τηλέφωνο
refDate|תאריך הפניה|Referral date|Ημερομηνία
agency|משרד תיווך|Brokerage|Γραφείο
licence|מספר רישיון|Licence|Άδεια μεσίτη
buyerKind|סוג רוכש|Buyer type|Τύπος αγοραστή
private|פרטי|Individual|Ιδιώτης
company|חברה|Company|Εταιρεία
contact|איש קשר|Contact|Επαφή
address|כתובת מגורים או משרד|Home or office address|Διεύθυνση
areas|אזורים וערים מבוקשים בפסיקים|Target areas, comma separated|Περιοχές με κόμμα
zone|אזור|Region|Περιοχή
street|רחוב|Street|Οδός
house|מספר בית|House number|Αριθμός
neighborhood|שכונה|Neighbourhood|Γειτονιά
usage|ייעוד קרקע|Land designation|Χρήση γης
capacity|זכויות בנייה ומגבלות|Building rights and constraints|Δικαιώματα δόμησης
size|שטח במ״ר|Area m²|Εμβαδόν τ.μ.
rooms|חדרים|Rooms|Δωμάτια
minSize|שטח מזערי במ״ר|Minimum area m²|Ελάχιστο εμβαδόν
minRooms|מינימום חדרים|Minimum rooms|Ελάχιστα δωμάτια
minBudget|תקציב מזערי|Minimum budget|Ελάχιστο ποσό
wanted|דרישות והעדפות|Requirements|Απαιτήσεις
activity|שיחות והתכתבויות|Communication|Επικοινωνία
event|פעולה|Activity|Ενέργεια
call|שיחת טלפון|Call|Τηλεφώνημα
meeting|פגישה|Meeting|Συνάντηση
mail|דוא״ל|Email|Email
wa|וואטסאפ|WhatsApp|WhatsApp
delivery|תיעוד שליחת נכס|Log property sent|Καταγραφή αποστολής
channel|ערוץ השליחה|Channel|Κανάλι
direction|כיוון|Direction|Κατεύθυνση
incoming|נכנסת|Incoming|Εισερχόμενη
outgoing|יוצאת|Outgoing|Εξερχόμενη
sent|נשלח לפי התיעוד|Recorded as sent|Καταγεγραμμένη αποστολή
unsent|אין תיעוד שליחה|No recorded send|Χωρίς αποστολή
research|בדיקה אוטומטית|Automatic research|Αυτόματη έρευνα
referral|היסטוריית הפניות|Referral history|Ιστορικό παραπομπών`
      .split("\n")
      .map((s) => {
        const [k, ...v] = s.split("|");
        return [k, v];
      }),
  );
  const sub = {
    homeType: "flat garden penthouse duplex villa cottage building",
    land: "plot farm reserve tradeLot",
    renewal: "evacuation strengthen rebuild",
    retail:
      "hall shop office offices mall showroom clinic hotel restaurant warehouse",
    industrial: "factory workshop warehouse logistics",
    other: "mixed parking",
  };
  const groups = {
    type: Object.keys(sub),
    planStage:
      "unknown noPlan prepare submitted deposit objections approved effective rejected na",
    permitStage:
      "unknown prePermit info applied conditions design fees issued rejected expired na",
    buildStage: "unknown vacant existing demolition buildingNow complete na",
    occupancy: "unknown unoccupied occupied na",
    formStage: "unknown awaiting form4 authorised finished na",
    deal: "full part partner combo lease longLease option rights shares swap other study",
    origin: "owner agent friend client developer web internal other",
    buyerKind: "private company",
    event: "call mail wa meeting delivery",
    channel: "mail wa other",
    direction: "incoming outgoing",
  };
  for (const k in groups)
    if (typeof groups[k] === "string") groups[k] = groups[k].split(" ");
  const subs = (k) => (sub[k] ? [...sub[k].split(" "), "other"] : []);
  const stages = [
    "planStage",
    "permitStage",
    "buildStage",
    "occupancy",
    "formStage",
  ];
  const norm = (x) =>
    String(x ?? "")
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\u0300-\u036f\u0591-\u05c7"'׳״]/g, "")
      .replace(/[^\p{L}\d]+/gu, " ")
      .trim();
  const split = (s) =>
    String(s || "")
      .split(/[,;\n|]/)
      .map(norm)
      .filter(Boolean);
  function match(a, b) {
    const areas = split(b.areas ?? b.city),
      locations = [a.city, a.neighborhood, a.zone].map(norm);
    const price = Number(a.deal === "lease" ? a.rent : a.price);
    return (
      a.offered === true &&
      a.market === b.market &&
      a.currency === b.currency &&
      a.type === b.type &&
      (!b.subtype || b.subtype === a.subtype) &&
      (!b.deal || b.deal === a.deal) &&
      !["other", "study"].includes(a.deal) &&
      price > 0 &&
      price <= Number(b.budget) &&
      price >= Number(b.minBudget || 0) &&
      (!areas.length || areas.some((x) => locations.includes(x))) &&
      (!b.minSize || +a.size >= +b.minSize) &&
      (!b.minRooms || +a.rooms >= +b.minRooms) &&
      stages.every((k) => !b[k] || a[k] === b[k])
    );
  }
  const aliases = {
    homeType: "דירות דירת דירה מגורים בתים",
    retail: "מסחרי מסחר מסחריים",
    land: "קרקעות קרקע מגרשים",
    industrial: "תעשיה תעשייה",
    office: "משרדים",
    offices: "מבנה משרדים",
    hall: "אולמות",
    shop: "חנויות",
    strengthen: "תמא 38",
    agent: "תיווך מתווך מתווכים",
    investor: "רוכש רוכשים קונה קונים משקיע",
    planStage: "תבע",
    permitStage: "היתר",
    form4: "טופס ארבע",
    partner: "שותף",
    delivery: "נשלח",
    asset: "נכס נכסים",
    full: "קנייה מלאה",
  };
  const phone = (s) => s.replace(/\D/g, "").replace(/^9720?/, "0");
  function index(r, label, extra = []) {
    const vals = [];
    function walk(v, k) {
      if (!v || ["photo", "secondPhoto", "investorId", "agentId"].includes(k))
        return;
      if (typeof v === "object") {
        for (const [key, val] of Object.entries(v)) walk(val, key);
        return;
      }
      vals.push(label(k), aliases[k], v);
      if (aliases[v]) vals.push(aliases[v]);
      if (dictionary[v]) vals.push(...dictionary[v]);
      if (
        typeof v === "string" &&
        ["type", "market", "grade", "metric", "origin"].includes(k)
      )
        vals.push(label(v));
      if (/phone/i.test(k)) vals.push(phone(v), phone(v).replace(/^0/, "972"));
    }
    walk([r.title, r.kind, r.payload, ...extra], "");
    return norm(vals.join(" "));
  }
  function query(input) {
    let q =
      " " +
      norm(String(input).replace(/(?:\+?972|0\d)[\d\s().\-]{5,}\d/g, phone)) +
      " ";
    const rules = [];
    const take = (re, f) => {
      q = q.replace(re, () => {
        rules.push(f);
        return " ";
      });
    };
    take(
      / (?:ללא|בלי|אין) תבע(?: בתוקף)?(?= )/g,
      (p) => p.planStage === "noPlan" && !p.planBase,
    );
    take(/ (?:לפני|טרם) (?:אישור )?תבע(?= )/g, (p) =>
      ["noPlan", "prepare", "submitted", "deposit", "objections"].includes(
        p.planStage,
      ),
    );
    take(
      / (?:עם |אחרי )תבע(?: מאושרת| בתוקף)?(?= )| תבע (?:מאושרת|בתוקף)(?= )/g,
      (p) => p.planStage === "effective" || !!p.planBase?.trim(),
    );
    take(/ (?:בלי|ללא|לפני|טרם) (?:קבלת )?היתר(?: בניה| בנייה)?(?= )/g, (p) =>
      ["prePermit", "info", "applied", "conditions", "design", "fees"].includes(
        p.permitStage,
      ),
    );
    take(
      / (?:עם|אחרי) היתר(?: בניה| בנייה)?(?= )/g,
      (p) => p.permitStage === "issued",
    );
    take(
      / (?:ללא|בלי|לפני) טופס (?:4|ארבע)(?= )/g,
      (p) => p.formStage === "awaiting",
    );
    take(/ (?:עם )?טופס (?:4|ארבע)(?= )/g, (p) => p.formStage === "form4");
    for (const [k, re] of Object.entries({
      homeType: / ה?(?:דירות|דירת|דירה)(?: ה?מגורים)?(?= )/g,
      land: / ה?(?:קרקע|קרקעות)(?= )/g,
      retail: / ה?נכס(?:ים)? ה?מסחרי(?:ים)?(?= )/g,
      renewal: / (?:פרויקט(?:י)? )?התחדשות עירונית(?= )/g,
    }))
      take(re, (p) => p.type === k);
    const words = q
      .split(/ +/)
      .filter(
        (w) =>
          w &&
          !/^(?:תמצא|חפש|הצג|תראה|לי|את|כל|באזור|באיזור|בעיר|ביישוב|של|עם|במחיר)$/.test(
            w,
          ),
      );
    return (r, s) =>
      (!rules.length ||
        (r.kind === "asset" && rules.every((f) => f(r.payload)))) &&
      words.every(
        (w) =>
          s.includes(w) ||
          (w.length > 3 && /^[בהול]/.test(w) && s.includes(w.slice(1))),
      );
  }
  const api = { dictionary, groups, stages, subs, match, norm, index, query };
  if (typeof module !== "undefined") module.exports = api;
  else root.EstateCatalog = api;
})(globalThis);

