/* BSD Real Estate | Connect360. Data access is enforced in Postgres. */
(async function () {
  "use strict";
  const root = document.getElementById("estate"),
    sb = window.supabaseClient,
    C = window.EstateCore,
    D = window.EstateCatalog,
    R = window.EstateResearch;
  let profile,
    role,
    records = [],
    lang = "he",
    segment = "home",
    focus = "",
    dirty = false,
    busy = false,
    noticeTimer,
    locked = false;
  const $ = (id) => document.getElementById(id),
    esc = (x) =>
      String(x ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
  const t = (he, en, el) => (lang === "el" ? el : lang === "en" ? en : he);
  const icons = {
    home: "layout-dashboard",
    asset: "building-2",
    homes: "building-2",
    investor: "users",
    agent: "handshake",
    match: "target",
    task: "list-checks",
    check: "scan-search",
    report: "file-chart-column",
    zero: "calculator",
    evidence: "shield-check",
    gallery: "image",
    plan: "layers",
    finance: "chart-no-axes-combined",
    loan: "landmark",
    compare: "calculator",
    deals: "sparkles",
    world: "globe",
    access: "settings",
  };
  function labels() {
    return {
      metric: t("סוג נתון", "Field type", "Τύπος στοιχείου"),
      general: t("כללי", "General", "Γενικό"),
      mainArea: t(
        "תוספת עיקרית במ״ר",
        "Main area added (m²)",
        "Κύριοι χώροι (τ.μ.)",
      ),
      serviceArea: t(
        "תוספת שירות במ״ר",
        "Service area added (m²)",
        "Βοηθητικοί χώροι (τ.μ.)",
      ),
      home: t("לוח בקרה", "Dashboard", "Πίνακας"),
      asset: t("נכסים", "Properties", "Ακίνητα"),
      investor: t("משקיעים ורוכשים", "Investors & buyers", "Επενδυτές"),
      agent: t("מתווכים", "Brokers", "Μεσίτες"),
      match: t("התאמות", "Matches", "Αντιστοιχίσεις"),
      task: t("מרכז מעקב", "Follow up", "Εργασίες"),
      check: t("בדיקת נכס", "Property search", "Έλεγχος ακινήτου"),
      gallery: t(
        "שרטוטים והדמיות",
        "Drawings and renderings",
        "Σχέδια και εικόνες",
      ),
      report: t("דוח נכס", "Property report", "Έκθεση ακινήτου"),
      zero: t("דוח אפס", "Feasibility report", "Έκθεση σκοπιμότητας"),
      evidence: t("מקורות ובקרה", "Sources & review", "Πηγές και έλεγχος"),
      plan: t(
        "תב״ע וזכויות בנייה",
        "Planning & rights",
        "Δόμηση και δικαιώματα",
      ),
      finance: t("כדאיות השקעה", "Investment calculator", "Απόδοση επένδυσης"),
      loan: t("מימון", "Financing", "Χρηματοδότηση"),
      compare: t("השוואת השקעות", "Compare investments", "Σύγκριση επενδύσεων"),
      deals: t("הזדמנויות", "Opportunities", "Ευκαιρίες"),
      world: t("נדל״ן בחו״ל", "International", "Εξωτερικό"),
      access: t("משתמשים והרשאות", "Users and permissions", "Χρήστες και δικαιώματα"),
      business: t(
        "חזרה לקונקט 360",
        "Back to businesses",
        "Πίσω στις επιχειρήσεις",
      ),
      scenario: t("תרחיש", "Scenario", "Σενάριο"),
      verified: t("מאומת", "Verified", "Επαληθευμένο"),
      calculated: t("מחושב", "Calculated", "Υπολογισμός"),
      estimate: t("הערכה", "Estimate", "Εκτίμηση"),
      pending: t("דורש אימות", "Needs review", "Προς έλεγχο"),
      missing: t("מידע חסר", "Missing data", "Ελλιπή στοιχεία"),
      IL: t("ישראל", "Israel", "Ισραήλ"),
      GR: t("יוון", "Greece", "Ελλάδα"),
      CY: t("קפריסין", "Cyprus", "Κύπρος"),
      homeType: t("מגורים", "Residential", "Κατοικία"),
      office: t("משרד", "Office", "Γραφείο"),
      retail: t("מסחרי", "Commercial", "Εμπορικό"),
      land: t("קרקע", "Land", "Γη"),
      industrial: t("תעשייה", "Industrial", "Βιομηχανικό"),
      admin: t("מנהל", "Administrator", "Διαχειριστής"),
      edit: t("עריכה", "Editor", "Επεξεργασία"),
      read: t("צפייה", "Viewer", "Προβολή"),
      none: t("ללא גישה", "No access", "Χωρίς πρόσβαση"),
      title: t("שם", "Name", "Όνομα"),
      price: t("מחיר רכישה", "Purchase price", "Τιμή αγοράς"),
      rent: t("שכירות חודשית", "Monthly rent", "Μηνιαίο ενοίκιο"),
      expenses: t("הוצאות חודשיות", "Monthly expenses", "Μηνιαία έξοδα"),
      costs: t("עלויות רכישה נוספות", "Acquisition costs", "Έξοδα αγοράς"),
      empty: t(
        "חודשי ריקנות בשנה",
        "Vacant months per year",
        "Κενοί μήνες ανά έτος",
      ),
      rate: t(
        "ריבית שנתית נומינלית באחוזים",
        "Annual nominal rate (%)",
        "Ετήσιο ονομαστικό επιτόκιο (%)",
      ),
      years: t("תקופה בשנים שלמות", "Term in full years", "Διάρκεια σε έτη"),
      gross: t("תשואה ברוטו", "Gross yield", "Μικτή απόδοση"),
      net: t("תשואה תפעולית", "Operating yield", "Λειτουργική απόδοση"),
      payment: t("החזר חודשי", "Monthly payment", "Μηνιαία δόση"),
      equity: t("הון עצמי", "Equity", "Ίδια κεφάλαια"),
      annual: t(
        "הכנסה תפעולית שנתית",
        "Annual operating income",
        "Ετήσιο λειτουργικό εισόδημα",
      ),
      interest: t("ריבית לכל התקופה", "Total interest", "Σύνολο τόκων"),
      cashflow: t(
        "תזרים חודשי ממוצע לפני מס",
        "Average monthly cash flow before tax",
        "Μέση μηνιαία ροή προ φόρων",
      ),
      add: t("הוספה", "Add", "Προσθήκη"),
      save: t("שמירה", "Save", "Αποθήκευση"),
      cancel: t("ביטול", "Cancel", "Ακύρωση"),
      back: t("חזרה", "Back", "Πίσω"),
      city: t("עיר", "City", "Πόλη"),
      type: t("סוג נכס", "Property type", "Τύπος ακινήτου"),
      market: t("מדינה", "Country", "Χώρα"),
      currency: t("מטבע", "Currency", "Νόμισμα"),
      source: t("מקור וסעיף", "Source and section", "Πηγή και ενότητα"),
      asof: t("תאריך המקור", "Source date", "Ημερομηνία πηγής"),
      notes: t("הערות", "Notes", "Σημειώσεις"),
      date: t("תאריך יעד", "Due date", "Προθεσμία"),
      phone: t("טלפון", "Phone", "Τηλέφωνο"),
      budget: t("תקציב מרבי", "Maximum budget", "Μέγιστος προϋπολογισμός"),
      block: t("גוש", "Block", "Τομέας"),
      buildingFile: t("תיק בניין","Building file","Φάκελος κτιρίου"),
      lot: t("מגרש","Lot","Οικόπεδο"),
      parcel: t("חלקה", "Parcel", "Τεμάχιο"),
      value: t("ממצא או ערך", "Finding or value", "Εύρημα ή τιμή"),
      url: t("קישור למסמך", "Document link", "Σύνδεσμος εγγράφου"),
      grade: t("סיווג", "Classification", "Κατάταξη"),
      checked: t(
        "בדקתי את הנתון מול המקור",
        "I checked the source",
        "Έλεγξα την πηγή",
      ),
      done: t("הושלם", "Completed", "Ολοκληρώθηκε"),
      offered: t(
        "זמין להצעה ולהתאמות",
        "Available for matching",
        "Διαθέσιμο για αντιστοίχιση",
      ),
      email: t("דוא״ל", "Email", "Email"),
      asset_id: t("נכס משויך", "Property", "Ακίνητο"),
      open: t("פתיחה", "Open", "Άνοιγμα"),
      draft: t("טיוטה לבדיקה", "Review draft", "Προσχέδιο"),
      all: t("הכול", "All", "Όλα"),
      photo: t("תמונת נכס", "Property image", "Φωτογραφία"),
      credit: t(
        "מקור התמונה ותיאור",
        "Image credit and caption",
        "Πηγή και λεζάντα",
      ),
      amount: t("סכום הלוואה", "Loan amount", "Ποσό δανείου"),
      scenarioTitle: t("שם התרחיש", "Scenario name", "Όνομα σεναρίου"),
    };
  }
  const technicalLabels = {
    siteArea: ["שטח המגרש", "Lot area", "Εμβαδόν οικοπέδου"],
    registeredArea: [
      "שטח חלקה רשום",
      "Registered parcel",
      "Καταχωρισμένη έκταση",
    ],
    buildableArea: [
      "שטח נטו לאחר הפקעות",
      "Net after expropriation",
      "Καθαρή γη",
    ],
    currentMain: [
      "שטח עיקרי קיים",
      "Existing primary area",
      "Υφιστάμενο κύριο",
    ],
    currentService: ["שטח שירות קיים", "Existing service area", "Βοηθητικό"],
    basement: ["מתוך התוספת במרתף", "Of which basement", "Υπόγειο"],
    currentUnits: ["יחידות קיימות", "Existing units", "Υπάρχουσες μονάδες"],
    extraUnits: ["תוספת יחידות מבוקשת", "Proposed units", "Πρόσθετες μονάδες"],
    floors: ["חלוקה לפי קומות", "Floor schedule", "Ανά όροφο"],
    comparable: ["עסקת השוואה סגורה","Closed comparable sale","Συγκρίσιμη πώληση"],
    perUnit: [
      "שטח דירה לפי מספר וקומה",
      "Apartment area per unit and floor",
      "Ανά διαμέρισμα",
    ],
    balcony: ["מרפסות", "Balconies", "Μπαλκόνια"],
    safeRoom: ["ממ״דים", "Safe rooms", "Ασφαλή δωμάτια"],
    parkingCount: ["חניות והצמדות", "Parking and attachments", "Στάθμευση"],
    storage: ["מחסנים", "Storage", "Αποθήκες"],
    landTerms: [
      "תכסית, קווי בניין, צפיפות וגובה",
      "Coverage, setbacks, density and height",
      "Κάλυψη και ύψος",
    ],
    restriction: [
      "זיקות, הפקעות ומגבלות",
      "Easements and restrictions",
      "Περιορισμοί",
    ],
    allowedArea: [
      "זכויות לפי תוכנית תקפה",
      "Rights under effective plan",
      "Δικαιώματα",
    ],
    unitBreakdown: [
      "יחידה מסחרית, קומה ושימוש מותר",
      "Commercial unit, floor and use",
      "Επαγγελματική μονάδα",
    ],
    grossArea: ["שטח ברוטו", "Gross area", "Μικτό εμβαδόν"],
    netArea: ["שטח נטו", "Net area", "Καθαρό εμβαδόν"],
    rentable: ["שטח להשכרה", "Leasable area", "Ενοικιάσιμο"],
    sharedArea: ["שטחים משותפים", "Common areas", "Κοινόχρηστα"],
    frontage: [
      "חזית, גובה ונגישות",
      "Frontage, height, accessibility",
      "Πρόσοψη και πρόσβαση",
    ],
    oldFiling: ["השוואת גרסאות", "Filing comparison", "Σύγκριση εκδόσεων"],
    scope: [
      "קומה, מספר יחידה ובסיס מדידה",
      "Floor, unit and measurement basis",
      "Όροφος και μονάδα",
    ],
  };
  const numericMetrics = [
    "siteArea",
    "registeredArea",
    "buildableArea",
    "currentMain",
    "currentService",
    "basement",
    "currentUnits",
    "extraUnits",
    "grossArea",
    "netArea",
    "rentable",
    "sharedArea",
    "mainArea",
    "serviceArea",
  ];
  function requiredSurvey(p) {
    const common = ["registeredArea", "siteArea", "allowedArea"];
    if (p.type === "land")
      return [...common, "buildableArea", "landTerms", "restriction"];
    if (["industrial", "retail", "office"].includes(p.type))
      return [
        ...common,
        "unitBreakdown",
        "grossArea",
        "netArea",
        "rentable",
        "sharedArea",
        "storage",
        "parkingCount",
        "frontage",
      ];
    if (["renewal", "homeType"].includes(p.type))
      return [
        ...common,
        "currentUnits",
        "currentMain",
        "currentService",
        "perUnit",
        "floors",
        "balcony",
        "safeRoom",
        "parkingCount",
        "storage",
        ...(p.type === "renewal"
          ? ["extraUnits", "mainArea", "serviceArea"]
          : []),
      ];
    return [...common, "netArea", "grossArea", "restriction"];
  }
  function surveyCard(p, ev, lookup, id, ref = codeOf(find(id))) {
    const all = (k) => ev.filter((x) => x.payload.metric === k);
    const one = (k) => (all(k).length === 1 ? all(k)[0].payload : null);
    const val = (k) => {
      const x = one(k);
      if (
        !x ||
        !["verified", "pending"].includes(C.grade(x)) ||
        !/^\d{1,9}(?:\.\d{1,2})?$/.test(x.value.trim())
      )
        return null;
      return Math.round(Number(x.value) * 100);
    };
    const fmt = (x) =>
      x === null
        ? "…"
        : "<bdi>" +
          (x / 100).toLocaleString("en-US", { maximumFractionDigits: 2 }) +
          "</bdi>";
    const plus = (...xs) =>
      xs.some((x) => x === null) ? null : xs.reduce((a, b) => a + b, 0);
    const missed = requiredSurvey(p).filter(
      (k) => !all(k).some((x) => C.grade(x.payload) !== "missing"),
    );
    const requested = [
      "currentMain",
      "currentService",
      "mainArea",
      "serviceArea",
    ];
    const has = requested.some((k) => one(k));
    let body = "";
    const counts = ["currentUnits", "extraUnits"].map(val);
    if (
      counts.every((x) => x !== null) &&
      (!one("currentUnits").url ||
        one("currentUnits").url !== one("extraUnits").url ||
        one("currentUnits").asof !== one("extraUnits").asof)
    )
      counts[1] = null;
    const cad = lookup?.cad;
    if (cad?.area)
      body += row(
        tag("pending") +
          esc(L("registeredArea")) +
          " · " +
          esc(cad.area) +
          " m² · " +
          esc(dt(cad.updated)),
      );
    if (counts.some((x) => x !== null)) {
      body += row(
        tag(counts.every((x) => x !== null) ? "calculated" : "pending") +
          L("currentUnits") +
          " " +
          fmt(counts[0]) +
          " · " +
          L("extraUnits") +
          " " +
          fmt(counts[1]) +
          " · " +
          t("אם יבוצע", "If built", "Μετά") +
          " " +
          fmt(plus(...counts)),
      );
    }
    if (has) {
      const [m, s, a, b] = requested.map(val);
      const compatible = (ks) => {
        const rec = ks.map(one);
        return (
          rec.every(
            (x) =>
              x?.asof && x.url && ["verified", "pending"].includes(C.grade(x)),
          ) && new Set(rec.map((x) => x.asof + "|" + x.url)).size === 1
        );
      };
      const tableRow = (label, x, y, total) =>
        "<tr><th>" +
        label +
        "</th><td>" +
        fmt(x) +
        "</td><td>" +
        fmt(y) +
        "</td><td>" +
        fmt(total) +
        "</td></tr>";
      const main = compatible(["currentMain", "mainArea"]) ? plus(m, a) : null;
      const service = compatible(["currentService", "serviceArea"])
        ? plus(s, b)
        : null;
      body +=
        '<table class="survey-table"><thead><tr><th>m²</th><th>' +
        t("קיים", "Current", "Τωρινό") +
        "</th><th>" +
        t("תוספת מבוקשת", "Requested", "Αίτηση") +
        "</th><th>" +
        t("אם יבוצע", "If built", "Σύνολο") +
        "</th></tr></thead><tbody>" +
        tableRow(t("עיקרי", "Primary", "Κύριο"), m, a, main) +
        tableRow(t("שירות", "Service", "Βοηθητικό"), s, b, service) +
        tableRow(
          t("סה״כ", "Total", "Σύνολο"),
          compatible(requested.slice(0, 2)) ? plus(m, s) : null,
          compatible(requested.slice(2)) ? plus(a, b) : null,
          compatible(requested) ? plus(main, service) : null,
        ) +
        "</tbody></table>" +
        small(
          t(
            "הסיכומים מחושבים מאותו מסמך ותאריך בלבד. שטחי שירות כלולים בסכום. אין להסיק ממנו שטח של דירה או יתרת זכויות.",
            "Totals require one document and date. Service areas are included. Unit sizes require separate evidence.",
            "Σύνολα μόνο από κοινή πηγή και ημερομηνία.",
          ),
        );
    }
    const items = ev.filter(
      (x) =>
        Object.hasOwn(technicalLabels, x.payload.metric) ||
        ["mainArea", "serviceArea"].includes(x.payload.metric),
    );
    body +=
      '<div class="survey-data">' +
      items
        .map((x) => {
          const v = x.payload;
          return (
            '<div class="survey-item ' +
            (["mainArea", "serviceArea"].includes(v.metric)
              ? "survey-repeated"
              : "") +
            '">' +
            row(factStatus(x) + "<strong>" + esc(x.title) + "</strong>") +
            esc([v.scope, v.value, v.notes].filter(Boolean).join(" · ")) +
            small(ext(v.url, v.source || "") + " " + esc(dt(v.asof))) +
            "</div>"
          );
        })
        .join("") +
      "</div>";
    if (missed.length)
      body += small(L("missing") + " · " + missed.map(L).join(" · "));
    if (items.some((x) => C.grade(x.payload) !== "verified"))
      body =
        note(
          t(
            "חלק מהנתונים ממתינים לאימות. גם סיכומים המבוססים עליהם הם טיוטה.",
            "Pending data and dependent totals are provisional.",
            "Εκκρεμεί επιβεβαίωση στοιχείων.",
          ),
        ) + body;
    return (
      '<section class="card stack survey">' +
      head(
        join([
          t("שטחים וחלוקת הנכס", "Areas and layout", "Εμβαδά και κατανομή"),
          ref,
        ]),
        id ? add("evidence", id) : "",
      ) +
      body +
      "</section>"
    );
  }
  async function directory(history = []) {
    const old = [
      ...new Set(
        history
          .map((x) => x.payload?.agentId)
          .filter((x) =>
            /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x),
          ),
      ),
    ];
    const request = sb
      .from("brokers")
      .select(
        "id,reference_code,full_name,first_name,last_name,phone,office_name,broker_scope,status,is_archived",
      );
    const { data, error } = await (
      old.length
        ? request.or(
            "broker_scope.in.(estate,both),id.in.(" + old.join(",") + ")",
          )
        : request.in("broker_scope", ["estate", "both"])
    ).order("full_name");
    if (error) {
      toast(
        t(
          "לא ניתן לטעון את רשימת המתווכים",
          "Broker directory unavailable",
          "Μη διαθέσιμος κατάλογος",
        ),
      );
      return [];
    }
    return data.map((x) => ({
      kind: "agent",
      reference_code: x.reference_code,
      id: x.id,
      title:
        x.full_name || [x.first_name, x.last_name].filter(Boolean).join(" "),
      payload: {
        phone: x.phone,
        agency: x.office_name,
        available:
          x.status === "פעיל" &&
          !x.is_archived &&
          ["estate", "both"].includes(x.broker_scope),
      },
    }));
  }
  async function brokerTrace(id) {
    const box = $("estate-trace");
    if (!box) return;
    const { data, error } = await sb
      .from("broker_property_log")
      .select(
        "broker_id,event_date,event,channel,material,brokers(full_name,reference_code)",
      )
      .eq("asset_id", id)
      .order("event_date", { ascending: false })
      .order("recorded_at", { ascending: false });
    if (!box.isConnected) return;
    if (error) {
      box.innerHTML = small(L("missing"));
      return;
    }
    const names = {
      assigned: "טיפול",
      transferred: "העברה",
      document: "חומר שנשלח",
      returned: "הוחזר",
      closed: "הסתיים",
    };
    if (data?.length)
      box.innerHTML = card(
        head(L("agent")) +
          data
            .map((x) =>
              row(
                btn(
                  "broker",
                  esc(
                    join([
                      x.brokers?.reference_code,
                      x.brokers?.full_name || L("agent"),
                    ]),
                  ),
                  "btn",
                  x.broker_id,
                ) +
                  esc(
                    join([
                      dt(x.event_date),
                      names[x.event],
                      x.channel,
                      x.material,
                    ]),
                  ),
              ),
            )
            .join(""),
      );
  }

  let visuals = [];
  const visualKinds = () => ({
    floor: t("תוכניות קומה", "Floor plans", "Κατόψεις"),
    site: t("תשריטים ומגרש", "Site plans", "Τοπογραφικά"),
    section: t("חתכים", "Sections", "Τομές"),
    front: t("חזיתות", "Elevations", "Όψεις"),
    illustration: t("סכמות", "Diagrams", "Διαγράμματα"),
    render: t("הדמיות", "Renderings", "Απεικονίσεις"),
    satellite: t("תצלומי אוויר", "Aerial views", "Αεροφωτογραφίες"),
    photo: L("photo"),
    other: L("other"),
  });
  const visualStates = () => ({
    published: t("תוכנית לפרסום", "Published for review", "Δημοσίευση"),
    proposal: t("הצעה", "Proposal", "Πρόταση"),
    plan: t("מסמך תכנון", "Planning document", "Σχέδιο"),
    render: t("הדמיה", "Rendering", "Απεικόνιση"),
    photo: t("תצלום", "Photo", "Φωτογραφία"),
    other: L("other"),
  });
  const visualsFor = (id) => visuals.filter((x) => x.asset_id === id);
  const visualFields =
    "id,asset_id,title,source,issued,url,sheet,status,category,seq";
  async function readVisuals() {
    const out = [];
    for (let n = 0; ; n += 300) {
      const data = check(
        await sb
          .from("estate_visuals")
          .select(visualFields)
          .order("seq")
          .order("id")
          .range(n, n + 299),
      );
      out.push(...data);
      if (data.length < 300) break;
    }
    return out;
  }
  function gallery(id, p, mode, ids) {
    const print = mode === "print",
      mini = mode === "mini",
      types = visualKinds(),
      states = visualStates();
    const all = visualsFor(id).filter((x) => !ids || ids.includes(x.id));
    if (print && !all.length) return "";
    const items = all.slice();
    if (!print && !mini) {
      if (p.photo)
        items.push({
          id: "main",
          title: L("photo"),
          category: "photo",
          source: p.credit,
          local: p.photo,
        });
      if (p.secondPhoto)
        items.push({
          id: "second",
          title: t("תמונה נוספת", "Additional image", "Εικόνα"),
          category: "photo",
          source: p.secondCredit,
          local: p.secondPhoto,
        });
    }
    const click = mini
      ? btn("gallery", L("all") + " · " + all.length, "btn", id)
      : !print && edit()
        ? btn("addVisual", ic("plus") + L("add"), "btn", id)
        : "";
    const modeBar =
      !mini && !print
        ? row(
            '<select id="artFilter" aria-label="' +
              L("gallery") +
              '">' +
              options(
                [...new Set(items.map((x) => x.category))],
                "",
                L("all"),
                (x) => types[x],
              ) +
              "</select>",
          )
        : "";
    const noteText = small(
      t(
        "מדידה מחייבת כיול לפי מידה ידועה באותו שרטוט. יש לבדוק תאריך ומעמד במקור. שרטוט אינו אישור להיתר.",
        "Calibrate using a known dimension on this view. Check the dated original for approval.",
        "Ελέγξτε το πρωτότυπο έγγραφο. Η προεπισκόπηση δεν αποτελεί άδεια.",
      ),
    );
    const tile = (x) =>
      '<figure data-category="' +
      esc(x.category) +
      '" class="artItem"><div class="artImage" role="button" tabindex="0" data-art="' +
      esc(x.id) +
      '" aria-label="' +
      esc(x.title) +
      '">' +
      (x.local ? photo({ photo: x.local, credit: x.title }) : ic("image")) +
      "</div><figcaption><b>" +
      esc(x.title) +
      "</b>" +
      small(esc(join([states[x.status], x.sheet, dt(x.issued)]))) +
      small(ext(x.url, x.source || "")) +
      (!print && window.EstateTools.measurable(x)
        ? '<button class="btn measureLink" data-measure="' +
          esc(x.id) +
          '">' +
          t("מדידה ושטחים", "Measure drawing", "Μέτρηση") +
          "</button>"
        : "") +
      "</figcaption></figure>";
    const block = (arr) =>
      '<div class="artGrid">' + arr.map(tile).join("") + "</div>";
    if (print) {
      let out = "";
      for (let i = 0; i < items.length; i += 4)
        out +=
          '<section class="artPage">' +
          head(
            join([L("gallery"), codeOf(find(id))]) +
              " · " +
              (1 + i / 4) +
              " / " +
              Math.ceil(items.length / 4),
          ) +
          noteText +
          block(items.slice(i, i + 4)) +
          "</section>";
      return out;
    }
    return (
      '<section class="card stack gallery">' +
      head(ic("image") + " " + L("gallery"), click) +
      modeBar +
      noteText +
      (items.length
        ? block(mini ? items.slice(0, 4) : items)
        : small(L("missing"))) +
      "</section>"
    );
  }
  function loadGallery(id, host=root) {
    const nodes = [...host.querySelectorAll("[data-art]")];
    if (!nodes.length) return;
    const filter = host.querySelector("#artFilter");
    if (filter)
      filter.onchange = () =>
        nodes.forEach(
          (n) =>
            (n.parentElement.hidden =
              !!filter.value &&
              filter.value !== n.parentElement.dataset.category),
        );
    const print = host.querySelector("[data-act=print]");
    const itemFor = n => {
      const visual=visualsFor(id).find(x=>x.id===n.dataset.art);
      const p=find(id)?.payload||{},img=n.querySelector("img");
      const isMain=n.dataset.art==="main";
      const type=visual?visualKinds()[visual.category]:L("photo");
      return {img,v:visual,title:n.getAttribute("aria-label"),source:visual?visual.source:(isMain?p.credit:p.secondCredit),
      info:visual?join([type,visualStates()[visual.status],visual.sheet,dt(visual.issued)]):type};
    };
    const paper=(!print&&window.EstatePrint)?window.EstatePrint.bind({root,sb,t,lang,nodes,filter,itemFor,code:codeOf(find(id)),toast}):null;
    if (print) print.disabled = true;
    let fail = false;
    for (const n of nodes) {
      n.onkeydown = (e) => {
        if (["Enter", " "].includes(e.key)) {
          e.preventDefault();
          n.click();
        }
      };
      const v = visualsFor(id).find((x) => x.id === n.dataset.art);
      const measure = n.parentElement.querySelector("[data-measure]");
      const startMeasure = () => {
        const img = n.querySelector("img");
        if (!img?.naturalWidth || !v || locked)
          return toast(
            t("יש להמתין לטעינת השרטוט", "Wait for the image", "Αναμονή"),
          );
        window.EstateTools.measure({
          root,
          sb,
          t,
          esc,
          img,
          v,
          editable: edit(),
          onPrint:paper ? mark=>paper.open([n],mark) : null,
          lang,
          code: codeOf(find(id)),
        });
      };
      if (measure) measure.onclick = startMeasure;
      const tourButton=()=>{
        const button=document.createElement('button');
        button.type="button";button.dataset.tour=v.id;button.className="btn";
        button.textContent=t("תלת ממד וסיור","3D tour","Περιήγηση 3D");
        button.onclick=()=>{
          const img=n.querySelector("img");
          if (!img?.naturalWidth||locked) return toast(t("המתינו לטעינת השרטוט","Wait for the drawing","Αναμονή"));
          window.EstateFiles.start({root,sb,t,img,v});
        };
        return button;
      };
      if(measure && v?.category==="floor")measure.after(tourButton());
      n.onclick = () => {
        const img = n.querySelector("img");
        if (!img) return;
        const box = document.createElement("dialog");
        box.className = "artZoom";
        box.innerHTML =
          '<div class="er spread"><b>' +
          esc(n.getAttribute("aria-label")) +
          '</b><button type="button" class="btn">' +
          t("הגדלה", "Zoom", "Μεγέθυνση") +
          '</button><button type="button" class="btn">× ' +
          t("סגירה", "Close", "Κλείσιμο") +
          '</button></div><div class="artScroll"></div>';
        root.append(box);
        box.querySelector(".artScroll").append(img.cloneNode(true));
        const [zoom, close] = box.querySelectorAll("button");
        if(paper)close.before(paper.button([n]));
        if (measure) {
          const control = measure.cloneNode(true);
          control.onclick = () => {
            box.close();
            startMeasure();
          };
          close.before(control);
          if(v?.category==="floor")close.before(tourButton());
        }
        window.EstateTouch.viewer(box,zoom,t);
        close.onclick = () => box.close();
        box.onclose = () => box.remove();
        box.showModal();
      };
    }
    const pending = nodes.filter((n) => !n.querySelector("img"));
    async function load() {
      while (pending.length && !locked) {
        const n = pending.shift();
        if (!n.isConnected) return;
        try {
          const d = check(
            await sb
              .from("estate_visuals")
              .select("image")
              .eq("asset_id", id)
              .eq("id", n.dataset.art)
              .single(),
          );
          if (!n.isConnected || locked) return;
          n.innerHTML = photo({
            photo: d.image,
            credit: n.getAttribute("aria-label"),
          });
          await n.querySelector("img").decode();
        } catch {
          fail = true;
          n.textContent = t(
            "התמונה לא נטענה. פתחו את המקור.",
            "Image unavailable. Open source.",
            "Ανοίξτε την πηγή.",
          );
        }
      }
    }
    Promise.all([load(), load(), load()]).then(() => {
      if (print && print.isConnected) {
        print.disabled = false;
        if (fail)
          toast(
            t(
              "חלק מהשרטוטים לא נטענו",
              "Some drawings did not load",
              "Ορισμένες εικόνες λείπουν",
            ),
          );
      }
    });
  }
  function addVisual(a) {
    const kinds = visualKinds(),
      states = visualStates();
    const sel = (k, d, label) =>
      "<label>" +
      label +
      '<select required name="' +
      k +
      '">' +
      options(Object.keys(d), "", "…", (x) => d[x]) +
      "</select></label>";
    frame(
      L("gallery"),
      '<form class="card stack" id="artForm">' +
        head(esc(named(a))) +
        field("title", "", "text", true) +
        cols(
          sel("category", kinds, L("type")) +
            sel(
              "status",
              states,
              t("מעמד המסמך", "Document status", "Κατάσταση"),
            ) +
            field(
              "sheet",
              "",
              "text",
              false,
              t("עמוד או גיליון", "Sheet", "Φύλλο"),
            ) +
            field("issued", "", "date", false, L("asof")),
        ) +
        field("source", "", "text", true) +
        field("url", "", "url") +
        '<input type="file" name="file" required accept="image/jpeg,image/png,image/webp">' +
        small(
          t(
            "יש לצרף תמונה המותרת לשימוש ללא פרטים אישיים. ניתן לקשר למסמך המקורי.",
            "Use an authorized image without personal data. Link the original document.",
            "Χρήση εικόνας χωρίς προσωπικά στοιχεία.",
          ),
        ) +
        submit() +
        "</form>",
    );
    $("artForm").onsubmit = (e) => {
      e.preventDefault();
      const x = Object.fromEntries(new FormData(e.target));
      operate(async () => {
        const image = await uploadImage(x.file, true);
        delete x.file;
        check(
          await sb
            .from("estate_visuals")
            .insert({
              ...x,
              asset_id: a.id,
              image,
              issued: x.issued || null,
              url: x.url || null,
            })
            .select("id")
            .single(),
        );
        dirty = false;
        await readAll();
        go("gallery", a.id, true);
      });
    };
  }

  const labelCache = new Map();
  const L = (k) => {
      if (!labelCache.has(lang)) labelCache.set(lang, labels());
      const dict = labelCache.get(lang);
      return Object.hasOwn(technicalLabels, k)
        ? t(...technicalLabels[k])
        : Object.hasOwn(D.dictionary, k)
          ? t(...D.dictionary[k])
          : Object.hasOwn(dict, k)
            ? dict[k]
            : k;
    },
    ic = (k) =>
      '<svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><use href="assets/estate-icons.svg#' +
      (icons[k] || k) +
      '"></use></svg>';
  const btn = (key, html, cl = "btn", id = "") =>
    '<button type="button" class="' +
    cl +
    '" data-act="' +
    key +
    '" data-id="' +
    esc(id) +
    '">' +
    html +
    "</button>";
  const tag = (g) => '<span class="tag ' + g + '">' + L(g) + "</span>",
    small = (s) => "<small>" + s + "</small>",
    card = (h) => '<section class="card stack">' + h + "</section>",
    row = (h) => '<div class="er">' + h + "</div>",
    cols = (h) => '<div class="cols">' + h + "</div>",
    head = (a, b = "") =>
      '<div class="er spread"><h2>' + a + "</h2>" + b + "</div>",
    note = (s) => '<div class="note">' + s + "</div>";
  const ext = (url, text) => {
    try {
      if (new URL(url).protocol === "https:")
        return (
          '<a class="inline" rel="noopener noreferrer" target="_blank" href="' +
          esc(url) +
          '">' +
          esc(text+" "+window.MatrixProvenance.linkLabel(url)) +
          ic("arrow-up-left") +
          "</a>"
        );
    } catch {}
    return esc(text);
  };
  const rows = (k) => records.filter((r) => r.kind === k),
    find = (id) => records.find((r) => r.id === id),
    facts = (id) => rows("evidence").filter((r) => r.asset_id === id);
  const admin = () => role === "admin",
    edit = () => admin() || role === "edit",
    dt = (s) =>
      s ? String(s).slice(0, 10).split("-").reverse().join(".") : "";
  const cash = (x, c) =>
    "<bdi>" +
    Number(x).toLocaleString(
      lang === "he" ? "he-IL" : lang === "el" ? "el-GR" : "en-US",
      {
        style: "currency",
        currency: ["ILS", "EUR", "USD", "GBP"].includes(c) ? c : "ILS",
        maximumFractionDigits: 2,
      },
    ) +
    "</bdi>";
  const photo = (p) =>
    /^data:image\/(jpeg|webp|png|avif);base64,[a-z0-9+/=]+$/i.test(
      p?.photo || "",
    )
      ? '<img class="pic photo" src="' +
        p.photo +
        '" alt="' +
        esc(p.credit || L("photo")) +
        '">'
      : "";
  function imageCredit(s = "") {
    const i = s.indexOf("https://");
    return i < 0
      ? esc(s)
      : ext(
          s.slice(i),
          s.slice(0, i).trim().replace(/·$/, "").trim() || L("source"),
        );
  }
  const none = () =>
    small(
      t("אין עדיין רשומות להצגה", "No records yet", "Δεν υπάρχουν εγγραφές"),
    );
  const savingError = () =>
    t(
      "הפעולה לא הושלמה. בדקו את החיבור, ההרשאה והאם הרשומה השתנתה.",
      "Action failed. Check connection, access or concurrent edits.",
      "Ελέγξτε τη σύνδεση, τα δικαιώματα ή άλλες αλλαγές.",
    );
  function toast(s) {
    clearTimeout(noticeTimer);
    $("notify")?.remove();
    const n = document.createElement("div");
    n.id = "notify";
    n.className = "notice";
    n.setAttribute("role", "status");
    n.textContent = s;
    root.appendChild(n);
    noticeTimer = setTimeout(() => n.remove(), 5800);
  }
  function check(r) {
    if (r.error) throw Error(r.error.code || "request");
    return r.data;
  }
  async function readAll() {
    const level = check(await sb.rpc("estate_access"));
    if (!["admin", "edit", "read"].includes(level)) {
      deny();
      throw Error("access");
    }
    const out = [];
    for (let n = 0; ; n += 200) {
      let batch = check(
        await sb
          .from("estate_records")
          .select("*")
          .eq("archived", false)
          .order("created_at", { ascending: false })
          .order("id")
          .range(n, n + 199),
      );
      out.push(...batch);
      if (batch.length < 200) break;
    }
    out.push(...(await directory(out)));
    await window.EstateAuthorities?.enrich(sb,out);
    const sheets = await readVisuals();
    if (!locked) {
      textCache = new WeakMap();
      visuals = sheets;
      records = window.EstateNation?.restore(out)||out;
      role = level;
    }
  }
  function deny() {
    locked = true;
    visuals = [];
    records = [];
    role = null;
    root.className = "";
    root.innerHTML =
      '<div class="center">' +
      note(
        t(
          "נדרשת הרשאה לחטיבת הנדל״ן",
          "Real estate access required",
          "Απαιτείται πρόσβαση",
        ),
      ) +
      '<a href="app.html">' +
      L("business") +
      "</a></div>";
  }
  async function save(kind, title, payload, asset_id, id) {
    if (!edit() || !title.trim()) throw Error("not allowed");
    const old = id && find(id);
    const q = old
      ? sb
          .from("estate_records")
          .update({ title, payload })
          .eq("id", old.id)
          .eq("rev", old.rev)
      : sb
          .from("estate_records")
          .insert({ kind, title, payload, asset_id: asset_id || null });
    const saved = check(await q.select().single());
    records = [saved, ...records.filter((r) => r.id !== saved.id)];
    dirty = kind!=="asset" && !!root.querySelector(".rn-form[data-dirty=yes]");
    return saved;
  }
  const menuKeys = () =>
    Object.keys(icons).filter((k) => !["access","zero"].includes(k) || admin());
  function frame(title, content) {
    if (locked) return;
    root.className = "";
    root.dir = lang === "he" ? "rtl" : "ltr";
    root.lang = lang;
    document.title = "MATRIX | " + title;
    // Keep every existing feature available, but make daily work prominent.
    const visibleMenu = menuKeys();
    const navButton = k => btn(k, ic(k) + L(k), k === segment ? "active" : "");
    const navGroup = (label, keys) => {
      const allowed = keys.filter(k => visibleMenu.includes(k));
      return allowed.length ? '<details class="matrix-nav-group"'+(allowed.includes(segment)?" open":"")+'><summary>'+esc(label)+'</summary>'+allowed.map(navButton).join("")+'</details>' : "";
    };
    const nav = ["home","asset","homes","task",...(visibleMenu.includes("zero")?["zero"]:[])].map(navButton).join("") +
      navGroup(t("בדיקות ודוחות","Research and reports","Έλεγχοι και εκθέσεις"), ["check","report","evidence","gallery","plan"]) +
      navGroup(t("ניהול פעילות","Workspace","Διαχείριση"), ["investor","agent","match"]) +
      navGroup(t("השקעות","Investments","Επενδύσεις"), ["finance","loan","compare","deals","world"]) +
      (visibleMenu.includes("access")?navButton("access"):"");
    root.innerHTML =
      '<div class="estate-masthead"><img class="estate-matrix-logo" src="assets/matrix-brand.webp?v=20261224" alt="MATRIX, Powered by BSD"><img class="estate-division-logo" src="assets/estate-wide.webp" alt="BSD נדל״ן"></div><div class="mask" data-act="menu"></div><aside>' +
      btn("menu", "× " + t("סגירה", "Close", "Κλείσιμο"), "mobile") +
      nav +
      '<a class="back" href="app.html">' +
      ic("briefcase-business") +
      L("business") +
      "</a></aside><main><header>" +
      btn(
        "menu",
        ic("menu") +
          '<span class="estate-menu-label">' +
          t("תפריט", "Menu", "Μενού") +
          "</span>",
        "mobile",
      ) +
      '<a href="app.html" class="to360">' +
      ic("briefcase-business") +
      t("חזרה לקונקט 360", "Back to Connect360", "Πίσω στο Connect360") +
      "</a>" +
      '<div class="omni" style="display:block"><div id="globalSearch"></div></div>' +
      '<span class="push desktop">' +
      esc(profile.full_name || "") +
      " · " +
      L(role) +
      '</span><select class="push" id="lang" aria-label="Language">' +
      ["he", "en", "el"]
        .map(
          (l, i) =>
            '<option value="' +
            l +
            '" ' +
            (lang === l ? "selected" : "") +
            ">" +
            ["עברית", "English", "Ελληνικά"][i] +
            "</option>",
        )
        .join("") +
      "</select>" +
      btn("sync", ic("refresh-cw"), "") +
      '</header><div class="body stack"><div class="er spread"><h1>' +
      esc(title) +
      "</h1>" +
      (segment === "home"
        ? row(
            btn("check", ic("check") + L("check")) +
              btn("report", ic("report") + L("report"), "primary"),
          )
        : btn("home", ic("home") + L("home"))) +
      "</div>" +
      content +
      "</div></main>";
    root
      .querySelector("[data-act=sync]")
      .setAttribute("aria-label", t("רענון", "Refresh", "Ανανέωση"));
    globalSearch();
    window.scrollTo(0, 0);
  }
  const codeOf = (r) =>
    r?.reference_code || find(r?.asset_id)?.reference_code || "";
  function named(r) {
    return [codeOf(r), r?.title].filter(Boolean).join(" · ");
  }
  const copyCode = (r) =>
    codeOf(r)
      ? btn(
          "copyCode",
          t("העתקת קוד", "Copy code", "Αντιγραφή") +
            " <bdi>" +
            esc(codeOf(r)) +
            "</bdi>",
          "btn",
          r.id,
        )
      : "";
  function line(r, sub = "", act = "open") {
    return btn(
      act,
      (r.kind === "asset" ? photo(r.payload) : "") +
        "<div><b>" +
        esc(named(r)) +
        "</b>" +
        small(sub) +
        "</div>" +
        ic(lang === "he" ? "chevron-left" : "arrow-right"),
      "record",
      r.id,
    );
  }
  const join = (values) => values.filter(Boolean).join(" · ");
  const options = (vs, v = "", prompt = "…", fmt = L) =>
    '<option value="">' +
    esc(prompt) +
    "</option>" +
    vs
      .map(
        (x) =>
          '<option value="' +
          esc(x) +
          '" ' +
          (x === v ? "selected" : "") +
          ">" +
          esc(fmt(x)) +
          "</option>",
      )
      .join("");
  const sourceName = (p) =>
    p.origin === "agent"
      ? named(find(p.agentId))
      : p.origin === "owner"
        ? p.ownerName
        : p.referrer;
  const sourceLink = (p) =>
    row(
      "<b>" +
        esc(join([L(p.origin), p.origin !== "agent" && sourceName(p)])) +
        "</b>" +
        (p.unidentified ? small(L("unidentified")) : "") +
        (p.agentId && find(p.agentId)
          ? btn("open", ic("agent") + esc(sourceName(p)), "btn", p.agentId)
          : ""),
    );
  const referrals = (id) => rows("referral").filter((r) => r.asset_id === id);
  const linksFor = (id) =>
    rows("asset").filter(
      (a) =>
        a.payload.agentId === id ||
        referrals(a.id).some((x) => x.payload.agentId === id),
    );
  const historyFor = (id) =>
    rows("activity")
      .filter((r) => r.payload.investorId === id)
      .sort(
        (a, b) =>
          b.payload.date.localeCompare(a.payload.date) ||
          b.created_at.localeCompare(a.created_at),
      );
  function summaryOf(r) {
    const p = r.payload;
    if (r.kind === "agent")
      return esc(
        join([
          p.agency,
          p.phone,
          p.email,
          p.city,
          L("asset") + " " + linksFor(r.id).length,
        ]),
      );
    const terms = esc(join([L(p.type), L(p.subtype), L(p.deal), p.detailType]));
    if (r.kind === "investor")
      return (
        esc(join([L(p.buyerKind), p.phone, p.email, p.city])) +
        "<br>" +
        join([terms, esc(p.areas), cash(p.budget, p.currency)])
      );
    const c = latest(r)?.payload.cad;
    return (
      '<span class="gold">' +
      join([
        terms,
        p.deal === "lease"
          ? p.rent && cash(p.rent, p.currency)
          : p.price && cash(p.price, p.currency),
      ]) +
      "</span><br>" +
      esc(
        join([
          p.city,
          p.zone,
          p.neighborhood,
          p.block && p.parcel
            ? p.block + "/" + p.parcel
            : c
              ? c.block + "/" + c.parcel + " (" + L("pending") + ")"
              : "",
          L(p.origin),
          sourceName(p),
          p.terms?.slice(0, 120),
        ]),
      ) +
      '<span class="pills">' +
      D.stages
        .map(
          (k) =>
            "<span>" +
            esc(L(k)) +
            " · " +
            esc(L(p[k] || "unknown")) +
            "</span>",
        )
        .join("") +
      "</span>"
    );
  }
  let textCache = new WeakMap();
  function searchText(r) {
    const cache = textCache.get(r);
    if (
      cache &&
      cache.first === records[0]?.id &&
      cache.length === records.length &&
      cache.lang === lang &&
      cache.version === records[0]?.rev
    )
      return cache.str;
    const p = r.payload,
      extra = [
        codeOf(r),
        named(find(p.agentId)),
        find(p.investorId)?.title,
        named(find(r.asset_id)),
      ];
    if (r.kind === "asset")
      extra.push(
        find(p.agentId)?.payload.phone,
        latest(r)?.payload,
        ...visualsFor(r.id),
        ...facts(r.id).map((x) => [x.title, x.payload]),
        ...referrals(r.id).map((x) => [
          x.payload,
          named(find(x.payload.agentId)),
        ]),
      );
    if (r.kind === "agent") extra.push(...linksFor(r.id).map((x) => named(x)));
    if (r.kind === "investor")
      extra.push(
        ...historyFor(r.id).map((x) => [
          x.title,
          x.payload,
          named(find(x.asset_id)),
        ]),
      );
    const str = D.index(r, L, extra);
    textCache.set(r, {
      str,
      lang,
      first: records[0]?.id,
      version: records[0]?.rev,
      length: records.length,
    });
    return str;
  }
  function globalSearch() {
    // The very same authorized RPC and UI used on every Connect360 page.
    window.BSDGlobalSearch.mount($("globalSearch"));
  }
  function filters(base, k) {
    if (!["asset", "investor"].includes(base)) return "";
    const keys = [
      ...(k === "homes" ? [] : ["type"]),
      "subtype",
      "deal",
      ...D.stages,
      base === "asset" ? "origin" : "buyerKind",
    ];
    return (
      "<details><summary>" +
      t(
        "סינון לפי סוג, עסקה וסטטוס",
        "Filter by type, terms and stage",
        "Φίλτρα",
      ) +
      '</summary><div class="facets">' +
      keys
        .map(
          (f) =>
            '<select aria-label="' +
            L(f) +
            '" data-filter="' +
            f +
            '" ' +
            (f === "subtype" ? 'id="filterSub"' : "") +
            ">" +
            options(
              f === "subtype"
                ? k === "homes"
                  ? D.subs("homeType")
                  : [...new Set(D.groups.type.flatMap(D.subs))]
                : D.groups[f],
              "",
              L(f),
            ) +
            "</select>",
        )
        .join("") +
      "</div></details>"
    );
  }
  function fieldsFor(kind, p, F, market, homeOnly) {
    const asset = kind === "asset",
      buyer = kind === "investor",
      type = p.type || (homeOnly ? "homeType" : "");
    const S = (k, vs = D.groups[k], v = p[k], required = true, fmt = L) =>
      "<label>" +
      L(k) +
      (required ? " *" : "") +
      '<select name="' +
      k +
      '" id="' +
      k +
      '" ' +
      (required ? "required" : "") +
      ">" +
      options(
        vs,
        v,
        k === "agentId"
          ? t(
              "בחירה או הוספת מתווך",
              "Choose or add a broker",
              "Επιλογή ή προσθήκη",
            )
          : required
            ? "…"
            : L("all"),
        fmt,
      ) +
      "</select></label>";
    const geo =
      S("market", ["IL", "GR", "CY"], p.market || market || "IL") +
      S(
        "currency",
        ["ILS", "EUR", "USD", "GBP"],
        p.currency || (market && market !== "IL" ? "EUR" : "ILS"),
      );
    const contact = cols(
      F("phone", "tel", true) +
        F("email", "email") +
        F("city", "text", buyer) +
        F("address"),
    );
    if (kind === "agent") return contact + cols(F("agency") + F("licence"));
    const classes =
      S("type", D.groups.type, type) +
      S("subtype", D.subs(type), p.subtype, asset) +
      F("detailType") +
      S(
        "deal",
        D.groups.deal.filter((x) => asset || x !== "study"),
      );
    const states = D.stages
      .map((k) => S(k, D.groups[k], p[k] || (asset ? "unknown" : ""), asset))
      .join("");
    if (buyer)
      return (
        contact +
        cols(S("buyerKind") + F("contact")) +
        head(L("wanted")) +
        cols(
          geo +
            classes +
            F("areas", "text", true) +
            F("minBudget", "number") +
            F(
              "budget",
              "number",
              true,
              t(
                "תקציב מרבי · בשכירות לחודש",
                "Maximum budget, monthly for rentals",
                "Μέγιστο ποσό",
              ),
            ) +
            F("minSize", "number") +
            F("minRooms", "number"),
        ) +
        F("wanted", "area") +
        "<details><summary>" +
        L("plan") +
        "</summary>" +
        cols(states) +
        "</details>"
      );
    return (
      cols(
        F("city", "text", true) +
          F("street") +
          F("house") +
          F("block") + F("parcel") +
          F("neighborhood") +
          F("zone") +
          geo,
      ) +
      small(
        t(
          "לבדיקה אוטומטית בישראל מזינים רחוב ומספר בית בנפרד או גוש וחלקה. רק פרטי המיקום משמשים לחיפוש במפות.",
          "Use street and house number or block and parcel for Israel. Only location fields are used for map queries.",
          "Για το Ισραήλ δώστε οδό και αριθμό ή κτηματολογικά στοιχεία.",
        ),
      ) +
      head(L("type")) +
      cols(classes + F("size", "number") + F("rooms", "number")) +
      F("terms", "area") +
      cols(
        F(
          "price",
          "number",
          false,
          t("מחיר מבוקש", "Asking price", "Ζητούμενο ποσό"),
        ) +
          F("rent", "number") +
          F("source") +
          F("asof", "date"),
      ) +
      F("offered", "check") +
      head(L("owner")) +
      cols(
        F("ownerName") +
          F("ownerPhone", "tel") +
          F("ownerEmail", "email") +
          F("unidentified", "check"),
      ) +
      head(L("origin")) +
      cols(
        S("origin") +
          field("refDate", p.refDate || C.today(), "date", true) +
          S(
            "agentId",
            rows("agent")
              .filter((r) => r.payload.available || r.id === p.agentId)
              .map((r) => r.id),
            p.agentId,
            false,
            (x) => named(find(x)) + " · " + (find(x).payload.phone || ""),
          ) +
          F("referrer") +
          F("refPhone", "tel"),
      ) +
      '<div id="quickAgent" hidden>' +
      btn("newMatrixBroker", "צור מתווך חדש") +
      btn("reloadBrokers", ic("refresh-cw") + L("agent")) +
      '<div id="matrixQuickBrokerForm"></div></div>' +
      head(L("plan")) +
      cols(
        F("buildingFile") + F("lot") +
          states +
          F("planRef") +
          F("planBase") +
          F("permitRef") +
          F("usage"),
      ) +
      F("capacity", "area") +
      head(L("photo")) +
      photo(p) +
      '<input type="file" name="image" accept="image/jpeg,image/png,image/webp">' +
      F("credit")
    );
  }
  function configureForm(kind, p) {
    if (kind === "agent") return;
    if (kind === "asset") {
      const suggest = () => {
        const city = $("f_city"),
          street = $("f_street"),
          house = $("f_house");
        if (street.value || house.value) return;
        let title = $("f_title").value.trim(),
          parts = title.split(",").map((s) => s.trim());
        if (parts.length === 2 && !city.value) city.value = parts[1];
        if (city.value && title.endsWith(city.value))
          title = title.slice(0, -city.value.length).replace(/[, ]+$/, "");
        const m = title.match(/^([א-ת '"״׳.]{2,50}) +([0-9]{1,5}[א-ת]?)$/);
        if (m) {
          street.value = m[1].trim();
          house.value = m[2];
        }
      };
      $("f_title").onchange = $("f_city").onchange = suggest;
      window.EstateAuthorities?.complete($("record"),suggest,rows("asset"));
    }
    $("type").onchange = () => {
      $("subtype").innerHTML = options(
        D.subs($("type").value),
        "",
        kind === "asset" ? "…" : L("all"),
      );
      sync();
    };
    function sync() {
      $("f_detailType").required =
        $("subtype").value === "other" || $("type").value === "other";
      if (kind === "investor") {
        $("f_contact").required = $("buyerKind").value === "company";
        return;
      }
      const origin = $("origin").value,
        broker = origin === "agent",
        direct = origin === "owner",
        ref = origin && !["internal", "agent", "owner"].includes(origin);
      $("f_terms").required = $("deal").value !== "study";
      $("f_unidentified").disabled = direct;
      if (direct) $("f_unidentified").checked = false;
      $("f_ownerName").required = !$("f_unidentified").checked;
      $("agentId").parentElement.hidden = !broker;
      $("f_referrer").parentElement.hidden = $(
        "f_refPhone",
      ).parentElement.hidden = !ref;
      $("f_referrer").required = !!ref;
      $("quickAgent").hidden = !broker;
      $("agentId").required = broker;
    }
    $("record").addEventListener("change", sync);
    sync();
  }
  function validateCatalog(kind, data) {
    if (kind === "asset") {
      if (data.origin !== "agent") data.agentId = "";
      if (["agent", "owner", "internal"].includes(data.origin))
        data.referrer = data.refPhone = "";
      if (data.ownerName.trim()) data.unidentified = false;
      if (
        (data.offered && data.deal === "study") ||
        (data.planStage === "noPlan" && data.planBase.trim()) ||
        data.refDate > C.today()
      ) {
        toast(
          t(
            "בדקו התאמה בין העסקה לזמינות, בין התוכניות ואת תאריך ההפניה",
            "Check offer, plan and referral date",
            "Ελέγξτε τιμές και ημερομηνία",
          ),
        );
        return false;
      }
    }
    if (kind === "investor" && Number(data.minBudget) > Number(data.budget)) {
      toast(L("minBudget"));
      return false;
    }
    return true;
  }
  const desc = (r) => {
    if (["asset", "investor", "agent"].includes(r.kind)) return summaryOf(r);
    const p = r.payload;
    return [
      p.city && esc(p.city),
      p.market && esc(L(p.market)),
      p.type && esc(L(p.type)),
      p.price && cash(p.price, p.currency),
      p.budget && cash(p.budget, p.currency),
      p.date && dt(p.date),
      p.phone && esc(p.phone),
      p.done && L("done"),
      r.kind === "task" && esc(named(find(r.asset_id)) || ""),
    ]
      .filter(Boolean)
      .join(" · ");
  };
  const matches = () =>
    rows("asset").flatMap((a) =>
      rows("investor")
        .filter((i) => D.match(a.payload, i.payload))
        .map((i) => [a, i]),
    );
  const add = (k, id = "") =>
    edit() ? btn("add:" + k, ic("plus") + L("add"), "btn", id) : "";
  const newTask = () =>
    rows("task")
      .filter((r) => !r.payload.done)
      .sort((a, b) =>
        (a.payload.date || "9999").localeCompare(b.payload.date || "9999"),
      );
  const gradeKeys = [
    "verified",
    "calculated",
    "estimate",
    "pending",
    "missing",
  ];
  function metrics() {
    return (
      '<div class="metrics">' +
      [
        ["asset", rows("asset").length],
        ["investor", rows("investor").length],
        ["match", matches().length],
        ["report", rows("report").length],
      ]
        .map(([k, n]) =>
          btn(k, row(ic(k) + L(k)) + "<b>" + n + "</b>", "metric"),
        )
        .join("") +
      "</div>"
    );
  }
  function home() {
    const assets = rows("asset").sort((x, y) =>
      y.updated_at.localeCompare(x.updated_at),
    );
    // Preserve the original asset types. Income is a distinct analysis filter;
    // commercial/industrial or residential with entered rent are candidates, not verified yield.
    const bands=window.MatrixPortfolio.bands;
    let band="all";
    const bandLabels={
      all:t("כל הנכסים","All properties","Όλα τα ακίνητα"),
      land:t("קרקע ומגרשים","Land and plots","Γη και οικόπεδα"),
      renewal:t("התחדשות עירונית","Urban renewal","Αστική ανάπλαση"),
      income:t("עסקאות תשואה","Income properties","Ακίνητα εισοδήματος"),
      homes:t("דירות מגורים","Residential properties","Κατοικίες"),
    };
    const counts=window.MatrixPortfolio.counts(assets);
    const propertySource=a=>window.MatrixPortfolio.source(a,find,k=>k==="agent"?t("מתווך","Broker","Μεσίτης"):L(k));
    const sourceOptions=[...new Map(assets.map(a=>propertySource(a)).filter(x=>x.key).map(x=>[x.key,x])).values()].sort((a,b)=>a.label.localeCompare(b.label,"he"));
    const sourceFilter='<select id="sourceFilter" aria-label="'+esc(t("מקור העסקה","Deal source","Πηγή"))+'"><option value="">'+esc(t("כל מביאי העסקאות","All referrers","Όλες οι πηγές"))+'</option>'+sourceOptions.map(x=>'<option value="'+esc(x.key)+'">'+esc(x.label)+'</option>').join("")+'</select>';
    const sourceSort='<select id="sourceSort" aria-label="'+esc(t("סדר רשימה","Sort list","Ταξινόμηση"))+'"><option value="">'+esc(t("עדכון אחרון","Most recently updated","Πιο πρόσφατα"))+'</option><option value="asc">'+esc(t("מביא העסקה א׳–ת׳","Referrer A–Z","Πηγή Α–Ω"))+'</option><option value="desc">'+esc(t("מביא העסקה ת׳–א׳","Referrer Z–A","Πηγή Ω–Α"))+'</option></select>';
    const tiles='<section class="matrix-category-panel stack"><div class="er spread"><div><h2>'+esc(t("בחר תחום נכסים","Choose a property category","Επιλογή κατηγορίας"))+'</h2></div><button class="matrix-all btn" type="button" data-matrix-band="all" aria-pressed="true">'+ic("building-2")+'<span>'+esc(bandLabels.all)+'</span><strong>'+counts.all+'</strong></button></div><div class="matrix-bands" role="group" aria-label="'+esc(t("סינון נכסים לפי קטגוריה","Filter by category","Φίλτρο κατηγορίας"))+'">'+bands.filter(key=>key!=="all").map(key=>'<button type="button" class="matrix-band" data-matrix-band="'+key+'" aria-pressed="false"><div class="matrix-band-top">'+ic(window.MatrixPortfolio.icon(key))+'<strong>'+counts[key]+'</strong></div><span>'+esc(bandLabels[key])+'</span></button>').join("")+'</div></section>';
    const prompt = t(
      "חיפוש לפי קוד, כתובת או סוג עסקה",
      "Code, address or deal type",
      "Κωδικός, διεύθυνση ή συναλλαγή",
    );
    const portfolio = card(
      head(
         '<span id="portfolioHeading">'+esc(t("רשימת נכסים ועסקאות", "Properties and deals", "Ακίνητα και συναλλαγές"))+'</span>',
        edit()?btn("add:asset",ic("plus")+t("קליטת נכס","Add property","Νέο ακίνητο"),"primary"):"",
      ) +
        '<div class="er portfolioFilters"><input type="search" id="portfolioQuery" aria-label="' +
        prompt +
        '" placeholder="' +
        prompt +
        '">' +
        '<select id="dealFilter" aria-label="' +
        L("deal") +
        '">' +
        options(
          [...new Set(assets.map((a) => a.payload.deal).filter(Boolean))],
          "",
          t("כל סוגי העסקאות", "All deal types", "Όλες οι συναλλαγές"),
        ) +
        '</select>'+sourceFilter+sourceSort+'<span id="portfolioCount" aria-live="polite"></span></div><div id="portfolioRows"></div>',
    );
    frame(
      t("שלום, ", "Hello, ", "Γεια σας, ") + (profile.first_name || "BSD"),
      tiles + portfolio +
        '<details class="matrix-more"><summary>'+esc(t("כלים ומעקב נוספים","More tools and follow-up","Πρόσθετα εργαλεία"))+'</summary><div class="stack matrix-more-body">'+ metrics() +
        card(
          head(L("task"), add("task")) +
            (newTask()
              .slice(0, 4)
              .map((r) => line(r, desc(r)))
              .join("") || none()),
        ) +
        head(t("כלים למשקיע", "Investment tools", "Εργαλεία επενδυτή")) +
        '<div class="metrics">' +
        ["plan", "finance", "compare", "world"]
          .map((k) => btn(k, row(ic(k) + L(k)), "metric"))
          .join("") +
        "</div>" +
        card(head(L("evidence"), btn("evidence", L("open"))) + legend())+'</div></details>',
    );
    function paintPortfolio() {
      const test = D.query($("portfolioQuery").value),
        deal = $("dealFilter").value, sourceKey=$("sourceFilter").value, sort=$("sourceSort").value;
      let shown = assets.filter(
        (a) => window.MatrixPortfolio.includes(a,band) && (!deal || a.payload.deal === deal) && (!sourceKey||propertySource(a).key===sourceKey) && test(a, searchText(a)),
      );
      if(sort)shown=window.MatrixPortfolio.sortSources(shown,propertySource,sort==="asc");
      $("portfolioHeading").textContent=band==="all"?t("רשימת נכסים ועסקאות","Properties and deals","Ακίνητα και συναλλαγές"):bandLabels[band];
      $("portfolioCount").textContent=shown.length+" / "+counts[band];
      $("portfolioRows").innerHTML =
        shown
          .map((a) => {
            const p = a.payload,
              rent = ["lease","longLease"].includes(p.deal),
              price = rent ? p.rent : p.price;
            const description = esc(
              join([
                L(p.type),
                L(p.deal),
                L(p.permitStage || p.buildStage || p.planStage),
                p.offered && t("מוצע לשיווק", "On offer", "Διαθέσιμο"),
              ]),
            );
            return btn("open",'<div class="matrix-record-icon">'+(photo(p)||ic(window.MatrixPortfolio.icon(window.MatrixPortfolio.primary(a))))+'</div><div class="matrix-record-title"><b>'+esc(window.MatrixPortfolio.address(a))+'</b><small class="matrix-record-code" dir="ltr">'+esc(a.reference_code||"")+'</small><small>'+description+'</small>'+(propertySource(a).label?'<small class="matrix-record-referrer">'+esc(propertySource(a).label)+'</small>':"")+'</div><div class="matrix-record-price"><small>'+esc(rent?t("שכירות חודשית","Monthly rent","Μηνιαίο ενοίκιο"):t("מחיר מבוקש","Asking price","Ζητούμενο ποσό"))+'</small><strong>'+(Number(price)>0?cash(price,p.currency):esc(t("לא צוין","Not provided","Δεν δηλώθηκε")))+'</strong></div>'+ic(lang==="he"?"chevron-left":"arrow-right"),"record matrix-record",a.id);
          })
          .join("") || none();
    }
    $("portfolioQuery").oninput = paintPortfolio;
    $("dealFilter").onchange = paintPortfolio;
    $("sourceFilter").onchange = paintPortfolio;
    $("sourceSort").onchange = paintPortfolio;
    root.querySelectorAll("[data-matrix-band]").forEach(button=>button.addEventListener("click",()=>{
      band=button.dataset.matrixBand;
      $("portfolioQuery").value="";$("dealFilter").value="";$("sourceFilter").value="";
      root.querySelectorAll("[data-matrix-band]").forEach(b=>b.setAttribute("aria-pressed",String(b===button)));
      paintPortfolio();$("portfolioHeading").scrollIntoView({block:"nearest",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
    }));
    paintPortfolio();
  }
  function legend() {
    return '<div class="er legend">' + gradeKeys.map(tag).join("") + "</div>";
  }

  function list(k) {
    const base = [
      "gallery",
      "check",
      "homes",
      "plan",
      "report",
      "deals",
      "world",
    ].includes(k)
      ? "asset"
      : k;
    let items = rows(base).filter((r) =>
      k === "homes"
        ? r.payload.type === "homeType"
        : k === "deals"
          ? r.payload.offered
          : k === "world"
            ? r.payload.market !== "IL"
            : true,
    );
    if (k === "task")
      items = [...newTask(), ...items.filter((x) => x.payload.done)];
    const tools =
      k === "plan"
        ? card(
            head(
              t(
                "מידע תכנוני בישראל",
                "Israeli planning sources",
                "Πολεοδομία Ισραήλ",
              ),
            ) +
              row(
                ext("https://mavat.iplan.gov.il/", "מינהל התכנון") +
                  ext("https://www.govmap.gov.il/", "GovMap"),
              ) +
              small(
                t(
                  "יש לעיין במסמכי התוכנית ובתיק הוועדה ולתעד מקור לכל ממצא.",
                  "Check the committee file and plan documents. Record each source.",
                  "Ελέγξτε τον φάκελο και καταγράψτε κάθε πηγή.",
                ),
              ),
          )
        : "";
    const bridge = ["investor", "agent"].includes(k)
      ? row(
          '<a href="' +
            (k === "investor" ? "leads.html" : "brokers.html") +
            '">' +
            ic("briefcase-business") +
            t(
              "מעבר לרשימה בחטיבת העסקים",
              "Open business division list",
              "Λίστα επιχειρήσεων",
            ) +
            "</a>",
        )
      : "";
    frame(
      L(k),
      bridge +
        tools +
        card(
          row(
            '<input type="search" id="query" style="flex:1" placeholder="' +
              t(
                "חיפוש לפי שם, אזור או גוש וחלקה",
                "Name, area or parcel",
                "Όνομα, περιοχή ή τεμάχιο",
              ) +
              '">' +
              (k === "homes" && edit()
                ? btn("newHome", ic("plus") + L("add"))
                : add(base)),
          ) +
            filters(base, k) +
            '<div id="results"></div>',
        ) +
        (k === "report"
          ? card(
              head(
                t("דוחות שמורים", "Saved reports", "Αποθηκευμένες εκθέσεις"),
              ) +
                (rows("report")
                  .map((r) => line(r, dt(r.created_at)))
                  .join("") || none()),
            )
          : "") +
        (k === "world" && edit()
          ? row(
              ["GR", "CY"].map((m) => btn("country", L(m), "btn", m)).join(""),
            )
          : ""),
    );
    const paint = () => {
      const test = D.query($("query").value),
        filters = [...root.querySelectorAll("[data-filter]")].filter(
          (x) => x.value,
        );
      const filtered = items.filter(
        (r) =>
          filters.every((x) => r.payload[x.dataset.filter] === x.value) &&
          test(r, searchText(r)),
      );
      $("results").innerHTML =
        small(L(k) + " · " + filtered.length) +
        (filtered
          .map((r) =>
            line(
              r,
              desc(r),
              k === "gallery" ? "gallery" : k === "report" ? "preview" : "open",
            ),
          )
          .join("") || none());
    };
    $("query").oninput = paint;
    root.querySelectorAll("[data-filter]").forEach(
      (el) =>
        (el.onchange = () => {
          if (el.dataset.filter === "type")
            $("filterSub").innerHTML = options(
              el.value
                ? D.subs(el.value)
                : [...new Set(D.groups.type.flatMap(D.subs))],
              "",
              L("subtype"),
            );
          paint();
        }),
    );
    paint();
    if (k === "check") $("query").focus();
  }
  function select(k, values, v = "", label = L(k), id = k) {
    return (
      "<label>" +
      esc(label) +
      '<select id="' +
      id +
      '" name="' +
      k +
      '">' +
      values
        .map(
          (x) =>
            '<option value="' +
            esc(x) +
            '" ' +
            (v === x ? "selected" : "") +
            ">" +
            esc(k === "asset_id" && x ? named(find(x)) || "" : x ? L(x) : "…") +
            "</option>",
        )
        .join("") +
      "</select></label>"
    );
  }
  function field(k, v = "", type = "text", req = false, label = L(k)) {
    const attr =
      ' name="' + k + '" id="f_' + k + '" ' + (req ? "required" : "");
    if (type === "check")
      return (
        '<label class="check"><input type="checkbox" ' +
        attr +
        (v === true ? "checked" : "") +
        ">" +
        label +
        "</label>"
      );
    return (
      "<label>" +
      label +
      (req ? " *" : "") +
      (type === "area"
        ? '<textarea maxlength="5000" ' + attr + ">" + esc(v) + "</textarea>"
        : '<input type="' +
          type +
          '"' +
          attr +
          ' value="' +
          esc(v ?? "") +
          '" ' +
          (type === "number"
            ? 'min="0" step="any" inputmode="decimal"'
            : type === "date" && k === "asof"
              ? 'max="' + C.today() + '"'
              : 'maxlength="' + (k === "title" ? 200 : 600) + '"') +
          ">") +
      "</label>"
    );
  }
  const submit = () =>
    row(
      '<button class="primary" type="submit">' +
        L("save") +
        "</button>" +
        btn("cancel", L("cancel")),
    );
  const uploadImage = (file, drawing = false) =>
    new Promise((resolve, reject) => {
      const image = new Image(),
        url = URL.createObjectURL(file);
      image.onload = () => {
        URL.revokeObjectURL(url);
        try {
          const cv = document.createElement("canvas");
          if (drawing) {
            for (const edge of [4096, 3200, 2560, 2048, 1600, 1280]) {
              const factor = Math.min(
                1,
                edge / Math.max(image.naturalWidth, image.naturalHeight),
              );
              cv.width = Math.round(image.naturalWidth * factor);
              cv.height = Math.round(image.naturalHeight * factor);
              const ctx = cv.getContext("2d");
              ctx.fillStyle = "white";
              ctx.fillRect(0, 0, cv.width, cv.height);
              ctx.drawImage(image, 0, 0, cv.width, cv.height);
              const src = cv.toDataURL("image/webp", 0.94);
              if (src.length < 1199900 && src.length > 100) return resolve(src);
            }
            throw Error("image");
          }
          const scale = Math.min(1, 1024 / Math.max(image.width, image.height));
          cv.width = Math.round(image.width * scale);
          cv.height = Math.round(image.height * scale);
          cv.getContext("2d").drawImage(image, 0, 0, cv.width, cv.height);
          const src = cv.toDataURL("image/jpeg", 0.73);
          if (src.length > 450000) throw Error("image");
          resolve(src);
        } catch (e) {
          reject(e);
        }
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(Error("image"));
      };
      image.src = url;
    });
  function intake(record,initial=false){
    window.EstateIntake.bind({frame,record,initial,rows,today:C.today,save,open:id=>go("open",id,true),
      back:()=>record?go("open",record.id):go("asset"),
      standard:deal=>form("asset",null,null,"IL",false,deal)});
  }
  function form(kind, r, parent, market, homeOnly = false, chosen = "") {
    if(kind==="asset"&&!homeOnly&&(!market||market==="IL")&&!r&&!chosen&&window.EstateIntake)return intake(null);
    const p = r?.payload || {},
      aid = r?.asset_id || parent;
    const F = (k, ty = "text", req = false, label) =>
        field(k, p[k], ty, req, label),
      S = (k, opts, v) => select(k, opts, p[k] || v);
    let html = field(
      "title",
      r?.title,
      "text",
      true,
      kind === "asset"
        ? t("כתובת מלאה", "Full address", "Διεύθυνση")
        : L("title"),
    );
    const extended = ["asset", "agent", "investor"].includes(kind);
    if (extended) html += fieldsFor(kind, p, F, market, homeOnly);
    if (kind === "task")
      html +=
        (aid
          ? small(esc(find(aid)?.title))
          : !r
            ? select("asset_id", ["", ...rows("asset").map((a) => a.id)])
            : "") +
        F("date", "date") +
        F("done", "check");
    if (kind === "evidence")
      html +=
        small(esc(find(aid)?.title)) +
        S(
          "metric",
          [
            "general",
            "mainArea",
            "serviceArea",
            ...Object.keys(technicalLabels).filter((x) => x !== "scope"),
          ],
          "general",
        ) +
        '<div class="stack" id="erSale" hidden>' +
        F("saleId","text",false,t("מזהה עסקה במקור","Transaction ID","Κωδικός")) +
        F("saleDate","date",false,t("מועד העסקה","Sale date","Ημερομηνία")) +
        F("salePrice","number",false,t("מחיר בפועל","Closed price","Τιμή")+" · "+esc(find(aid)?.payload.currency||"")) +
        F("saleArea","number",false,t("שטח להשוואה במ״ר","Area in m²","Εμβαδόν")) +
        F("comparableConfirmed","check",false,t("בדקתי שהעסקה נסגרה ושהשטח, השימוש והמטבע מתאימים להשוואה","I checked comparability and currency","Επιβεβαίωση στοιχείων")) +
        '</div>' + F("scope") +
        F("value", "area") +
        S(
          "grade",
          admin()
            ? ["pending", "estimate", "missing", "verified"]
            : ["pending", "estimate", "missing"],
          "pending",
        ) +
        F("source") +
        F("url", "url") +
        F("asof", "date") +
        (admin() ? field("checked", false, "check") : "") +
        note(
          t(
            "אימות דורש ערך, מקור, תאריך ואישור מנהל. סכום מחושב מקבל סיווג אוטומטי בלבד.",
            "Verification requires a value, source, date and admin check. Calculations are tagged automatically.",
            "Η επαλήθευση απαιτεί τιμή, πηγή, ημερομηνία και έλεγχο διαχειριστή.",
          ),
        );
    html += F("notes", "area") + submit();
    frame(
      L(kind) + " · " + L(r ? "edit" : "add"),
      '<form id="record" class="card stack">' + html + "</form>",
    );
    const f = $("record");
    if (extended) configureForm(kind, p);
    if(kind==="asset"&&chosen){
      $("deal").value=chosen;$("deal").dispatchEvent(new Event("change",{bubbles:true}));
      if(!r)$("type").querySelector('option[value="renewal"]')?.remove();
      const first=document.createElement("button");first.type="button";first.className="btn";
      first.textContent="חזרה לבחירת מהות העסקה";first.onclick=()=>{if(leave())go("add:asset","",true)};f.prepend(first);
    }
    if (kind === "evidence") {
      const sale = $("erSale");
      const changeSale = () => {
        sale.hidden = f.elements.metric.value !== "comparable";
        for (const input of sale.querySelectorAll("input")) {
          input.disabled = sale.hidden;
          input.required = !sale.hidden && input.type !== "checkbox";
        }
      };
      f.elements.metric.addEventListener("change",changeSale);
      changeSale();
    }
    f.onsubmit = (e) => {
      e.preventDefault();
      operate(async () => {
        const data = Object.fromEntries(new FormData(f)),
          title = data.title.trim(),
          img = data.image;
        delete data.image;
        delete data.title;
        const assetId = aid || data.asset_id;
        delete data.asset_id;
        f.querySelectorAll("[type=checkbox]").forEach(
          (el) => (data[el.name] = el.checked),
        );
        if(kind==="asset" && p.survey && locationKey(p)===locationKey(data))data.survey=p.survey;
        if(kind==="asset" && p.intake){
          data.intake=structuredClone(p.intake);
          if(!["city","street","house"].every(k=>p[k]===data[k]))return toast("כרטיס זה משויך לכתובת ולחומרי החקר. לנכס אחר יש לפתוח כרטיס נפרד.");
          if(p.located)data.located=p.located;
          if(p.origin!==data.origin||p.agentId!==data.agentId||p.referrer!==data.referrer){
            data.intake.origin=data.origin;data.intake.contact=data.origin==="owner"?data.ownerName:data.origin==="agent"?find(data.agentId)?.title:data.referrer;data.intake.phone=data.refPhone;
          }
        }
        if(kind==="asset" && p.renewal){
          if(["market","city","street","house","block","parcel"].some(k=>p[k]&&p[k]!==data[k]))return toast("טבלת התחדשות שמורה לנכס. לזיהוי אחר יש לפתוח כרטיס נפרד.");
          data.renewal={...p.renewal};
          if(["type","subtype","currency","planRef","buildingFile","planStage","permitRef","block","parcel"].some(k=>(p[k]||"")!==(data[k]||"")))data.renewal.checked=false;
        }
        if(kind==="asset" && p.feasibility && locationKey(p)===locationKey(data))data.feasibility=p.feasibility;
        if (extended && !validateCatalog(kind, data)) return;
        if(kind === "evidence" && data.metric === "comparable"){
          data.saleCurrency=find(aid)?.payload.currency;
          if (!(+data.salePrice>0 && +data.saleArea>0 && data.saleId.trim() && data.saleDate && data.saleDate<=C.today() && data.saleCurrency) ||
              (data.grade==="verified" && (!data.comparableConfirmed || !data.asof || data.asof<data.saleDate)))
            return toast(t("בדקו מחיר, שטח, תאריכים ואישור התאמה","Check sale details","Ελέγξτε τα στοιχεία"));
          data.value=[data.saleId,data.saleDate,data.salePrice+" "+data.saleCurrency,data.saleArea+" מ״ר"].join(" · ");
        }
        if (
          !title ||
          (data.url && !/^https:\/\/[^/]/i.test(data.url)) ||
          (data.grade === "verified" && C.grade(data) !== "verified") ||
          (data.grade === "estimate" &&
            (!data.value.trim() || !data.source.trim())) ||
          (data.offered &&
            !(Number(data.deal === "lease" ? data.rent : data.price) > 0)) ||
          (kind === "investor" && !(Number(data.budget) > 0))
        ) {
          return toast(
            t(
              "בדקו את השדות. להצעה או תקציב דרוש מחיר חיובי. לממצא מאומת נדרשים מקור, ערך, תאריך ואישור. להערכה יש לציין בסיס. קישורים ב־HTTPS בלבד.",
              "Check positive price or budget, evidence, date, confirmation and HTTPS links. Estimates need a basis.",
              "Ελέγξτε ποσά, πηγή, ημερομηνία, επιβεβαίωση και συνδέσμους HTTPS.",
            ),
          );
        }
        if (
          kind === "evidence" &&
          ["currentUnits", "extraUnits"].includes(data.metric) &&
          data.value &&
          !/^\d{1,7}$/.test(data.value.trim())
        )
          return toast(L("currentUnits"));
        if (
          kind === "evidence" &&
          data.grade === "verified" &&
          numericMetrics.includes(data.metric) &&
          !/^\d{1,9}(?:\.\d{1,2})?$/.test(data.value.trim())
        )
          return toast(
            t(
              "יש להזין שטח מספרי בלבד, למשל 1455.52",
              "Use a numeric area, e.g. 1455.52",
              "Αριθμητική επιφάνεια, π.χ. 1455.52",
            ),
          );
        if (kind === "asset") {
          if (img?.size) {
            if (!data.credit.trim()) return toast(L("credit"));
            data.photo = await uploadImage(img);
          } else if (p.photo) data.photo = p.photo;
          if (p.secondPhoto) {
            data.secondPhoto = p.secondPhoto;
            data.secondCredit = p.secondCredit;
          }
        }
        if (kind === "evidence" && data.grade !== "verified")
          data.checked = false;
        if (new Blob([JSON.stringify(data)]).size > 490000)
          return toast(
            t(
              "נדרשת תמונה קטנה יותר",
              "Choose a smaller image",
              "Επιλέξτε μικρότερη εικόνα",
            ),
          );
        if (kind === "asset") {
          if (
            r &&
            facts(r.id).length &&
            ["block", "parcel", "market", "city"].some(
              (k) => p[k] && p[k] !== data[k],
            )
          ) {
            toast(
              t(
                "לנכס יש ממצאים שמורים. בשינוי זיהוי פותחים כרטיס נפרד כדי לשמור על שיוך המקורות.",
                "Create a separate card to keep the existing evidence attached to its parcel.",
                "Δημιουργήστε νέα καρτέλα για διαφορετικό ακίνητο.",
              ),
            );
            return;
          }
        }
        const s = await save(kind, title, data, assetId, r?.id);
        if (kind === "asset") {
          await readAll();
          if(r)go("open", s.id, true);
          else if(data.market==="IL")toast("הנכס נשמר. בודקים חלקה, תוכניות ותיק בניין…");
          if (
            !r ||
            locationKey(p) !== locationKey(data) ||
            latest(s)?.payload.state === "queued"
          )
            await runResearch(find(s.id)||s, true, !r);
          if(!r && !locked)go("open",s.id,true);
          return;
        }
        go("open", kind === "evidence" ? assetId : s.id, true);
      });
    };
  }
  let requestTour = new URLSearchParams(location.search).get("tour") === "1";
  async function zeroCardAvailable(id) {
    const res=await fetch('/api/estate/'+encodeURIComponent(id)+'/zero/availability',{credentials:'same-origin',cache:'no-store'});
    if(!res.ok)throw Error("availability");
    const value=await res.json();if(value.assetId!==id||typeof value.available!=="boolean")throw Error("asset");
    return value.available;
  }
  function detail(r) {
    const p = r.payload,
      asset = r.kind === "asset",
      aid = asset ? r.id : r.asset_id;
    const items = Object.entries(p)
      .filter(
        ([k, v]) =>
          v !== "" &&
          v != null &&
          typeof v !== "object" &&
          ![
            "photo",
            "secondPhoto",
            "secondCredit",
            "credit",
            "checked",
            "agentId",
            "investorId",
            "unidentified",
          ].includes(k),
      )
      .map(
        ([k, v]) =>
          "<div>" +
          small(esc(L(k))) +
          '<b class="value" dir="auto">' +
          (k === "url"
            ? ext(v, v)
            : k === "date" || k === "asof"
              ? dt(v)
              : typeof v === "boolean"
                ? v
                  ? "✓"
                  : "✕"
                : ["rent", "price", "budget"].includes(k)
                  ? cash(v, p.currency)
                  : esc(
                      [
                        ...Object.keys(D.groups),
                        "subtype",
                        "market",
                        "grade",
                      ].includes(k)
                        ? L(v)
                        : v,
                    )) +
          "</b>" +
          (["rent", "price", "budget"].includes(k)
            ? " " + tag("pending")
            : "") +
          "</div>",
      )
      .join("");
    const canEdit =
      edit() && (r.kind !== "evidence" || admin() || C.grade(p) !== "verified");
    const actions = row(
      (canEdit ? btn("edit", ic("pen-line") + L("edit"), "btn", r.id) : "") +
        (asset ? copyCode(r) : "") +
        (["asset","investor"].includes(r.kind) ? btn("meetingSheet", t("דף לפגישה · צפייה והדפסה","Meeting sheet · preview and print","Δελτίο συνάντησης"),"btn",r.id) : "") +
        (asset && r.reference_code
          ? btn(
              "anonymous",
              t("דוח אנונימי", "Anonymous PDF", "Ανώνυμη αναφορά"),
              "primary",
              r.id,
            )
          : "") +
        (asset ? btn("gallery", ic("image") + L("gallery"), "btn", r.id) : "") +
        btn("backlist", L("back"), "btn", r.kind) +
        (aid ? btn("preview", L("report"), "primary", aid) : ""),
    );
    const urban=asset&&p.type==="renewal"&&p.market==="IL"&&window.EstateWorkspace;
    const primaryAssetActions = asset ? '<div class="matrix-asset-actions">'+
          (admin()?'<div class="matrix-zero-card-wrap">'+btn("zeroReports",ic("zero")+L("zero"),"primary matrix-zero-card-entry",r.id).replace("<button","<button disabled aria-disabled=\"true\" aria-describedby=\"matrixZeroCardStatus\"")+'<small id="matrixZeroCardStatus" role="status">בודק זמינות דוחות…</small></div>':"")+
          (urban?"":'<a href="#estateFiles" class="btn">'+ic("file-text")+esc(t("מסמכים ותוכניות","Documents and plans","Έγγραφα και σχέδια"))+'</a>')+
          btn("gallery",ic("image")+L("gallery"),"btn",r.id)+
          btn("preview",ic("report")+L("report"),"btn",r.id)+
          (canEdit?btn("edit",ic("pen-line")+L("edit"),"btn",r.id):"")+
          '</div><details class="matrix-more"><summary>'+esc(t("פעולות נוספות","More actions","Περισσότερες ενέργειες"))+'</summary><div class="er matrix-more-body">'+
          copyCode(r)+btn("meetingSheet",t("דף לפגישה · צפייה והדפסה","Meeting sheet · preview and print","Δελτίο συνάντησης"),"btn",r.id)+
          (r.reference_code?btn("anonymous",t("דוח אנונימי","Anonymous PDF","Ανώνυμη αναφορά"),"btn",r.id):"")+
          btn("backlist",L("back"),"btn",r.kind)+'</div></details>' : actions;
    const extra = asset
      ? row(
          btn("finance", L("finance"), "btn", r.id) +
            btn("loan", L("loan"), "btn", r.id) +
            btn("match", L("match"), "btn", r.id),
        ) +
        card(
          head(L("evidence"), add("evidence", r.id)) + catalog(facts(r.id)),
        ) +
        card(
          head(L("scenario")) +
            (rows("scenario")
              .filter((x) => x.asset_id === r.id)
              .map((x) => line(x, tag("calculated") + " " + tag("estimate")))
              .join("") || none()),
        ) +
        card(
          head(L("task"), add("task", r.id)) +
            (rows("task")
              .filter((x) => x.asset_id === r.id)
              .map((x) => line(x, desc(x)))
              .join("") || none()),
        )
      : "";
    frame(
      named(r),
      (urban?primaryAssetActions+'<section id="mxSpace" dir="rtl"></section><div class="stack" id="mxLegacy" hidden>':"")+
      (asset?(urban?"":primaryAssetActions):actions) +
        (asset&&p.market==="IL"?'<section class="card" id="estateAuthority"></section>':"") +
        (asset ? '<section class="card estateFiles" id="estateFiles"></section>' : "") +
        card(
          (!window.EstateReports && photo(p) ? photo(p) + small(esc(p.credit)) : "") +
            (r.kind === "evidence" ? tag(C.grade(p)) : "") +
            (asset ? sourceLink(p) : "") +
            cols(items) +
            (r.kind === "task" && aid
              ? btn("open", esc(find(aid)?.title), "btn", aid)
              : ""),
        ) +
        related(r) +
        extra+(urban?"</div>":""),
    );
    if (asset) {
      const zeroAction=root.querySelector(".matrix-zero-card-entry"),zeroStatus=$("matrixZeroCardStatus");
      if(zeroAction&&zeroStatus)zeroCardAvailable(r.id).then(available=>{
        if(!zeroAction.isConnected||segment!=="open"||focus!==r.id)return;
        zeroAction.disabled=!available;zeroAction.setAttribute("aria-disabled",String(!available));
        zeroStatus.textContent=available?"": "אין דוח אפס או דוח שמאי שמור בנכס. ניתן להפיק במחולל שבתפריט.";
      }).catch(()=>{if(zeroAction.isConnected)zeroStatus.textContent="זמינות הדוחות לא אומתה. יש לרענן את הכרטיס."});
      loadGallery(r.id);
      window.EstateAuthorities?.bind({root,sb,asset:r,edit:edit(),save,today:C.today,facts:facts(r.id),
        research:latest(r)?.payload, tasks:newTask().filter(x=>x.asset_id===r.id),
        onOpen:id=>go("open",id,true),onEvidence:()=>go("add:evidence",r.id),
        markChanged:()=>{dirty=true},currentRev:()=>find(r.id)?.rev,refresh:()=>{if(leave()){dirty=false;operate(()=>runResearch(r))}}});
      window.EstateReports?.bind({root,sb,asset:r,visuals:visualsFor(r.id),admin:admin(),edit:edit()});
      window.EstateQA?.bind({root,sb,asset:r,facts:facts(r.id),visuals:visualsFor(r.id),edit:edit()});
      window.EstateFiles?.bind({root,sb,t,asset:r,visuals:visualsFor(r.id),edit:edit(),auto:requestTour}).catch(()=>{});
      // Keep the tour and Drive controls above long reports and questions.
      const files=$("estateFiles");
      const first=root.querySelector(".er-photos");
      if(first&&files)first.before(files);
      if(urban)window.EstateWorkspace.bind({root,sb,asset:r,edit:edit(),admin:admin(),facts:facts(r.id),visuals:visualsFor(r.id),save,latest:()=>latest(find(r.id))?.payload,today:C.today,auto:requestTour,
        researchHistory:()=>window.EstateNation.restore(rows("research").filter(x=>x.asset_id===r.id)).sort((x,y)=>y.created_at.localeCompare(x.created_at)).map(x=>x.payload),
        saveSheet:async (x,page,canvas)=>{
          if(!edit()||locked||!root.contains(canvas))throw Error('inactive');
          const sheet='עמוד '+page+' · '+x.file.id+' · '+x.file.modified;
          const prior=visualsFor(r.id).find(v=>v.sheet===sheet);
          if(prior)return prior;
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
          if(!blob)throw Error('canvas');
          const image=await uploadImage(blob,true);
          if(!root.contains(canvas)||locked)throw Error('inactive');
          const record={asset_id:r.id,title:x.title.slice(0,145)+' · עמוד '+page,source:x.source,sheet,status:'plan',category:'floor',url:x.url,image};
          const stored=check(await sb.from('estate_visuals').insert(record).select(visualFields).single());
          if(!stored?.id)throw Error('save');
          visuals.push(stored);return stored;
        },
        renderPlan:(node,visual)=>{
          const div=document.createElement("div");node.append(div);
          div.innerHTML=gallery(r.id,r.payload,"mini",[visual.id]);
          div.querySelector(".artGrid")?.classList.add("mx-single");
          div.querySelectorAll("[data-act]").forEach(x=>x.remove());
          loadGallery(r.id,div);
        },
        intake:()=>{if(leave()){dirty=false;intake(r,true)}},refresh:tab=>{if(segment==="open"&&focus===r.id){window.EstateWorkspace.resume(r.id,tab);go("open",r.id,true)}},
        isCurrent:()=>find(r.id)?.rev===r.rev&&!dirty&&!locked,
        canWrite:()=>!busy&&!dirty&&!locked&&edit(),agent:find(p.agentId)?.title,go});
      requestTour=false;
    }
    if (asset) brokerTrace(r.id).catch(() => {});
  }
  function sums(e) {
    const ids = [...new Set(e.map((r) => r.asset_id))],
      out = [];
    for (const asset_id of ids) {
      const amounts = ["mainArea", "serviceArea"].map((metric) => {
        const subset = e.filter(
          (x) => x.asset_id === asset_id && x.payload.metric === metric,
        );
        if (subset.length !== 1 || C.grade(subset[0].payload) !== "verified")
          return null;
        const raw = subset[0].payload.value.trim();
        if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(raw)) return null;
        return Math.round(Number(raw) * 100);
      });
      if (amounts.some((n) => n === null)) continue;
      const inputs=["mainArea","serviceArea"].map(metric=>e.find(x=>x.asset_id===asset_id&&x.payload.metric===metric));
      if(!inputs.every(x=>x.payload.asof&&window.MatrixProvenance.direct(x.payload.url))||new Set(inputs.map(x=>[x.payload.url,x.payload.asof,x.payload.scope||""].join("|"))).size!==1)continue;
      const fmt = (n) =>
        (n / 100).toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
      const value =
        fmt(amounts[0]) +
        " + " +
        fmt(amounts[1]) +
        " = " +
        fmt(amounts[0] + amounts[1]) +
        " m²";
      out.push({
        derived: true,
        asset_id,
        title: t(
          "סך התוספת המבוקשת",
          "Total requested addition",
          "Σύνολο αιτούμενης προσθήκης",
        ),
        payload: {
          value,
          formulaInputs: inputs.map(x=>({title:x.title,value:x.payload.value,source:x.payload.source,url:x.payload.url,asof:x.payload.asof})),
          notes: t(
            "שטח עיקרי ושטחי שירות בבקשה. אין להסיק מכך יתרת זכויות.",
            "Main and service areas requested. Remaining rights are separate.",
            "Κύριοι και βοηθητικοί χώροι της αίτησης. Δεν προκύπτει υπόλοιπο δόμησης.",
          ),
        },
      });
    }
    return out;
  }
  function factStatus(r) {
    const p=r.payload,g=r.derived?"calculated":C.grade(p),url=window.MatrixProvenance.direct(p.url);
    if(g==="verified"&&url)return '<a class="tag verified" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" title="'+esc(p.source||"מסמך המקור")+'">'+L(g)+' · מסמך מקור</a>';
    if(g==="verified")return tag("pending")+small("מקור מתועד: "+esc(p.source||"לא צוין")+" · קישור ישיר למסמך טרם אותר");
    if(g==="missing")return tag(g)+small("חסר: "+esc(r.title||L(p.metric)));
    return tag(g);
  }
  function factLine(r, print = false) {
    const p = r.payload,
      g = r.derived ? "calculated" : C.grade(p);
    return (
      '<div class="subrow" data-group="' +
      g +
      '">' +
      row(
        factStatus(r) +
          "<strong>" +
          esc(r.title) +
          "</strong>" +
          (!print && !r.derived
            ? btn("open", L("open"), "inline push gold", r.id)
            : ""),
      ) +
      '<div class="value" dir="auto">' +
      esc(join([p.scope, p.value || p.notes || ""])) +
      "</div>" +
      small(
        (p.source ? ext(p.url, p.source) : esc(p.url || "")) +
          " " +
          dt(p.asof) +
          (print ? "" : " · " + esc(named(find(r.asset_id)) || "")),
      ) +
      (p.notes && p.value ? small(esc(p.notes)) : "") +
      (r.derived&&p.formulaInputs?.length?'<details><summary>נתוני החישוב והמקור</summary>'+p.formulaInputs.map(x=>small(esc(x.title+": "+x.value+" מ״ר · ")+ext(x.url,x.source||"מסמך המקור")+" · "+esc(dt(x.asof)))).join("")+'</details>':"")+
      "</div>"
    );
  }
  function catalog(e) {
    e = [...e, ...sums(e)];
    const controls = ["all", ...gradeKeys]
      .map((g) =>
        btn(
          "filter",
          (g === "all" ? L(g) : tag(g)) +
            " " +
            (g === "all"
              ? e.length
              : e.filter(
                  (r) => (r.derived ? "calculated" : C.grade(r.payload)) === g,
                ).length),
          g === "all" ? "chosen" : "",
          g,
        ),
      )
      .join("");
    return (
      '<div class="er legend">' +
      controls +
      '</div><div id="facts">' +
      (e.map((r) => factLine(r)).join("") || none()) +
      "</div>"
    );
  }
  function sources() {
    frame(
      L("evidence"),
      card(
        legend() +
          small(
            t(
              "ירוק מסמן נתון שנבדק מול מקור. כחול מסמן חישוב ותלוי באיכות הקלט. צהוב מסמן הערכה. כתום דורש בירור ואדום מציין מידע חסר.",
              "Green indicates documented facts. Blue is calculated from inputs. Yellow is estimated. Orange needs checking. Red is missing.",
              "Πράσινο για έλεγχο πηγής, μπλε για υπολογισμό, κίτρινο για εκτίμηση, πορτοκαλί για έλεγχο και κόκκινο για ελλείψεις.",
            ),
          ) +
          btn("check", L("check")) +
          catalog(rows("evidence")),
      ) +
        card(
          head(L("scenario")) +
            (rows("scenario")
              .map((r) => line(r, tag("calculated") + " " + tag("estimate")))
              .join("") || none()),
        ),
    );
  }
  const latest = (a) =>
    rows("research")
      .filter((x) => x.asset_id === a.id)
      .sort(
        (x, y) =>
          Number(y.payload.revision) - Number(x.payload.revision) ||
          y.created_at.localeCompare(x.created_at) ||
          Number(x.payload.state === "queued") -
            Number(y.payload.state === "queued"),
      )[0];
  const locationKey = (p) =>
    JSON.stringify(
      ["market", "city", "street", "house", "block", "parcel"].map(
        (k) => p[k] || "",
      ),
    );
  const statesText = () => ({
    queued: t("ממתין להרצת בדיקה", "Waiting for lookup", "Αναμονή"),
    review: t(
      "תוצאות לפי נקודה במפה. יש לבדוק את תחולת התוכניות ומסמכי הוועדה.",
      "Point matches only. Verify applicability and committee documents.",
      "Αποτελέσματα σημείου. Απαιτείται έλεγχος εγγράφων.",
    ),
    unavailable: t(
      "שירות המפות לא השיב. אפשר לנסות שוב.",
      "Map service unavailable. Retry.",
      "Μη διαθέσιμη υπηρεσία.",
    ),
    address: t(
      "נדרשים גוש וחלקה או זיהוי חד משמעי של רחוב, מספר ועיר.",
      "Enter a block and parcel or exact street, house number and city.",
      "Δώστε ακριβή διεύθυνση ή κτηματολογικά στοιχεία.",
    ),
    conflict: t(
      "סתירה בין פרטי המיקום. יש לבדוק את הזיהוי.",
      "Conflicting location details",
      "Ασυμφωνία θέσης",
    ),
    ambiguous: t(
      "החלקה לא זוהתה באופן חד משמעי.",
      "Parcel not uniquely identified",
      "Ασαφής ταυτοποίηση",
    ),
    stale: t("כרטיס הנכס השתנה. יש לרענן ולבדוק מחדש.","Property changed. Reload and retry.","Ανανέωση και επανάληψη."),
    foreign: t(
      "מחוץ לישראל נדרש מקור מקומי.",
      "Local sources required outside Israel",
      "Απαιτούνται τοπικές πηγές",
    ),
  });
  function researchCard(p, d, id, ref = codeOf(find(id))) {
    const c = d.cad,
      missing = [
        "block",
        "parcel",
        "planRef",
        "usage",
        "capacity",
        "permitRef",
        ...D.stages,
      ].filter((k) => !p[k] || p[k] === "unknown");
    const list = Array.isArray(d.entries) ? d.entries : [];
    const manual = [
      "type",
      "subtype",
      "block",
      "parcel",
      "planRef",
      "planStage",
      "permitRef",
      "permitStage",
      "usage",
      "capacity",
      "buildStage",
      "occupancy",
      "formStage",
    ].filter((k) => p[k] && p[k] !== "unknown");
    return card(
      head(
        join([L("research"), ref]),
        id && edit()
          ? btn(
              "rerun",
              ic("refresh-cw") + t("בדיקה חוזרת", "Run again", "Επανάληψη"),
              "btn",
              id,
            )
          : "",
      ) +
        '<div id="researchState">' +
        row(
          tag(c ? "pending" : "missing") +
            esc(dt(d.date)) +
            esc(statesText()[d.state] || ""),
        ) +
        "</div>" +
        (c
          ? row(
              "<strong>" +
                esc(
                  join([
                    L("block") + " " + c.block,
                    L("parcel") + " " + c.parcel,
                    c.suffix && "(" + c.suffix + ")",
                    c.city,
                    c.area && c.area + " m²",
                    c.status,
                    dt(c.updated),
                    d.authority,
                  ]),
                ) +
                "</strong>",
            ) +
            small(
              c.byId
                ? t("לפי גוש וחלקה", "By cadastral ID", "Με κωδικό")
                : t(
                    "זיהוי כתובת משוער באמצעות Esri",
                    "Estimated address via Esri",
                    "Γεωεντοπισμός Esri",
                  ),
            )
          : "") +
        (d.issues?.length
          ? note(esc(L("missing") + " · " + d.issues.map(L).join(", ")))
          : "") +
        (list.length
          ? "<details open><summary>" +
            t(
              "תוכניות בחפיפה לנקודה",
              "Plans intersecting the point",
              "Σχέδια στο σημείο",
            ) +
            " · " +
            list.length +
            "</summary>" +
            list
              .map(
                (x) =>
                  '<div class="subrow">' +
                  row(ext(x.url, x.number) + esc(x.name)) +
                  small(
                    esc(
                      join([
                        x.special && "77/78",
                        x.status,
                        ...new Set(x.uses || []),
                        x.updated &&
                        Number.isFinite(+x.updated) &&
                        Math.abs(+x.updated) < 8e15
                          ? dt(new Date(+x.updated).toISOString())
                          : "",
                      ]),
                    ),
                  ) +
                  "</div>",
              )
              .join("") +
            "</details>"
          : "") +
        (!id && manual.length
          ? head(
              t(
                "נתוני כרטיס לבדיקה",
                "Unverified card fields",
                "Στοιχεία προς έλεγχο",
              ),
            ) +
            small(
              manual
                .map(
                  (k) =>
                    esc(L(k)) +
                    " · " +
                    esc(D.groups[k] || k === "subtype" ? L(p[k]) : p[k]),
                )
                .join("  |  "),
            )
          : "") +
        (missing.length
          ? small(esc(L("missing") + " · " + missing.map(L).join(" · ")))
          : "") +
        (p.market === "IL"
          ? row(
              ext(
                "https://www.gov.il/apps/mapi/parcel_address/parcel_address.html",
                "מפ״י",
              ) +
                ext(R.parcels, "קדסטר · מפ״י באמצעות Systematics") +
                ext(R.plans + "Xplan/MapServer", "Xplan") +
                ext("https://mavat.iplan.gov.il/", "מבא״ת") +
                ext("https://www.govmap.gov.il/", "GovMap"),
            )
          : "") +
        small(
          t(
            "איתור ראשוני בלבד. יתרת זכויות, היתר חתום וטופס 4 מחייבים בדיקת מסמכים. היעדר תוצאה אינו מעיד על היעדר זכויות.",
            "Preliminary only. Review signed permits, plans, unused rights and occupancy documents. Missing results do not rule out rights.",
            "Ελέγξτε άδειες, υπόλοιπο δόμησης και πιστοποιητικά. Η έρευνα είναι ενδεικτική.",
          ),
        ),
    );
  }
  async function runResearch(a, auto = false, initial = false) {
    if (!a || !edit() || find(a.id)?.rev !== a.rev) return;
    const status = $("researchState");
    if (status)
      status.textContent = t(
        "הנכס שמור. בודקים מפות ותוכניות…",
        "Saved. Checking maps and plans…",
        "Αποθηκεύτηκε. Έλεγχος χαρτών…",
      );
    const out = await R.saved(a).catch(()=>({state:"unavailable",entries:[],issues:["maps"]}));
    if (locked || find(a.id)?.rev!==a.rev) return;
    if (locked) return;
    try {
      if(out.state==="stale"){
        if(status)status.textContent="כרטיס הנכס השתנה. יש לרענן ולבדוק מחדש.";
        return;
      }
      await save(
        "research",
        a.title,
        { ...out, date: C.today(), revision: a.rev },
        a.id,
      );
      if(initial && out.state==="review" && a.payload.block && a.payload.parcel)await window.EstateAuthorities?.intake(sb,a,out,admin());
      if (!initial && (!dirty||!root.querySelector(".rn-form[data-dirty=yes]")) && segment === "open" && focus === a.id) go("open", a.id, true);
    } catch {
      if (status)
        status.textContent = t(
          "הנכס נשמר. יש לבדוק את שמירת תוצאות הבדיקה ולנסות שוב",
          "Property saved. Check lookup results and retry.",
          "Αποθηκεύτηκε. Ελέγξτε την έρευνα.",
        );
      toast(savingError());
    }
  }
  function related(r) {
    const p = r.payload;
    if (r.kind === "asset") {
      const logs = referrals(r.id),
        versions = rows("research").filter(
          (x) =>
            x.asset_id === r.id &&
            x.payload.state !== "queued" &&
            x.id !== latest(r)?.id,
        );
      return (
        '<div id="estate-trace"></div>' +
        gallery(r.id, p, "mini") +
        surveyCard(p, facts(r.id), latest(r)?.payload, r.id) +
        researchCard(p, latest(r)?.payload || { state: "queued" }, r.id) +
        (versions.length
          ? "<details><summary>" +
            L("research") +
            " · " +
            versions.length +
            "</summary>" +
            versions
              .map(
                (x) =>
                  small(dt(x.created_at)) +
                  researchCard(x.payload.intake || p, x.payload),
              )
              .join("") +
            "</details>"
          : "") +
        card(
          head(L("report"), btn("preview", L("draft"), "btn", r.id)) +
            rows("report")
              .filter((x) => x.asset_id === r.id)
              .map((x) => line(x, dt(x.created_at)))
              .join(""),
        ) +
        (logs.length
          ? card(
              head(L("referral")) +
                logs
                  .map((x) =>
                    row(
                      small(dt(x.payload.refDate || x.created_at)) +
                        sourceLink(x.payload),
                    ),
                  )
                  .join(""),
            )
          : "") +
        activityList(
          rows("activity").filter((x) => x.asset_id === r.id),
          true,
        )
      );
    }
    if (r.kind === "agent")
      return card(
        head(L("asset") + " · " + linksFor(r.id).length) +
          (linksFor(r.id)
            .map((x) =>
              line(
                x,
                join([x.payload.agentId !== r.id && L("referral"), desc(x)]),
              ),
            )
            .join("") || none()),
      );
    if (r.kind !== "investor") return "";
    const logs = historyFor(r.id),
      sent = [
        ...new Set(
          logs
            .filter((x) => x.payload.event === "delivery")
            .map((x) => x.asset_id),
        ),
      ]
        .map(find)
        .filter(Boolean);
    return (
      row(
        btn("match", ic("match") + L("match"), "primary", r.id) +
          (edit() ? btn("log", ic("plus") + L("activity"), "btn", r.id) : ""),
      ) +
      card(
        head(L("sent") + " · " + sent.length) +
          (sent
            .map((x) =>
              line(
                x,
                dt(
                  logs.find(
                    (l) =>
                      l.asset_id === x.id && l.payload.event === "delivery",
                  ).payload.date,
                ),
              ),
            )
            .join("") || none()),
      ) +
      activityList(logs, false) +
      graph(r.id)
    );
  }
  function activityList(logs, asset) {
    if (!logs.length && asset) return "";
    return card(
      head(L("activity")) +
        (logs
          .map((x) => {
            const p = x.payload,
              link = find(asset ? p.investorId : x.asset_id);
            return (
              '<div class="subrow">' +
              row(
                "<b>" +
                  esc(
                    join([
                      dt(p.date),
                      p.time,
                      L(p.event),
                      L(p.channel || p.direction),
                    ]),
                  ) +
                  "</b>" +
                  (link ? btn("open", esc(named(link)), "btn", link.id) : ""),
              ) +
              '<span class="value">' +
              esc(p.notes) +
              "</span></div>"
            );
          })
          .join("") || none()),
    );
  }
  function logForm(key) {
    const [id, aid] = key.split("|"),
      i = find(id);
    if (i?.kind !== "investor") return home();
    frame(
      i.title,
      '<form class="card stack" id="record">' +
        head(L("activity")) +
        cols(
          select("event", D.groups.event, aid ? "delivery" : "call") +
            select("direction", D.groups.direction, "outgoing") +
            field("date", C.today(), "date", true) +
            field(
              "time",
              new Date().toTimeString().slice(0, 5),
              "time",
              false,
              t("שעה מקומית", "Local time", "Τοπική ώρα"),
            ) +
            select("asset_id", ["", ...rows("asset").map((a) => a.id)], aid) +
            select("channel", D.groups.channel),
        ) +
        field(
          "notes",
          "",
          "area",
          true,
          t("תוכן השיחה או ההודעה", "Conversation or message", "Περιεχόμενο"),
        ) +
        field(
          "confirmed",
          false,
          "check",
          false,
          t(
            "אני מאשר שהנכס כבר נשלח לרוכש. התיעוד אינו שולח הודעה.",
            "I already sent this property. Logging sends no message.",
            "Το ακίνητο έχει σταλεί. Η καταγραφή δεν στέλνει μήνυμα.",
          ),
        ) +
        submit() +
        "</form>",
    );
    $("f_date").max = C.today();
    function sync() {
      const sent = $("event").value === "delivery";
      $("direction").parentElement.hidden = sent;
      $("asset_id").required = sent;
      $("channel").parentElement.hidden = $(
        "f_confirmed",
      ).parentElement.hidden = !sent;
      $("f_confirmed").required = sent;
    }
    $("event").onchange = sync;
    sync();
    $("record").onsubmit = (e) => {
      e.preventDefault();
      const p = Object.fromEntries(new FormData(e.target)),
        asset = p.asset_id;
      delete p.asset_id;
      p.investorId = id;
      if (p.event === "delivery") {
        p.confirmed = !!p.confirmed;
        p.direction = "outgoing";
      } else {
        delete p.channel;
        delete p.confirmed;
      }
      if (!p.notes.trim()) return toast(L("notes"));
      operate(async () => {
        await save("activity", p.notes.trim().slice(0, 150), p, asset);
        go("open", id, true);
      });
    };
  }
  function graph(id) {
    const pairs = matches().filter(
      ([a, i]) => !id || id === a.id || id === i.id,
    );
    return card(
      head(L("match") + " · " + pairs.length) +
        '<div class="er"><input type="search" id="pairQuery" placeholder="' +
        L("asset") +
        " · " +
        L("investor") +
        '"><select id="sentFilter">' +
        options(["sent", "unsent"], "", L("all")) +
        "</select></div>" +
        (pairs
          .map(([a, i]) => {
            const sent = historyFor(i.id).find(
              (x) => x.asset_id === a.id && x.payload.event === "delivery",
            );
            const node = (x, meta) =>
              btn(
                "open",
                ic(x.kind) + "<b>" + esc(named(x)) + "</b>" + small(meta),
                "node",
                x.id,
              );
            return (
              '<div class="pair" data-sent="' +
              (sent ? "sent" : "unsent") +
              '" data-pair="' +
              a.id +
              "|" +
              i.id +
              '">' +
              node(
                i,
                join([
                  esc(i.payload.areas),
                  cash(i.payload.budget, i.payload.currency),
                ]),
              ) +
              '<div class="connect">' +
              ic("match") +
              "<span>" +
              esc(join([L(a.payload.type), L(a.payload.deal)])) +
              "</span>" +
              small(
                L(sent ? "sent" : "unsent") + " " + dt(sent?.payload.date),
              ) +
              (edit()
                ? btn("log", L("delivery"), "btn", i.id + "|" + a.id)
                : "") +
              "</div>" +
              node(
                a,
                join([
                  esc(a.payload.city),
                  cash(
                    a.payload.deal === "lease"
                      ? a.payload.rent
                      : a.payload.price,
                    a.payload.currency,
                  ),
                ]),
              ) +
              "</div>"
            );
          })
          .join("") || none()),
    );
  }
  root.addEventListener("input", (e) => {
    if (!["pairQuery", "sentFilter"].includes(e.target.id)) return;
    const q = D.query($("pairQuery").value),
      sent = $("sentFilter").value;
    for (const el of root.querySelectorAll(".pair")) {
      const [a, i] = el.dataset.pair.split("|").map(find);
      el.hidden =
        (!!sent && el.dataset.sent !== sent) ||
        !q(a, searchText(a) + " " + searchText(i));
    }
  });
  function matchPage(id) {
    frame(
      L("match"),
      note(
        t(
          "התאמה ראשונית לפי מדינה, מטבע, אזור, סיווג, מבנה עסקה, תקציב ודרישות כמותיות. יש לבדוק את ההערות לפני פנייה.",
          "Preliminary criteria matches. Review free text before contact.",
          "Αρχική αντιστοίχιση. Ελέγξτε τις σημειώσεις.",
        ),
      ) +
        row(
          btn("asset", L("asset")) +
            btn("investor", L("investor")) +
            (id ? btn("match", L("all")) : ""),
        ) +
        graph(id),
    );
  }

  let reportFieldCache={};
  async function loadReportFields(a) {
    if(!admin()||!a?.id)return {fieldSources:{},fieldDecisions:[]};
    const [fields,decisions]=await Promise.allSettled([
      sb.from("estate_deal_files").select("inventory,field_sources").eq("asset_id",a.id).maybeSingle(),
      fetch('/api/estate/'+encodeURIComponent(a.id)+'/field-conflicts',{credentials:'same-origin',cache:'no-store'}).then(r=>r.ok?r.json():null)
    ]);
    const raw=fields.status==='fulfilled'&&!fields.value.error?fields.value.data:{};
    const d=decisions.status==='fulfilled'?decisions.value:null;
    const verified=d?.assetId===a.id&&Array.isArray(d.groups)?d.groups.filter(g=>g.status==='resolved'&&g.decision?.evidenceHash===g.evidenceHash&&g.observations.some(x=>x.id===g.decision.observationId)):[];
    return {fieldSources:window.MatrixProvenance.fieldEvidence(raw||{},a.payload),fieldDecisions:verified.map(g=>({key:g.key,label:g.label,value:g.decision.value,approvedAt:g.decision.approvedAt,grade:'owner_approved_assumption',evidenceHash:g.evidenceHash,observations:g.observations.map(x=>({value:x.value,source:x.source,name:x.name,ref:x.ref,date:x.sourceDate||x.modified,url:window.MatrixProvenance.direct(x.url),version:x.version}))}))};
  }
  function reportData(a, evidence={}) {
    const ev = facts(a.id).sort((a, b) => a.title.localeCompare(b.title, "he"));
    return {
      asset: {
        title: a.title,
        reference_code: a.reference_code,
        payload: Object.fromEntries(
          [
            "photo",
            "credit",
            "secondPhoto",
            "secondCredit",
            "market",
            "city",
            "type",
            "subtype",
            "block",
            "parcel",
            "buildingFile",
            "planStage",
            "permitStage",
            "buildStage",
            "occupancy",
            "formStage",
            "planRef",
            "permitRef",
            "usage",
            "capacity",
            "asof",
          ]
            .map((k) => [k, a.payload[k]])
            .filter(([, v]) => v !== undefined),
        ),
      },
      fieldSources:evidence.fieldSources||{},
      fieldDecisions:evidence.fieldDecisions||[],
      visualIds: visualsFor(a.id).map((x) => x.id),
      lookup: latest(a)?.payload,
      rows: ev.map((r) => ({
        title: r.title,
        payload: r.payload,
        updated_at: r.updated_at,
      })),
      date: C.today(),
      final:
        C.ready(ev) &&
        !!a.payload.capacity &&
        !!a.payload.usage &&
        !!a.payload.block &&
        !!a.payload.parcel &&
        D.stages.every((k) => a.payload[k] && a.payload[k] !== "unknown"),
    };
  }
  function report(data, id, archived) {
    const a = data.asset,
      p = a.payload,
      ev = data.rows;
    const fieldSources=data.fieldSources||{};
    let control = row(
      btn(
        "print",
        ic("printer") + t("הדפסה או PDF", "Print or PDF", "Εκτύπωση ή PDF"),
        "primary",
      ) +
        (admin() && !archived
          ? btn(
              "snapshot",
              t("שמירת גרסה", "Save snapshot", "Αποθήκευση έκδοσης"),
              "btn",
              id,
            )
          : "") +
        btn("open", L("back"), "btn", id),
    );
    let cls =
      archived && data.final
        ? t(
            "גרסה שמורה · ממצאים מאומתים",
            "Saved · verified findings",
            "Έκδοση με ελεγμένα στοιχεία",
          )
        : L("draft");
    const pics = cols(
      (photo(p)
        ? "<div>" + photo(p) + small(imageCredit(p.credit)) + "</div>"
        : "") +
        (p.secondPhoto
          ? "<div>" +
            photo({ photo: p.secondPhoto }) +
            small(esc(p.secondCredit)) +
            "</div>"
          : ""),
    );
    const basics =
      '<div class="er spread"><img class="reportlogo" src="assets/matrix-brand.webp?v=20261224" alt="MATRIX, Powered by BSD"><div><b class="gold">' +
      L("report") +
      "</b>" +
      small(cls + " · " + dt(data.date)) +
      "</div></div>" +
      pics;
    const first = ev
      .filter(
        (r) =>
          C.grade(r.payload) !== "verified" &&
          (!data.lookup || !Object.hasOwn(technicalLabels, r.payload.metric)),
      )
      .map(
        (r) =>
          row(factStatus(r) + "<b>" + esc(r.title) + "</b>") +
          small(esc(r.payload.notes || r.payload.value || "")),
      )
      .join("");
    const summary = ev
      .filter(
        (r) =>
          C.grade(r.payload) === "verified" &&
          (!r.payload.metric || r.payload.metric === "general"),
      )
      .slice(0, 4)
      .map(
        (r) =>
          '<div class="subrow">' +
          row(factStatus(r) + "<strong>" + esc(r.title) + "</strong>") +
          esc(r.payload.value) +
          "</div>",
      )
      .join("");
    const propertyFields=card(head("זיהוי תיק הבניין והרישוי")+[
      ["building_file","מספר תיק בניין",p.buildingFile],
      ["permit_application","מספר בקשה להיתר",p.permitRef],
      ["signed_permit","מספר היתר חתום",null]
    ].map(([key,label,cardValue])=>{
      const x=fieldSources[key];
      if(x?.grade==="verified"&&window.MatrixProvenance.direct(x.url))return row('<strong>'+esc(label+": "+x.value)+'</strong>'+ext(x.url,"מסמך מקור · "+x.source+(x.source_date?" · "+x.source_date:"")+(x.source_page?" · עמ׳ "+x.source_page:"")))+small(esc(x.status||""));
      if(x?.grade==="pending"&&x.status)return row("<strong>"+esc(label)+"</strong>"+small(esc(x.status+(x.status_asof?" · "+x.status_asof:""))));
      return row("<strong>"+esc(label)+"</strong>"+small(esc(cardValue?(key==="permit_application"?"מספר שנרשם בכרטיס, סוג המספר טרם אומת: ":"ערך שמור בכרטיס: ")+cardValue+" · חסר מסמך מקור ישיר":"חסר: "+label)));
    }).join(""));
    const cautions = note(
      t(
        "דוח בדיקה ראשונית המבוסס על הממצאים שתועדו בלבד. לפני עסקה יש להשלים בדיקה מקצועית עדכנית.",
        "Preliminary research covering recorded findings only. Obtain a current professional review before relying on it.",
        "Προκαταρκτική έκθεση. Απαιτείται επικαιροποιημένος επαγγελματικός έλεγχος.",
      ),
    );
    frame(
      L("report")+" · "+join([codeOf(find(id)), a.title]),
      control +
        basics +
        propertyFields +
        (data.fieldDecisions?.length?card(head("הנחות עבודה שאושרו על ידי ברוך")+small("הכרעה מבוססת על גרסאות המקורות המאומתות בעת שמירת הדוח; אינה היתר, שומה או אימות רשמי. בדוח כלכלי יש לאשר את ההנחה בנפרד.")+data.fieldDecisions.map(x=>row("<strong>"+esc(x.label+": "+x.value)+"</strong>"+small("הנחת עבודה בלבד · "+esc(dt(x.approvedAt))))+(x.observations||[]).map(o=>small(esc(o.value+" · "+[o.source,o.name,o.ref,o.date,o.version].filter(Boolean).join(" · "))+" "+(o.url?ext(o.url,"מסמך מקור"):""))).join("")).join("")):"") +
        (summary || small("אין ממצאים כלליים עם מסמך מקור מאומת")) +
        sums(ev)
          .map((x) => factLine(x, true))
          .join("") +
        (first
          ? head(t("להשלמת הבדיקה", "Open checks", "Εκκρεμότητες")) + first
          : "") +
        (data.lookup
          ? surveyCard(p, ev, data.lookup, null, codeOf(find(id))) +
            researchCard(p, data.lookup, null, codeOf(find(id)))
          : "") +
        cautions +
        '<section class="sources card">' +
        head(
          t(
            "מקורות מידע ובקרת אמינות",
            "Sources and reliability review",
            "Πηγές και αξιοπιστία",
          ),
        ) +
        small(esc(join([codeOf(find(id)), a.title])) + " · " + dt(data.date)) +
        legend() +
        ([
          ...ev.filter(
            (x) =>
              !data.lookup || !Object.hasOwn(technicalLabels, x.payload.metric),
          ),
          ...sums(ev),
        ]
          .map((r) => factLine(r, true))
          .join("") || small("חסרים ממצאים ומסמכי מקור בתיק הנכס")) +
        "</section>" +
        (data.visualIds?.length ? gallery(id, p, "print", data.visualIds) : ""),
    );
    loadGallery(id);
  }

  const finKeys = [
    "price",
    "rent",
    "costs",
    "expenses",
    "empty",
    "loan",
    "rate",
    "years",
  ];
  function calculate(f) {
    const x = Object.fromEntries(new FormData(f));
    const z = C.finance(x);
    for (const key of ["rate", "years"])
      f.elements[key].disabled = x.loan !== "" && Number(x.loan) === 0;
    for (const key of finKeys) {
      const el = f.elements[key],
        source = f.elements["ref_" + key],
        date = f.elements["asof_" + key];
      source.closest("details").querySelector("summary").innerHTML =
        tag(
          el.disabled
            ? "estimate"
            : el.value === ""
              ? "missing"
              : source.value.trim() || date.value
                ? "pending"
                : "estimate",
        ) +
        " " +
        L("source");
    }
    $("saveScenario") && ($("saveScenario").disabled = !z);
    const out = $("result");
    if (!z) {
      out.innerHTML = row(
        tag("missing") +
          small(
            t(
              "מלאו סכומים ותקופה תקינים. יש להזין אפס מפורש אם אין עלות או הלוואה.",
              "Provide valid inputs. Enter zero explicitly for no cost or loan.",
              "Συμπληρώστε τα στοιχεία. Για μηδενικά ποσά πληκτρολογήστε 0.",
            ),
          ),
      );
      return null;
    }
    out.innerHTML =
      row(tag("calculated") + tag("estimate")) +
      cols(
        Object.keys(z)
          .map(
            (k) =>
              '<div class="subrow">' +
              small(L(k)) +
              '<b class="summary">' +
              (["net", "gross"].includes(k)
                ? z[k].toFixed(2) + "%"
                : cash(z[k], x.currency)) +
              "</b></div>",
          )
          .join(""),
      );
    return x;
  }
  function calculator(id) {
    const record = find(id),
      scenario = record?.kind === "scenario",
      a = scenario ? find(record.asset_id) : record,
      p = record?.payload || {},
      initial = p.inputs || p;
    const options = rows("asset").map((x) => x.id);
    const fields = finKeys
      .map(
        (k) =>
          "<div>" +
          field(
            k,
            initial[k] ?? (k === "empty" ? 0 : ""),
            "number",
            false,
            L(k === "loan" ? "amount" : k),
          ) +
          "<details><summary>" +
          tag("estimate") +
          " " +
          L("source") +
          "</summary>" +
          field(
            "ref_" + k,
            initial["ref_" + k] ||
              (["price", "rent"].includes(k) && !scenario ? p.source : ""),
            "text",
            false,
            L("source"),
          ) +
          field(
            "asof_" + k,
            initial["asof_" + k] ||
              (["price", "rent"].includes(k) && !scenario ? p.asof : ""),
            "date",
            false,
            L("asof"),
          ) +
          "</details></div>",
      )
      .join("");
    const method = card(
      head(t("שיטת החישוב", "Calculation method", "Μέθοδος υπολογισμού")) +
        small(
          t(
            "ברוטו מניח 12 חודשי שכירות ומחולק במחיר הרכישה. התשואה התפעולית מתחשבת בחודשי ריקנות ובכל ההוצאות החודשיות, ומחולקת במחיר ובעלויות הרכישה. התזרים הוא הממוצע החודשי לאחר החזר ההלוואה ולפני מס.",
            "Gross yield uses twelve months of rent over price. Operating yield deducts vacancy and annual expenses over total cost. Cash flow is monthly after debt payments and before tax.",
            "Μικτή απόδοση με 12 μισθώματα προς την τιμή. Η λειτουργική απόδοση αφαιρεί κενές περιόδους και έξοδα και διαιρείται με το συνολικό κόστος. Η ροή είναι μετά τις δόσεις και προ φόρων.",
          ),
        ) +
        small(
          t(
            "לוח שפיצר בריבית שנתית נומינלית קבועה, החזר בסוף חודש ללא הצמדה. הוצאות נוספות נכללות רק אם הוזנו.",
            "Fixed nominal annual interest, end of month payments, no indexation. Include additional costs manually.",
            "Σταθερό επιτόκιο, πληρωμές στο τέλος κάθε μήνα, χωρίς τιμαριθμική αναπροσαρμογή.",
          ),
        ) +
        row(
          ext(
            "https://support.microsoft.com/en-gb/excel/functions/pmt-function",
            "Microsoft PMT",
          ) +
            ext(
              "https://www.westpac.com.au/content/dam/public/wbc/documents/pdf/pb/home-loans/Property_Investors_Guide.pdf#page=11",
              "Westpac · 11",
            ),
        ),
    );
    const formHTML =
      '<form id="finance" class="card stack">' +
      cols(
        select("asset_id", ["", ...options], a?.id) +
          select(
            "currency",
            ["ILS", "EUR", "USD", "GBP"],
            initial.currency || "ILS",
          ),
      ) +
      note(
        t(
          "סימולציה בלבד. סכומים באותו מטבע. תיעוד המקור מתחת לכל שדה. אין המרת מטבע.",
          "Simulation only. Use one currency and record each source. No currency conversion.",
          "Προσομοίωση σε ένα νόμισμα. Καταγράψτε τις πηγές. Χωρίς μετατροπή.",
        ),
      ) +
      cols(fields) +
      '<div id="result" aria-live="polite"></div>' +
      field(
        "scenarioTitle",
        scenario ? named(record) : named(a),
        "text",
        true,
      ) +
      (edit()
        ? '<button id="saveScenario" class="primary" type="submit">' +
          t("שמירת תרחיש חדש", "Save new scenario", "Νέο σενάριο") +
          "</button>"
        : "") +
      "</form>";
    frame(
      L(segment === "loan" ? "loan" : "finance"),
      formHTML +
        row(
          btn("compare", L("compare")) +
            btn(
              "print",
              ic("printer") +
                t("הדפסת סימולציה", "Print scenario", "Εκτύπωση σεναρίου"),
            ),
        ) +
        method,
    );
    const f = $("finance");
    calculate(f);
    f.oninput = (e) => {
      let k = e.target.name;
      if (finKeys.includes(k)) {
        f.elements["ref_" + k].value = "";
        f.elements["asof_" + k].value = "";
      }
      if (k === "currency") {
        for (let key of finKeys) {
          if (!["years", "rate", "empty"].includes(key)) {
            f.elements[key].value = "";
            f.elements["ref_" + key].value = "";
            f.elements["asof_" + key].value = "";
          }
        }
      }
      if (k !== "asset_id") calculate(f);
    };
    f.elements.asset_id.onchange = () => {
      if (!go("finance", f.elements.asset_id.value))
        f.elements.asset_id.value = a?.id || "";
    };
    f.onsubmit = (e) => {
      e.preventDefault();
      if (!edit()) return;
      operate(async () => {
        const x = calculate(f);
        if (!x) return;
        const s = await save(
          "scenario",
          x.scenarioTitle,
          { inputs: x, model: 1, results: C.finance(x) },
          x.asset_id,
        );
        go("compare", s.id, true);
      });
    };
  }
  function compare(id) {
    let all = rows("scenario"),
      list = all
        .map((r) =>
          line(r, dt(r.created_at) + " · " + esc(r.payload.inputs?.currency)),
        )
        .join("");
    const picker = (n) =>
      '<select aria-label="' +
      n +
      '" id="sel' +
      n +
      '">' +
      all
        .map(
          (r, i) =>
            '<option value="' +
            esc(r.id) +
            '" ' +
            (i === n ? "selected" : "") +
            ">" +
            esc(r.title) +
            " · " +
            dt(r.created_at) +
            " · " +
            r.id.slice(0, 5) +
            "</option>",
        )
        .join("") +
      "</select>";
    frame(
      L("compare"),
      row(btn("finance", ic("plus") + L("finance"), "primary")) +
        (all.length > 1
          ? card(cols(picker(0) + picker(1)) + '<div id="pairs"></div>')
          : note(
              t(
                "שמרו שני תרחישים במחשבון כדי להשוות ביניהם.",
                "Save two calculator scenarios to compare.",
                "Αποθηκεύστε δύο σενάρια για σύγκριση.",
              ),
            )) +
        card(list || none()),
    );
    if (all.length < 2) return;
    function paint() {
      const ids = [$("sel0").value, $("sel1").value],
        x = ids.map((n) => find(n).payload.inputs),
        c = x[0].currency;
      if (ids[0] === ids[1] || c !== x[1].currency) {
        $("pairs").innerHTML = note(
          t(
            "בחרו שני תרחישים שונים באותו מטבע.",
            "Choose different scenarios in the same currency.",
            "Επιλέξτε διαφορετικά σενάρια στο ίδιο νόμισμα.",
          ),
        );
        return;
      }
      const z = x.map(C.finance);
      $("pairs").innerHTML = z.every(Boolean)
        ? row(tag("calculated") + tag("estimate")) +
          Object.keys(z[0])
            .map(
              (k) =>
                '<div class="subrow">' +
                small(L(k)) +
                cols(
                  z
                    .map(
                      (v) =>
                        "<b>" +
                        (["gross", "net"].includes(k)
                          ? v[k].toFixed(2) + "%"
                          : cash(v[k], c)) +
                        "</b>",
                    )
                    .join(""),
                ) +
                "</div>",
            )
            .join("")
        : tag("missing");
    }
    $("sel0").onchange = $("sel1").onchange = paint;
    paint();
  }
  async function access() {
    if (!admin()) return;
    const users = check(
        await sb
          .from("profiles")
          .select("id,full_name,role,status")
          .eq("status", "active")
          .order("full_name"),
      ),
      team = check(await sb.from("estate_team").select("*"));
    if (segment !== "access" || locked) return;
    frame(
      L("access"),
      note(
        t(
          "הרשאות לצוות פנימי בלבד. צפייה חושפת את כל רשומות הנדל״ן, כולל פרטי קשר. עריכה מאפשרת גם הוספה ושינוי. אימות וניהול הגישה נשארים בידי המנהל.",
          "Internal staff only. Viewers can see all real estate records including contacts. Editors can add and update. Verification and access control are admin only.",
          "Εσωτερική χρήση. Η προβολή περιλαμβάνει όλες τις εγγραφές και τις επαφές. Μόνο ο διαχειριστής επαληθεύει και εκχωρεί πρόσβαση.",
        ),
      ) +
        card(
          users
            .map(
              (u) =>
                '<div class="er spread subrow"><b>' +
                esc(u.full_name || u.id.slice(0, 8)) +
                "</b>" +
                (u.role === "admin"
                  ? L("admin")
                  : row(
                      select(
                        "level",
                        ["none", "read", "edit"],
                        team.find((x) => x.member === u.id)?.level || "none",
                        L("access"),
                        "level" + u.id,
                      ) + btn("grant", L("save"), "btn", u.id),
                    )) +
                "</div>",
            )
            .join(""),
        ),
    );
  }
  async function grant(id) {
    if (!admin()) return;
    let level = $("level" + id).value;
    if (
      !confirm(
        t(
          "לאשר את שינוי ההרשאה לצוות הנדל״ן?",
          "Confirm staff permission change?",
          "Επιβεβαίωση αλλαγής πρόσβασης;",
        ),
      )
    )
      return;
    const q = sb.from("estate_team");
    if (level === "none") check(await q.delete().eq("member", id));
    else if (check(await q.select("member").eq("member", id).maybeSingle()))
      check(
        await sb
          .from("estate_team")
          .update({ level })
          .eq("member", id)
          .select()
          .single(),
      );
    else
      check(
        await sb
          .from("estate_team")
          .insert({ member: id, level })
          .select()
          .single(),
      );
    dirty = false;
    await access();
    toast(t("ההרשאה עודכנה", "Permission updated", "Ενημερώθηκε"));
  }
  function leave() {
    return (
      !dirty ||
      confirm(
        t(
          "השינויים טרם נשמרו. לצאת מהטופס?",
          "Discard unsaved changes?",
          "Απόρριψη αλλαγών;",
        ),
      )
    );
  }
  // Standalone management stays inside the shared Connect360 visual shell.
  function matrixAdmin(tab) {
    if (!admin()) { go("home", "", true); return; }
    const titles={assets:L("asset"),brokers:L("agent"),users:t("משתמשים והרשאות","Users and permissions","Χρήστες και δικαιώματα"),audit:t("היסטוריית משתמשים","User history","Ιστορικό χρηστών"),migration:t("אימות העברה","Migration verification","Έλεγχος μεταφοράς")};
    if (!Object.hasOwn(titles,tab)) tab="users";
    segment=tab==="brokers"?"agent":tab==="assets"?"asset":"access";
    frame(titles[tab], '<div id="matrixAdminPanel" class="stack"></div>');
    const host=$("matrixAdminPanel");
    window.MatrixAdmin.mount(host,tab,{
      navigate(next){ if(leave()){dirty=false;matrixAdmin(next)} },
      saved(){dirty=false},
      user:profile
    }).catch(()=>{if(host.isConnected)host.textContent=savingError()});
  }
  function go(k, id = "", force = false) {
    if (locked || (!force && !leave())) return false;
    dirty = false;
    segment = k;
    focus = id;
    const r = id && find(id);
    if (k === "gallery") {
      if (r?.kind === "asset") {
        frame(
          named(r),
          row(
            btn("open", L("back"), "btn", id) +
              btn("preview", L("report"), "primary", id),
          ) + gallery(id, r.payload, "full"),
        );
        loadGallery(id);
      } else list("gallery");
      return true;
    }
    if (k === "addVisual" && edit() && r?.kind === "asset") {
      addVisual(r);
      return true;
    }
    if (k === "agent" || k === "broker" || r?.kind === "agent") {
      matrixAdmin("brokers");
      return true;
    }
    if (k === "zeroReports") {
      if (!admin()||r?.kind!=="asset"||r.archived) {if(!locked)frame(L("zero"),card("הנכס אינו פעיל או שאין הרשאה לדוחותיו."));return false;}
      frame(L("zero")+" · "+named(r), '<div id="matrixZeroPanel" class="stack"></div>');
      const host=$("matrixZeroPanel");
      const openIfAvailable=async()=>{
        if(!await zeroCardAvailable(r.id)){if(host.isConnected)host.textContent="אין דוחות שמורים בנכס. המחולל זמין בתפריט.";return}
        const mod=await import("./matrix-zero.js");
        if(host.isConnected&&segment==="zeroReports"&&focus===r.id)
          return mod.mount(host,r.id,{initialReports:true,fixedAsset:r.id,dirty(v){if(host.isConnected)dirty=v},openAsset(a){if(a===r.id)go("open",r.id)}});
      };
      openIfAvailable().catch(()=>{if(host.isConnected)host.textContent="לא ניתן לטעון את דוחות הנכס";});
      return true;
    }
    if (k === "zero" && admin()) {
      frame(L("zero"), '<div id="matrixZeroPanel" class="stack"></div>');
      const host=$("matrixZeroPanel");
      import("./matrix-zero.js").then(mod=>mod.mount(host,id,{dirty(v){if(host.isConnected)dirty=v},openAsset(a){go("open",a)}})).catch(()=>{if(host.isConnected)host.textContent="לא ניתן לטעון את מחולל דוחות האפס";});
      return true;
    }
    if (k === "home") home();
    else if (k === "newHome" && edit()) form("asset", null, null, "IL", true);
    else if (k === "log" && edit()) logForm(id);
    else if (k === "access" && admin()) {
      matrixAdmin("users");
    } else if (k === "evidence") sources();
    else if (k === "match") matchPage(id);
    else if (k === "compare") compare(id);
    else if (k === "finance" || k === "loan") calculator(id);
    else if (k === "preview" && r?.kind === "asset") {
      frame(L("report"),card("טוען מסמכי מקור לתיק הנכס…"));
      const rev=r.rev;
      loadReportFields(r).then(fields=>{
        if(!locked&&segment==="preview"&&focus===id&&find(id)?.rev===rev){reportFieldCache={id,rev,fields};report(reportData(find(id),fields),id,false)}
      });
    }
    else if (k === "open" && r) {
      if (["research", "referral", "activity"].includes(r.kind)) {
        const item = find(r.payload.investorId || r.asset_id);
        if (item) detail(item);
        else home();
      } else if (r.kind === "report") report(r.payload, r.asset_id, true);
      else if (r.kind === "scenario") calculator(id);
      else detail(r);
    } else if (k.startsWith("add:") && edit()) form(k.slice(4), null, id);
    else if (k === "country" && edit()) form("asset", null, null, id);
    else if (k === "edit" && r && edit()) form(r.kind, r);
    else if (
      [
        "asset",
        "homes",
        "investor",
        "agent",
        "report",
        "world",
        "check",
        "plan",
        "task",
        "deals",
      ].includes(k)
    )
      list(k);
    else {
      segment = "home";
      home();
    }
    return true;
  }
  async function operate(fn) {
    if (busy || locked) return;
    busy = true;
    try {
      await fn();
    } catch (e) {
      toast(
        e.message === "broker"
          ? t(
              "הטלפון כבר שמור בכרטיס אחר. בחרו מתווך מהרשימה.",
              "Phone already registered. Select the broker.",
              "Επιλέξτε τον υπάρχοντα μεσίτη.",
            )
          : e.message === "image"
            ? t(
                "לא ניתן לשמור את התמונה. נסו קובץ קטן יותר.",
                "Try a smaller image",
                "Δοκιμάστε μικρότερη εικόνα",
              )
            : savingError(),
      );
    } finally {
      busy = false;
    }
  }
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (!b || locked) return;
    if (busy) {
      toast(
        t(
          "מתבצעת שמירה או בדיקת מפות. אפשר לחזור לקונקט 360 או להמתין לסיום.",
          "Saving or checking maps. Wait or return to Connect360.",
          "Αναμονή ή επιστροφή στο Connect360.",
        ),
      );
      return;
    }
    const k = b.dataset.act,
      id = b.dataset.id;
    if (k === "meetingSheet") {
      const r=find(id);
      if (r && ["asset","investor"].includes(r.kind)) window.BSDGlobalSearch.openMeeting({kind:"estate_"+r.kind,id:r.id,title:r.title});
      return;
    }
    if (k === "anonymous") {
      const a = find(id);
      try {
        window.EstateTools.report({ root, t, L, C, a, ev: facts(id), lang });
      } catch {
        toast(t("לא ניתן להפיק דוח אנונימי ללא קוד נכס פעיל ותקין.", "An anonymous report requires a valid active property reference.", "Απαιτείται έγκυρος κωδικός ενεργού ακινήτου."));
      }
      return;
    }
    if (k === "copyCode") {
      const code = codeOf(find(id));
      if (!code) return;
      navigator.clipboard?.writeText
        ? navigator.clipboard
            .writeText(code)
            .then(() =>
              toast(
                t(
                  "הועתק קוד בלבד",
                  "Only the code copied",
                  "Αντιγράφηκε ο κωδικός",
                ) +
                  " · " +
                  code,
              ),
            )
            .catch(() => prompt(L("asset"), code))
        : prompt(L("asset"), code);
      return;
    }
    if (k === "newMatrixBroker") {
      const holder=$("matrixQuickBrokerForm");
      if(!holder)return;
      const form=$("record");if(form?.contains(holder))form.after(holder);
      holder.replaceChildren();
      import("./matrix-forms.js").then(m=>m.brokerForm(holder,async saved=>{
        const cards=await directory(records);
        records=records.filter(x=>x.kind!=="agent").concat(cards);
        if(!$("agentId"))return;
        $("agentId").innerHTML=options(cards.filter(r=>r.payload.available).map(r=>r.id),saved.id,L("agent"),v=>named(find(v)));
        $("agentId").value=saved.id;
        $("agentId").dispatchEvent(new Event("change",{bubbles:true}));
      })).catch(e=>toast(e.message));
      return;
    }
    if (k === "reloadBrokers") {
      operate(async () => {
        const cards = await directory(records);
        if (locked || !$("agentId")) return;
        const current = $("agentId").value;
        records = records.filter((x) => x.kind !== "agent").concat(cards);
        $("agentId").innerHTML = options(
          cards
            .filter((r) => r.payload.available || r.id === current)
            .map((x) => x.id),
          current,
          L("agent"),
          (v) => named(find(v)),
        );
      });
      return;
    }
    if (k === "rerun" && edit()) {
      operate(() => runResearch(find(id)));
      return;
    }
    if (k === "menu") {
      root.classList.toggle("open");
      return;
    }
    if (k === "print") {
      const folded = [...root.querySelectorAll("details:not([open])")].filter(
        (el) =>
          el.querySelector("input[type=text]")?.value ||
          el.querySelector("input[type=date]")?.value,
      );
      folded.forEach((el) => (el.open = true));
      window.print();
      folded.forEach((el) => (el.open = false));
      return;
    }
    if (k === "filter") {
      for (const f of root.querySelectorAll("[data-group]"))
        f.hidden = id !== "all" && f.dataset.group !== id;
      for (const f of root.querySelectorAll("[data-act=filter]"))
        f.classList.toggle("chosen", b === f);
      return;
    }
    if (k === "sync") {
      if (leave())
        operate(async () => {
          await readAll();
          go("home", "", true);
        });
      return;
    }
    if (k === "snapshot" && admin()) {
      operate(async () => {
        const view=find(id);
        const fields=reportFieldCache.id===id&&reportFieldCache.rev===view.rev?reportFieldCache.fields:{};
        const snapshot = reportData(view,fields);
        await readAll();
        const current=find(id);
        const fresh=await loadReportFields(current);
        if (!current||JSON.stringify(snapshot) !== JSON.stringify(reportData(current,fresh))) {
          go("preview", id, true);
          toast(
            t(
              "המידע השתנה. בדקו שוב",
              "Data changed. Please review",
              "Τα δεδομένα άλλαξαν",
            ),
          );
          return;
        }
        const s = await save("report", snapshot.asset.title, snapshot, id);
        go("open", s.id, true);
      });
      return;
    }
    if (k === "grant") {
      operate(() => grant(id));
      return;
    }
    if (k === "backlist") go(id);
    else if (k === "cancel") go(find(focus) ? "open" : "home", focus);
    else go(k, id);
  });
  root.addEventListener("input", (e) => {
    if (
      e.target.closest("form") &&
      (e.target.name !== "asset_id" || e.target.closest("#record"))
    )
      dirty = true;
  });
  root.addEventListener("change", (e) => {
    if (e.target.id !== "lang") return;
    if (busy) {
      e.target.value = lang;
      return;
    }
    if (!leave()) {
      e.target.value = lang;
      return;
    }
    const next = e.target.value;
    setLanguage(next);
    sb.rpc("set_my_locale", { p_language: next, p_currency: null })
      .then(({ error }) => {
        if (error) {
          toast(savingError());
          return;
        }
        try {
          localStorage.setItem("bsd_ui_lang", next);
          document.documentElement.lang = next;
          document.documentElement.dir = next === "he" ? "rtl" : "ltr";
        } catch {}
      })
      .catch(() => toast(savingError()));
  });
  function setLanguage(next) {
    if (!["en", "el", "he"].includes(next) || locked) return;
    lang = next;
    go(segment, focus, true);
  }
  document.addEventListener("bsd:language-changed", (e) => {
    if (role && e.detail.lang !== lang && !dirty) setLanguage(e.detail.lang);
  });
  window.addEventListener("beforeunload", (e) => {
    if (dirty && !locked) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      root.classList.remove("open");
    }
  });
  try {
    profile = await requireAuth();
    if (!profile) return;
    if (
      profile.status !== "active" ||
      profile.must_change_password ||
      /type=(invite|recovery)/.test(location.hash)
    ) {
      location.replace("app.html" + location.hash);
      return;
    }
    lang = ["en", "el"].includes(profile.ui_language)
      ? profile.ui_language
      : "he";
    sb.auth.onAuthStateChange((event, s) => {
      if (event === "SIGNED_OUT" || (s?.user && s.user.id !== profile.id))
        deny();
    });
    await readAll();
    if (locked) return;
    const searchParams = new URLSearchParams(location.search);
    const requestRecord = searchParams.get("record");
    const requestAsset = searchParams.get("asset");
    const incoming =
      rows("asset").find(
        (x) =>
          x.reference_code && x.reference_code === requestAsset?.toUpperCase(),
      )?.id || requestAsset;
    const matrixTab=searchParams.get("matrixTab");
    if (admin() && ["assets","brokers","users","audit","migration"].includes(matrixTab)) matrixAdmin(matrixTab);
    else if (requestRecord && find(requestRecord)) go("open", requestRecord);
    else if (find(incoming)?.kind === "asset") go("open", incoming);
    else { go("home"); if(requestRecord) toast(t("הרשומה אינה זמינה או שההרשאה השתנתה","Record unavailable or access changed","Η εγγραφή δεν είναι διαθέσιμη")); }
    async function validate() {
      if (locked || document.hidden) return;
      try {
        const now = check(await sb.rpc("estate_access"));
        if (!now || role !== now) deny();
      } catch {
        deny();
      }
    }
    setInterval(validate, 60000);
    document.addEventListener("visibilitychange", validate);
    new MutationObserver(() => {
      if (document.getElementById("fpLockOverlay"))
        root.classList.remove("open");
    }).observe(document.body, { childList: true });
  } catch (e) {
    if (!locked)
      root.innerHTML =
        '<div class="center">' +
        note(savingError()) +
        '<a href="real-estate.html">' +
        t("ניסיון נוסף", "Retry", "Επανάληψη") +
        '</a><a href="app.html">' +
        L("business") +
        "</a></div>";
  }
})();
