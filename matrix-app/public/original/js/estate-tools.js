/* BSD Estate. Export only pixels painted from approved vocabulary and coarse bands. */
(function () {
  "use strict";
  // Explicit public vocabulary, independent of arbitrary card fields.
  const publicCodes = Object.freeze({
    type: "homeType land renewal retail industrial",
    deal: "full part partner combo lease longLease option rights shares swap",
    buildStage: "vacant existing demolition buildingNow complete",
    planStage: "noPlan prepare submitted deposit objections approved effective rejected",
    permitStage: "prePermit info applied conditions design fees issued rejected expired"
  });
  const publicSubtypes = Object.freeze({
    homeType: "flat garden penthouse duplex villa cottage building",
    land: "plot farm reserve tradeLot",
    renewal: "evacuation strengthen rebuild",
    retail: "hall shop office offices mall showroom clinic hotel restaurant warehouse",
    industrial: "factory workshop warehouse logistics"
  });
  const isPublicCode = code =>
    typeof code === "string" && code.length <= 14 &&
    /^RE[0-9]{4,12}$/.test(code) && code === code.trim();
  function anonymousData({ a, ev, t, L, C }) {
    if (!a || a.kind !== "asset" || a.archived !== false ||
        !a.payload || typeof a.payload !== "object" || Array.isArray(a.payload) ||
        !isPublicCode(a.reference_code))
      throw Error("Missing active property reference");
    const p = a.payload, code = a.reference_code;
    const allowed = (list, v) => typeof v === "string" &&
      typeof list === "string" && list.split(" ").includes(v);
    const safe = k => allowed(publicCodes[k], p[k]) ? L(p[k]) : null;
    const subtype = safe("type") &&
      allowed(publicSubtypes[p.type], p.subtype) ? L(p.subtype) : null;
    const number = k => {
      // Never expose estimates, pending, archived, foreign-asset, or conflicting
      // evidence. The value becomes a coarse band; source and metadata are never drawn.
      if (!Array.isArray(ev)) return null;
      const list = ev.filter(x => x && x.kind === "evidence" &&
        x.asset_id === a.id && x.archived === false &&
        x.payload && x.payload.metric === k).map(x => x.payload);
      if (list.length !== 1) return null;
      const item = list[0];
      if (!["string", "number"].includes(typeof item.value) ||
          typeof item.source !== "string" || typeof item.asof !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(item.asof) ||
          item.checked !== true || item.grade !== "verified" ||
          C.grade(item) !== "verified") return null;
      const raw = String(item.value).trim();
      if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(raw) || !(+raw > 0)) return null;
      return +raw;
    };
    const band = (k) => {
      const n = number(k);
      if (!n) return null;
      const thresholds = k.endsWith("Units")
        ? [10, 20, 50, 100, 250, 500]
        : [50, 100, 150, 250, 500, 1000, 1500, 2500, 5000, 10000, 25000, 50000];
      const b = thresholds.find((v) => n < v),
        low = thresholds.filter((v) => v <= n).pop(),
        fmt = (x) => x.toLocaleString("en-US");
      return !low
        ? t("פחות מ־", "Under ", "Κάτω από ") + fmt(b)
        : !b
          ? fmt(low) + "+"
          : fmt(low) + t(" עד ", " to ", " έως ") + fmt(b);
    };
    const sqm = t(" במ״ר", " (m²)", " (τ.μ.)");
    const metrics = [
      ["siteArea", t("שטח מגרש", "Site area", "Οικόπεδο") + sqm],
      ["currentUnits", t("דירות קיימות", "Existing homes", "Κατοικίες")],
      [
        "extraUnits",
        t(
          "תוספת דירות מבוקשת",
          "Extra homes requested",
          "Αιτούμενες κατοικίες",
        ),
      ],
      ["grossArea", t("ברוטו", "Gross area", "Μικτό εμβαδόν") + sqm],
      ["netArea", t("נטו", "Net area", "Καθαρό εμβαδόν") + sqm],
      [
        "mainArea",
        t(
          "תוספת עיקרית מבוקשת",
          "Added main area requested",
          "Πρόσθετοι χώροι",
        ) + sqm,
      ],
    ]
      .map(([k, l]) => [l, band(k)])
      .filter((x) => x[1])
      .slice(0, 3);
    const check = t("טעון בירור", "To be checked", "Προς έλεγχο");
    const study = p.offered !== true || p.deal === "study";
    const title = safe("type") || t("נכס נדל״ן", "Real estate", "Ακίνητο");
    const details = [
      [t("סוג הנכס", "Property type", "Κατηγορία"), subtype || title],
      [
        t("מבנה העסקה", "Transaction", "Συναλλαγή"),
        study
          ? t("בדיקה בלבד", "Research only", "Μόνο έρευνα")
          : safe("deal") || check,
      ],
      [
        t("מצב הבנייה", "Construction", "Κατασκευή"),
        safe("buildStage") || check,
      ],
      [t("מצב התוכנית", "Planning", "Πολεοδομία"), safe("planStage") || check],
      [
        t("שלב הרישוי שתועד", "Recorded permitting stage", "Στάδιο άδειας"),
        safe("permitStage") || check,
      ],
    ];
    return { code, title, metrics, details, study };
  }
  // A one-page image PDF has no DOM, original file, links, hidden text or browser headers.
  function exportPDF(cv) {
    const jpeg = Uint8Array.from(
      atob(cv.toDataURL("image/jpeg", 0.97).split(",")[1]),
      (c) => c.charCodeAt(0),
    );
    const parts = [],
      offset = [0];
    let n = 0;
    const put = (x) => {
      parts.push(x);
      n += x.length;
    };
    const obj = (i, body) => {
      offset.push(n);
      put(i + " 0 obj\n" + body + "\nendobj\n");
    };
    put("%PDF-1.4\n");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Count 1 /Kids [3 0 R] >>");
    obj(
      3,
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /I 5 0 R >> >> /Contents 4 0 R >>",
    );
    const stream = "q 595 0 0 842 0 0 cm /I Do Q\n";
    obj(
      4,
      "<< /Length " + stream.length + " >>\nstream\n" + stream + "endstream",
    );
    offset.push(n);
    put(
      "5 0 obj\n<< /Type /XObject /Subtype /Image /Width " +
        cv.width +
        " /Height " +
        cv.height +
        " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
        jpeg.length +
        " >>\nstream\n",
    );
    put(jpeg);
    put("\nendstream\nendobj\n");
    const index = n;
    put("xref\n0 6\n0000000000 65535 f \n");
    offset
      .slice(1)
      .forEach((v) => put(String(v).padStart(10, "0") + " 00000 n \n"));
    put(
      "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + index + "\n%%EOF\n",
    );
    return new Blob(parts, { type: "application/pdf" });
  }
  function report(args) {
    const { root, lang, t } = args;
    // Project once, before building a dialog or touching a canvas.
    const { code, title, metrics, details, study } = anonymousData(args);
    const dlg = document.createElement("dialog");
    dlg.className = "estateSheet anonSheet";
    dlg.innerHTML =
      '<div class="etBar"><b>' +
      t("תצוגה אנונימית", "Anonymous preview", "Ανώνυμη προεπισκόπηση") +
      '</b><a class="primary" download="' +
      code +
      '.pdf">' +
      t("הורדת PDF", "Download PDF", "Λήψη PDF") +
      '</a><button class="btn">' +
      t("סגירה", "Close", "Κλείσιμο") +
      "</button></div><canvas></canvas>";
    const cv = dlg.querySelector("canvas");
    cv.width = 2380;
    cv.height = 3368;
    const c = cv.getContext("2d"),
      rtl = lang === "he",
      green = "#09382f",
      dark = "#092d27",
      cream = "#fbfaf5",
      gold = "#eace8e",
      muted = "#41685e";
    c.scale(2, 2);
    c.direction = rtl ? "rtl" : "ltr";
    function rect(x, y, w, h, col) {
      c.fillStyle = col;
      c.fillRect(x, y, w, h);
    }
    function line(x, y, X, Y, col, w = 1) {
      c.strokeStyle = col;
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(X, Y);
      c.stroke();
    }
    function text(
      str,
      x,
      y,
      size,
      color,
      bold = false,
      align = "start",
      max = 1034,
    ) {
      c.font = (bold ? "bold " : "") + size + "px Arial, sans-serif";
      c.fillStyle = color;
      c.textAlign = align;
      c.fillText(str, x, y, max);
    }
    const start = rtl ? 1110 : 80,
      end = 1190 - start;
    rect(0, 0, 1190, 1684, cream);
    rect(0, 0, 1190, 360, dark);
    rect(0, 0, 1190, 9, gold);
    c.save();
    if (!rtl) {
      c.translate(1190, 0);
      c.scale(-1, 1);
    }
    for (let i = 0; i < 10; i++) {
      line(0, 250 + i * 17, 380, 95 + i * 17, "#1b4b41", 1.3);
      line(380, 95 + i * 17, 550, 154 + i * 17, "#1b4b41", 1.3);
    }
    for (let i = 0; i <= 10; i++)
      line(
        380 - i * 34,
        95 + i * 13.87,
        380 - i * 34,
        248 + i * 13.87,
        "#1b4b41",
        1,
      );
    c.restore();
    text(
      t("BSD  נדל״ן", "BSD  REAL ESTATE", "BSD  ΑΚΙΝΗΤΑ"),
      start,
      84,
      38,
      gold,
      true,
    );
    text("MATRIX", end, 82, 25, "#e8eee7", true, "end");
    text(
      t(
        "תקציר נכס אנונימי",
        "Anonymous property brief",
        "Ανώνυμη σύνοψη ακινήτου",
      ),
      start,
      181,
      30,
      "#cfe4d9",
    );
    text(title, start, 264, 63, cream, true, "start", 660);
    rect(rtl ? 80 : 800, 172, 310, 104, gold);
    text(code, rtl ? 235 : 955, 240, 50, dark, true, "center", 280);
    const caption = study
      ? t(
          "הנכס בבדיקה. אין כאן הצעה למכירה.",
          "For research only. No sale offer.",
          "Μόνο για έρευνα. Δεν αποτελεί προσφορά.",
        )
      : t(
          "מידע ראשוני לבחינת התאמה",
          "Preliminary information for review",
          "Προκαταρκτική ενημέρωση",
        );
    rect(0, 360, 1190, 92, "#f2e9d3");
    text(caption, start, 418, 31, "#614822", true);
    text(
      t("פרופיל הנכס", "Property profile", "Προφίλ ακινήτου"),
      start,
      537,
      39,
      green,
      true,
    );
    details.forEach(([k, v], i) => {
      const y = 620 + i * 78;
      line(80, y - 51, 1110, y - 51, "#ccdad1", 1.5);
      text(k, start, y, 30, muted, false, "start", 440);
      text(v, end, y, 32, dark, true, "end", 546);
    });
    line(80, 959, 1110, 959, "#ccdad1", 1.5);
    text(
      t("היקף הנכס", "Property scale", "Μέγεθος ακινήτου"),
      start,
      1040,
      39,
      green,
      true,
    );
    if (metrics.length) {
      const w = 1050 / metrics.length;
      metrics.forEach(([k, v], i) => {
        const x = 80 + (rtl ? metrics.length - 1 - i : i) * w;
        rect(x, 1078, w - 20, 168, "#e3efe8");
        rect(x, 1078, w - 20, 6, "#518573");
        text(k, x + (w - 20) / 2, 1136, 26, muted, false, "center", w - 44);
        text(v, x + (w - 20) / 2, 1204, 37, green, true, "center", w - 44);
      });
      text(
        t(
          "הנתונים מוצגים בטווחים לשמירת פרטיות וטעונים אימות.",
          "Figures are grouped for privacy and require verification.",
          "Τα εύρη προστατεύουν το απόρρητο και απαιτούν επαλήθευση.",
        ),
        start,
        1303,
        28,
        muted,
      );
    } else
      text(
        t(
          "טרם נאספו נתוני שטח שניתן להציג.",
          "No area figures available yet.",
          "Δεν υπάρχουν ακόμη στοιχεία επιφάνειας.",
        ),
        start,
        1144,
        31,
        muted,
      );
    text(
      t(
        "לפני החלטה יש לבדוק זכויות, היתרים ושטחים במסמכי המקור.",
        "Verify rights, permits and areas against the original records.",
        "Ελέγξτε δικαιώματα, άδειες και εμβαδά στα πρωτότυπα έγγραφα.",
      ),
      start,
      1386,
      29,
      green,
      true,
    );
    text(
      t(
        "תוספת מבוקשת כפופה לאישור ולתנאי ההיתר.",
        "Requested additions are subject to approval and permit conditions.",
        "Προσθήκες υπόκεινται σε έγκριση και όρους άδειας.",
      ),
      start,
      1438,
      28,
      muted,
    );
    rect(0, 1510, 1190, 174, dark);
    rect(0, 1510, 1190, 5, gold);
    text(
      t(
        "לבירור נוסף מול BSD נא לציין את קוד הנכס",
        "For enquiries with BSD, quote this reference",
        "Για πληροφορίες αναφέρετε στην BSD τον κωδικό",
      ),
      start,
      1611,
      32,
      cream,
      true,
      "start",
      766,
    );
    text(code, end, 1614, 43, gold, true, "end", 235);
    const pdf = exportPDF(cv);
    const href = URL.createObjectURL(pdf);
    dlg.querySelector("a").href = href;
    dlg.querySelector("button").onclick = () => dlg.close();
    if (navigator.share && navigator.canShare && window.File) {
      const file = new File([pdf], code + ".pdf", { type: "application/pdf" });
      if (navigator.canShare({ files: [file] })) {
        const b = document.createElement("button");
        b.className = "btn";
        b.textContent = t("שיתוף", "Share", "Κοινοποίηση");
        b.onclick = async () => {
          try {
            await navigator.share({ files: [file] });
          } catch (e) {
            if (e.name !== "AbortError")
              b.textContent = t("השתמשו בהורדה", "Use download", "Λήψη PDF");
          }
        };
        dlg.querySelector(".etBar").append(b);
      }
    }
    const observer = new MutationObserver(() => {
      if (!dlg.isConnected) {
        URL.revokeObjectURL(href);
        observer.disconnect();
      }
    });
    root.append(dlg);
    observer.observe(root, { childList: true });
    dlg.onclose = () => dlg.remove();
    dlg.showModal();
  }
  const measurable = (v) =>
    !!v &&
    ["floor", "site", "section", "front", "illustration"].includes(
      v.category,
    ) &&
    !["render", "photo"].includes(v.status);
  const dist = ([x, y], [u, v]) => Math.hypot(x - u, y - v);
  const cross = ([x, y], [a, b], [u, v]) =>
    (a - x) * (v - y) - (b - y) * (u - x);
  function intersect(a, b, c, d) {
    const overlaps = (k) =>
      Math.min(a[k], b[k]) <= Math.max(c[k], d[k]) &&
      Math.min(c[k], d[k]) <= Math.max(a[k], b[k]);
    return (
      overlaps(0) &&
      overlaps(1) &&
      cross(a, b, c) * cross(a, b, d) <= 0 &&
      cross(c, d, a) * cross(c, d, b) <= 0
    );
  }
  function geometry(points, mode, cal, metres) {
    const len = points.length,
      area = mode === "area";
    if (
      ![...points, ...cal].every(
        (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite),
      )
    )
      return null;
    if (
      !["area", "length"].includes(mode) ||
      !Number.isFinite(metres) ||
      metres < 0.0001 ||
      metres > 1e6 ||
      cal.length !== 2 ||
      dist(...cal) < 5 ||
      (area ? len < 3 || len > 256 : len !== 2)
    )
      return null;
    const scale = metres / dist(...cal),
      sides = [];
    let twice = 0;
    for (let i = 0; i < (area ? len : 1); i++) {
      const a = points[i],
        b = points[(i + 1) % len];
      if (!dist(a, b)) return null;
      sides.push(dist(a, b) * scale);
      if (!area) break;
      const prev = points[(i + len - 1) % len];
      if (
        cross(prev, a, b) === 0 &&
        (prev[0] - a[0]) * (b[0] - a[0]) + (prev[1] - a[1]) * (b[1] - a[1]) > 0
      )
        return null;
      twice += cross(points[0], a, b);
      for (let j = i + 2; j < len; j++) {
        if (!i && j === len - 1) continue;
        if (intersect(a, b, points[j], points[(j + 1) % len])) return null;
      }
    }
    if (area && !twice) return null;
    const length = sides.reduce((s, x) => s + x, 0),
      value = area ? (Math.abs(twice) * scale * scale) / 2 : length;
    return Number.isFinite(value) && value > 0
      ? { length, sides, value }
      : null;
  }
  function measure({
    root,
    sb,
    t,
    esc,
    img,
    v,
    editable,
    lang,
    code,
    onPrint,
  }) {
    if (!measurable(v)) return;
    const width = img.naturalWidth,
      height = img.naturalHeight;
    const dlg = document.createElement("dialog");
    dlg.className = "estateSheet rulerSheet";
    const $ = (s) => dlg.querySelector("#et" + s);
    const btn = (id, label) =>
      '<button class="btn" type="button" id="et' +
      id +
      '">' +
      label +
      "</button>";
    const metresLabel = t("מ׳", "m", "μ."),
      areaLabel = t("מ״ר", "m²", "τ.μ."),
      areaText = t("שטח", "Area", "Εμβαδόν"),
      lenText = t("מרחק", "Length", "Μήκος"),
      calText = t("כיול", "Calibrate", "Κλίμακα");
    const fmt = (x) =>
      x.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: x < 0.01 ? 6 : 2,
      });
    const val = (x, m) =>
      "<bdi>" +
      fmt(x) +
      " " +
      (m === "area" ? areaLabel : metresLabel) +
      "</bdi>";
    dlg.innerHTML =
      '<div class="etBar"><b><bdi>' +
      esc(code) +
      "</bdi> · " +
      esc(v.title) +
      "</b>" +
      (onPrint
        ? btn(
            "Sheet",
            t("תצוגה והדפסה · PDF", "Preview · Print · PDF", "Προβολή · PDF"),
          )
        : "") +
      btn("Close", t("סגירה", "Close", "Κλείσιμο")) +
      "</div>" +
      '<div class="etWorkspace"><div class="etPaper"><div class="etButtons">' +
      btn("Pan", t("הזזה", "Pan", "Μετακίνηση")) +
      btn("Plus", "＋") +
      btn("Minus", "−") +
      btn("Fit", t("התאמה למסך", "Fit", "Προσαρμογή")) +
      btn("Undo", t("ביטול נקודה", "Undo point", "Αναίρεση")) +
      "</div>" +
      '<canvas id="etDrawing"></canvas><div id="etGuide" role="status"></div></div>' +
      '<div class="etPanel"><div class="etButtons">' +
      btn("Area", areaText) +
      btn("Len", lenText) +
      btn("Cal", calText) +
      "</div>" +
      '<div id="etAuto" aria-live="polite"></div>' +
      '<div id="etCount" role="status"></div>' +
      '<div class="etButtons">' +
      btn("Finish", t("סגירת שטח", "Close outline", "Κλείσιμο σχήματος")) +
      btn("Clear", t("מדידה חדשה", "New measurement", "Νέα μέτρηση")) +
      "</div>" +
      '<div id="etScale"><div id="etHelp"></div><label id="etSideBox">' +
      t(
        "צלע לכיול (מסומנת בכתום)",
        "Reference side (orange)",
        "Γνωστή πλευρά",
      ) +
      '<select id="etSide"></select></label><label>' +
      t(
        "המרחק הידוע במטרים",
        "Known distance in metres",
        "Γνωστό μήκος σε μέτρα",
      ) +
      '<input id="etRef" dir="ltr" type="text" inputmode="decimal" placeholder="5.00"></label>' +
      btn("Apply", t("אישור כיול", "Set scale", "Ορισμός κλίμακας")) +
      btn("Return", t("חזרה לסימון", "Back to drawing", "Επιστροφή")) +
      '<div id="etWarning" role="alert"></div>' +
      "</div>" +
      '<div id="etBasis"></div><div id="etOutput" aria-live="polite"></div>' +
      '<div id="etCheck"><label>' +
      t(
        "לבקרת כיול, הזינו אורך ידוע נוסף במטרים",
        "Check against another known length in metres",
        "Έλεγχος με δεύτερο γνωστό μήκος",
      ) +
      '<input id="etCompare" dir="ltr" inputmode="decimal" autocomplete="off"></label><strong id="etError"></strong></div>' +
      (editable
        ? '<div id="etStore"><label>' +
          t("שם המדידה", "Name", "Όνομα") +
          '<input id="etLabel" maxlength="96" autocomplete="off"></label>' +
          btn("Save", t("שמירת מדידה", "Save", "Αποθήκευση")) +
          "</div>"
        : "") +
      '<div role="status" id="etMsg"></div><h3>' +
      t(
        "מדידות שמורות בשרטוט",
        "Saved on this drawing",
        "Αποθηκευμένες μετρήσεις",
      ) +
      '</h3><div id="etHistory"></div>' +
      "<small>" +
      t(
        "לפני שימוש בתוצאה בדקו מרחק ידוע נוסף באותו מבט. הדיוק תלוי בשרטוט ובמיקום הנקודות. המדידה אינה מוסמכת.",
        "Check another known length in this view before relying on results. Accuracy depends on the image and point selection. Not a certified survey.",
        "Ελέγξτε δεύτερη γνωστή διάσταση. Η μέτρηση είναι ενδεικτική.",
      ) +
      "</small></div></div>";
    root.append(dlg);
    dlg.showModal();
    const cv = $("Drawing"),
      ctx = cv.getContext("2d");
    const abortScale = new AbortController();
    let automatic = null,
      autoActive = false,
      highlighted = null;
    let mode = "area",
      calibrating = false,
      reference = [],
      pan = false,
      cal = [],
      pts = [],
      metres = 0,
      zoom = 1,
      dx = 0,
      dy = 0,
      w = 0,
      h = 0,
      s = 1,
      closed = false,
      saved = [],
      saving = false,
      stored = false,
      move = null,
      hover = null;
    const screen = ([x, y]) => [
      w / 2 + dx + (x - width / 2) * s,
      h / 2 + dy + (y - height / 2) * s,
    ];
    const world = ([x, y]) => [
      width / 2 + (x - w / 2 - dx) / s,
      height / 2 + (y - h / 2 - dy) / s,
    ];
    const inside = ([x, y]) => x >= 0 && x <= width && y >= 0 && y <= height;
    const xy = (e) => {
      let r = cv.getBoundingClientRect();
      return [
        ((e.clientX - r.left) * w) / r.width,
        ((e.clientY - r.top) * h) / r.height,
      ];
    };
    function draw() {
      const ratio = Math.min(devicePixelRatio || 1, 3);
      const bounds = cv.getBoundingClientRect();
      w = bounds.width;
      h = bounds.height;
      if (!w || !h) return;
      const W = Math.round(w * ratio),
        H = Math.round(h * ratio);
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      ctx.setTransform(W / w, 0, 0, H / h, 0, 0);
      ctx.fillStyle = "#c9d3cf";
      ctx.fillRect(0, 0, w, h);
      s = Math.min(w / width, h / height) * zoom;
      const clamp = (o, r) => Math.max(-r, Math.min(r, o));
      dx = clamp(dx, Math.max(0, (width * s - w) / 2) + w * 0.18);
      dy = clamp(dy, Math.max(0, (height * s - h) / 2) + h * 0.18);
      ctx.drawImage(img, ...screen([0, 0]), width * s, height * s);
      function path(ps, col, finish) {
        if (!ps.length) return;
        const q = ps.map(screen);
        ctx.beginPath();
        ctx.moveTo(...q[0]);
        q.slice(1).forEach((p) => ctx.lineTo(...p));
        if (finish) {
          ctx.closePath();
          ctx.fillStyle = "#0ca69840";
          ctx.fill();
        }
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.6;
        ctx.stroke();
        q.forEach(([x, y], i) => {
          ctx.beginPath();
          ctx.arc(x, y, 5, 0, Math.PI * 2);
          ctx.fillStyle = col;
          ctx.fill();
          ctx.strokeStyle = "white";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = col;
          ctx.fillRect(x + 5, y - 25, 24, 19);
          ctx.fillStyle = "white";
          ctx.font = "bold 12px Arial";
          ctx.textAlign = "center";
          ctx.fillText(i + 1, x + 17, y - 11);
        });
      }
      if (!calibrating && !autoActive) path(cal, "#ae5010", false);
      if (highlighted && !calibrating) {
        const [cm, x, y, u, v] = highlighted;
        const p = screen([x, y]),
          q = screen([u, v]);
        path(
          [
            [x, y],
            [u, v],
          ],
          "#a74705",
          false,
        );
        const label = fmt(cm / 100) + " " + metresLabel;
        ctx.save();
        ctx.font = "bold 15px Arial";
        ctx.textAlign = "center";
        const tw = ctx.measureText(label).width + 20;
        const left = Math.max(1, Math.min(w - tw, (p[0] + q[0] - tw) / 2)),
          top = Math.max(0, Math.min(h - 28, (p[1] + q[1]) / 2 - 34));
        ctx.fillStyle = "#9f4709";
        ctx.fillRect(left, top, tw, 26);
        ctx.fillStyle = "white";
        ctx.fillText(label, left + tw / 2, top + 18);
        ctx.restore();
      }
      path(pts, "#006e67", mode === "area" && closed);
      if (calibrating) path(reference, "#ae5010", false);
      if (!calibrating && !metres && pts.length >= 2) {
        const side = Number($("Side").value) || 0;
        const a = screen(pts[side] || pts[0]),
          b = screen(pts[(side + 1) % pts.length]);
        ctx.save();
        ctx.strokeStyle = "#c15500";
        ctx.lineWidth = 3;
        ctx.setLineDash([7, 4]);
        ctx.beginPath();
        ctx.moveTo(...a);
        ctx.lineTo(...b);
        ctx.stroke();
        ctx.restore();
      }
      const active = calibrating ? reference : pts;
      if (
        hover &&
        !pan &&
        !move &&
        (calibrating ? active.length < 2 : !closed) &&
        inside(world(hover))
      ) {
        if (active.length) {
          ctx.save();
          ctx.setLineDash([6, 5]);
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = calibrating ? "#ae5010" : "#006e67";
          ctx.beginPath();
          ctx.moveTo(...screen(active.at(-1)));
          ctx.lineTo(...hover);
          if (!calibrating && mode === "area" && active.length >= 2)
            ctx.lineTo(...screen(active[0]));
          ctx.stroke();
          ctx.restore();
        }
        const [x, y] = hover;
        ctx.strokeStyle = "#094997";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x - 20, y);
        ctx.lineTo(x + 20, y);
        ctx.moveTo(x, y - 20);
        ctx.lineTo(x, y + 20);
        ctx.stroke();
      }
    }
    function changeZoom(f, anchor = [w / 2, h / 2], target = anchor) {
      if (move) return;
      const z = Math.max(1, Math.min(40, zoom * f)),
        k = z / zoom;
      dx = target[0] - w/2 - (anchor[0] - w / 2 - dx) * k;
      dy = target[1] - h/2 - (anchor[1] - h / 2 - dy) * k;
      if (z === 1) dx = dy = 0;
      zoom = z;
      draw();
    }
    $("Plus").onclick = () => changeZoom(1.5);
    $("Minus").onclick = () => changeZoom(1 / 1.5);
    function fit() {
      zoom = 1;
      dx = dy = 0;
      draw();
    }
    $("Fit").onclick = fit;
    if(v.category==="floor" && window.EstateFiles){
      const b=document.createElement("button");b.type="button";b.className="btn";b.textContent=t("סיור 3D","3D tour","3D");
      b.onclick=()=>window.EstateFiles.start({root,sb,img,v,t,manual:metres&&cal.length===2?dist(...cal)/metres:null});
      $("Close").before(b);
    }
    cv.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (pan || e.ctrlKey || e.metaKey)
          changeZoom(Math.exp(-e.deltaY * 0.0018), xy(e));
      },
      { passive: false },
    );
    const calc = () => (calibrating ? null : geometry(pts, mode, cal, metres));
    // Validate the polygon in drawing coordinates even before a scale is known.
    const validShape = () =>
      !!geometry(
        pts,
        mode,
        [
          [0, 0],
          [10, 0],
        ],
        10,
      );
    const setPan = (value) => {
      pan = value;
      move = null;
      hover = null;
      cv.dataset.pan = String(pan);
      cv.style.cursor = "";
      $("Pan").setAttribute("aria-pressed", String(pan));
      $("Pan").textContent = pan
        ? t("חזרה לסימון", "Draw", "Σχεδίαση")
        : t("הזזה", "Pan", "Μετακίνηση");
    };
    const panel = dlg.querySelector(".etPanel");
    const message = (text) => {
      $("Warning").textContent = text;
    };
    function sides() {
      const box = $("Side"),
        selected = box.value;
      const n =
        mode === "area" && pts.length >= 3
          ? pts.length
          : pts.length >= 2
            ? 1
            : 0;
      if (box.options.length !== n) {
        box.replaceChildren();
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % pts.length;
          box.add(
            new Option(
              t("נקודות ", "Points ", "Σημεία ") +
                (i + 1) +
                " " +
                t("עד", "to", "έως") +
                " " +
                (j + 1),
              String(i),
            ),
          );
        }
        if (selected !== "" && Number(selected) < n) box.value = selected;
      }
    }
    $("Side").onchange = () => {
      $("Ref").value = "";
      message("");
      draw();
    };
    function accuracy() {
      const g = calc(),
        num = Number($("Compare").value.trim().replace(",", "."));
      $("Check").hidden = mode !== "length" || !g;
      $("Error").textContent =
        g && mode === "length" && num > 0 && Number.isFinite(num)
          ? t("הפרש מוחלט", "Absolute difference", "Απόλυτη διαφορά") +
            " · " +
            fmt(Math.abs(g.value - num)) +
            " " +
            metresLabel +
            " · " +
            fmt((100 * Math.abs(g.value - num)) / num) +
            "%"
          : "";
    }
    $("Compare").oninput = accuracy;
    $("Ref").oninput = () => message("");
    function ui() {
      accuracy();
      const area = mode === "area",
        active = calibrating ? reference : pts,
        g = calc();
      const enough = calibrating ? reference.length === 2 : pts.length >= 2;
      $("Undo").disabled = saving || !active.length;
      $("Finish").hidden = calibrating || !area || closed || pts.length < 3;
      $("Clear").hidden = calibrating || !pts.length;
      $("Scale").hidden = !calibrating && (!!metres || !enough);
      $("SideBox").hidden = calibrating || !area || !enough;
      if (!calibrating && !metres) sides();
      $("Output").hidden =
        !g &&
        !calibrating &&
        enough &&
        !metres &&
        (!area || pts.length < 3 || validShape());
      $("Return").hidden = !calibrating;
      $("Apply").textContent = calibrating
        ? t("אישור כיול", "Set scale", "Ορισμός κλίμακας")
        : t(
            "חישוב לפי האורך הידוע",
            "Use known length",
            "Χρήση γνωστού μήκους",
          );
      $("Help").textContent = calibrating
        ? t(
            "לחצו על שני קצוות של קו שמידתו ידועה. סימון המדידה נשמר בזמן הכיול.",
            "Click both ends of a known dimension. Your outline stays in place.",
            "Επιλέξτε τα άκρα γνωστής διάστασης.",
          )
        : t(
            "לחישוב במטרים הזינו אורך ידוע מהשרטוט או לחצו על כיול לסימון קו אחר.",
            "Enter a known dimension or select Calibrate to mark a separate line.",
            "Εισαγάγετε γνωστό μήκος ή ορίστε άλλη κλίμακα.",
          );
      $("Count").textContent = calibrating
        ? t("כיול", "Calibration", "Κλίμακα") +
          " · " +
          reference.length +
          " / 2"
        : (area ? areaText : lenText) +
          " · " +
          t("נקודות", "Points", "Σημεία") +
          " " +
          pts.length +
          (closed ? " ✓" : "");
      for (const [key, on] of [
        ["Cal", calibrating],
        ["Area", area && !calibrating],
        ["Len", !area && !calibrating],
      ]) {
        $(key).setAttribute("aria-pressed", !pan && on);
      }
      $("Guide").textContent = pan
        ? t(
            "גררו להזזה. לחצו על חזרה לסימון כדי למדוד.",
            "Drag to pan. Choose Draw to resume.",
            "Σύρετε και επιστρέψτε στη σχεδίαση.",
          )
        : calibrating
          ? reference.length < 2
            ? t(
                "כיול · לחצו על שני קצות הקו הידוע",
                "Calibration · Click both endpoints",
                "Κλίμακα · Επιλέξτε άκρα",
              )
            : t(
                "הזינו את המרחק הידוע במטרים ואשרו",
                "Enter the known distance in metres",
                "Εισαγάγετε γνωστό μήκος",
              )
          : closed
            ? !metres
              ? t(
                  "הסימון הושלם. לחישוב במטרים נדרש אורך ידוע.",
                  "Outline ready. Set a known length for metric results.",
                  "Ορίστε γνωστό μήκος.",
                )
              : t(
                  "גררו נקודה לתיקון או בחרו מדידה חדשה",
                  "Drag a point to adjust or start a new measurement",
                  "Σύρετε σημείο ή ξεκινήστε νέα μέτρηση",
                )
            : area
              ? pts.length >= 3
                ? t(
                    "להמשך לחצו בפינה הבאה. לסיום לחצו בנקודה הראשונה.",
                    "Click the next corner or return to point 1 to close.",
                    "Επόμενη γωνία ή κλείσιμο στο σημείο 1.",
                  )
                : t(
                    "נגיעה לסימון פינה · שתי אצבעות לזום ולהזזה",
                    "Tap corners · Pinch to zoom and pan",
                    "Πατήστε στις γωνίες · Ζουμ με δύο δάχτυλα",
                  )
              : t(
                  "לחצו על נקודת ההתחלה ועל נקודת הסיום",
                  "Click the start and end points",
                  "Επιλέξτε αρχή και τέλος",
                );
      $("Auto").hidden = calibrating;
      $("Basis").hidden = autoActive || calibrating;
      $("Basis").innerHTML = calibrating
        ? ""
        : metres
          ? calText +
            " · " +
            val(metres) +
            " · " +
            dist(...cal).toFixed(1) +
            " px"
          : t("טרם בוצע כיול", "Scale not set", "Χωρίς κλίμακα");
      $("Output").innerHTML = g
        ? "<strong>" +
          (area ? areaText : lenText) +
          " · " +
          val(g.value, mode) +
          "</strong>" +
          (area
            ? "<div>" +
              t("היקף", "Perimeter", "Περίμετρος") +
              " · " +
              val(g.length) +
              '</div><div class="etEdges">' +
              g.sides
                .map(
                  (d, i) =>
                    "<div><bdi>" +
                    (i + 1) +
                    " → " +
                    (((i + 1) % pts.length) + 1) +
                    "</bdi> · " +
                    val(d) +
                    "</div>",
                )
                .join("") +
              "</div>"
            : "")
        : !calibrating && pts.length >= (area ? 3 : 2) && !validShape()
          ? t(
              "הקווים מצטלבים או חופפים. תקנו נקודה.",
              "Check for crossings or overlaps.",
              "Ελέγξτε το περίγραμμα.",
            )
          : calibrating
            ? t(
                "בחרו קו ארוך באותו מבט ובאותו קנה מידה.",
                "Choose a long line in the same view and scale.",
                "Επιλέξτε μεγάλη διάσταση στην ίδια κλίμακα.",
              )
            : !metres
              ? t(
                  "אפשר לסמן כעת ולכייל בהמשך. תוצאה במטרים תוצג רק לאחר הכיול.",
                  "Draw first or calibrate now. Metric results require a scale.",
                  "Σχεδιάστε και μετά ορίστε την κλίμακα.",
                )
              : t(
                  "לחיצה מוסיפה נקודה. להזזת השרטוט בחרו הזזה.",
                  "Click to add a point. Choose Pan to move the drawing.",
                  "Κλικ για προσθήκη σημείου.",
                );
      if (editable) {
        $("Store").hidden = !g || !closed;
        $("Save").disabled = stored || saving;
      }
      draw();
    }
    const changed = () => {
      stored = false;
      $("Msg").textContent = "";
    };
    const discard = () =>
      !saving &&
      (stored ||
        !pts.length ||
        confirm(
          t(
            "לעזוב את המדידה בלי לשמור?",
            "Discard this measurement?",
            "Απόρριψη μέτρησης;",
          ),
        ));
    function leaveCal() {
      calibrating = false;
      reference = [];
      $("Ref").value = "";
      message("");
    }
    function start(next, clear = false) {
      if (saving) return;
      if ((clear || next !== mode) && !discard()) return;
      setPan(false);
      leaveCal();
      panel.scrollTop = 0;
      if (clear || next !== mode) {
        mode = next;
        pts = [];
        closed = false;
        $("Compare").value = "";
        changed();
        if (editable) $("Label").value = "";
      }
      ui();
    }
    $("Area").onclick = () => start("area");
    $("Len").onclick = () => start("length");
    $("Clear").onclick = () => start(mode, true);
    $("Pan").onclick = () => {
      setPan(!pan);
      ui();
    };
    $("Cal").onclick = () => {
      if (saving) return;
      setPan(false);
      leaveCal();
      calibrating = true;
      panel.scrollTop = 0;
      ui();
    };
    $("Return").onclick = () => {
      setPan(false);
      leaveCal();
      ui();
    };
    $("Apply").onclick = () => {
      if (saving) return;
      const i = Number($("Side").value) || 0;
      const basis = calibrating
        ? reference
        : [pts[i], pts[(i + 1) % pts.length]];
      if (basis.length !== 2 || !basis.every(Boolean))
        return message(
          t(
            "סמנו שתי נקודות על השרטוט",
            "Select two points",
            "Επιλέξτε δύο σημεία",
          ),
        );
      if (dist(...basis) < 5)
        return message(
          t(
            "הקו קצר מדי לכיול. בחרו קו ארוך יותר.",
            "Select a longer line.",
            "Επιλέξτε μεγαλύτερο μήκος.",
          ),
        );
      const raw = $("Ref").value.trim().replace(",", ".");
      if (!/^(?:\d+|\d*\.\d+)$/.test(raw) || +raw < 0.0001 || +raw > 1e6) {
        message(
          t(
            "הזינו אורך חיובי במטרים",
            "Enter a positive length in metres",
            "Εισαγάγετε θετικό μήκος",
          ),
        );
        $("Ref").focus();
        return;
      }
      autoActive = false;
      automatic?.show(false);
      automatic?.close();
      cal = structuredClone(basis);
      metres = +raw;
      setPan(false);
      leaveCal();
      changed();
      $("Compare").value = "";
      panel.scrollTop = 0;
      ui();
    };
    $("Ref").onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        $("Apply").click();
      }
    };
    $("Finish").onclick = () => {
      if (saving || calibrating) return;
      if (!validShape()) {
        $("Guide").textContent = t(
          "השטח אינו תקין. בדקו קווים מצטלבים או חופפים.",
          "Check crossing or overlapping lines.",
          "Ελέγξτε το περίγραμμα.",
        );
        return;
      }
      setPan(false);
      closed = true;
      ui();
    };
    $("Undo").onclick = () => {
      if (saving) return;
      setPan(false);
      message("");
      if (calibrating) reference.pop();
      else {
        changed();
        if (!(mode === "area" && closed)) pts.pop();
        $("Compare").value = "";
        closed = false;
        if (!metres) $("Ref").value = "";
      }
      ui();
    };
    // In marking mode a press always belongs to a drawing coordinate. Only Pan may change the view.
    function addPoint(point, hit) {
      if (saving) return draw();
      if (!inside(point)) {
        $("Guide").textContent = t(
          "לחצו בתוך גבולות השרטוט",
          "Click within the drawing",
          "Επιλέξτε μέσα στο σχέδιο",
        );
        return draw();
      }
      if (calibrating) {
        if (reference.length === 2) {
          if (hit < 0)
            message(
              t(
                "הקו סומן. הזינו את אורכו או בטלו נקודה.",
                "Enter the known length or undo a point.",
                "Εισαγάγετε το μήκος.",
              ),
            );
          return draw();
        }
        if (hit < 0) reference.push(point);
        message("");
        ui();
        return;
      }
      if (closed) return draw();
      if (hit === 0 && mode === "area" && validShape()) {
        closed = true;
        ui();
        return;
      }
      if (hit >= 0 || pts.length >= 256) return draw();
      pts.push(point);
      changed();
      message("");
      if (mode === "length" && pts.length === 2) closed = true;
      ui();
    }
    function cancelContact() {
      if (move?.drag && move.hit >= 0 && !move.pan) {
        move.active[move.hit]=move.original;
        stored=move.stored;
        $("Ref").value=move.ref;
        $("Msg").textContent=move.msg;
      }
      move=null;
      hover=null;
      cv.style.cursor=pan?"grab":"crosshair";
      ui();
    }
    window.EstateTouch.bind(cv,cancelContact,changeZoom);
    cv.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0 || saving || move) return;
      e.preventDefault();
      const active = calibrating ? reference : pts,
        pt = xy(e);
      let hit = -1,
        r = e.pointerType === "touch" ? 13 : 6;
      if (!pan)
        active.forEach((p, i) => {
          const d = dist(screen(p), pt);
          if (d < r) {
            r = d;
            hit = i;
          }
        });
      move = {
        id: e.pointerId,
        active, original:active[hit], stored, ref:$("Ref").value, msg:$("Msg").textContent,
        pt,
        point: world(pt),
        hit,
        dx,
        dy,
        drag: false,
        pan,
        threshold: e.pointerType === "touch" ? 9 : 5,
      };
      if (pan) cv.style.cursor = "grabbing";
      cv.setPointerCapture(e.pointerId);
    };
    function dragTo(pt) {
      if (!move.drag && dist(pt, move.pt) <= move.threshold) return;
      move.drag = true;
      if (move.pan) {
        dx = move.dx + pt[0] - move.pt[0];
        dy = move.dy + pt[1] - move.pt[1];
        draw();
      } else if (move.hit >= 0 && inside(world(pt))) {
        (calibrating ? reference : pts)[move.hit] = world(pt);
        if (!calibrating) {
          changed();
          if (!metres) $("Ref").value = "";
        }
        message("");
        ui();
      }
    }
    cv.onpointermove = (e) => {
      if (!e.isPrimary) return;
      hover = xy(e);
      cv.style.cursor = pan
        ? move
          ? "grabbing"
          : "grab"
        : inside(world(hover))
          ? "crosshair"
          : "default";
      if (move?.id === e.pointerId) dragTo(hover);
      else if (!pan) draw();
    };
    cv.onpointerup = (e) => {
      if (move?.id !== e.pointerId) return;
      dragTo(xy(e));
      const done = move;
      move = null;
      hover = null;
      if (done.pan) cv.style.cursor = "grab";
      if (done.pan || done.drag) return draw();
      addPoint(done.point, done.hit);
    };
    cv.onpointercancel = cv.onlostpointercapture = (e) => {
      if (move?.id === e.pointerId) cancelContact();
    };
    cv.onpointerleave = () => {
      hover = null;
      draw();
    };
    const errorMsg = t(
      "הפעולה נכשלה. בדקו חיבור והרשאות ונסו שוב.",
      "Check permissions and connection, then retry.",
      "Ελέγξτε σύνδεση και δικαιώματα.",
    );
    function history() {
      $("History").replaceChildren();
      for (const row of saved) {
        const button = document.createElement("button");
        button.className = "btn";
        const g =
          row.width === width && row.height === height
            ? geometry(
                row.points,
                row.mode,
                row.calibration,
                Number(row.metres),
              )
            : null;
        button.disabled = !g;
        button.innerHTML =
          "<b>" +
          esc(row.label) +
          "</b><span>" +
          (g ? val(g.value, row.mode) : "…") +
          " · " +
          esc(new Date(row.created_at).toLocaleDateString(lang)) +
          "</span>";
        button.onclick = () => {
          if (!discard()) return;
          setPan(false);
          leaveCal();
          mode = row.mode;
          $("Compare").value = "";
          autoActive = false;
          automatic?.show(false);
          automatic?.close();
          cal = structuredClone(row.calibration);
          metres = Number(row.metres);
          pts = structuredClone(row.points);
          closed = true;
          stored = true;
          if (editable) $("Label").value = row.label;
          $("Msg").textContent = row.label;
          panel.scrollTop = 0;
          fit();
          ui();
        };
        $("History").append(button);
      }
      if (!saved.length)
        $("History").textContent = t(
          "אין מדידות שמורות",
          "None saved",
          "Χωρίς αποθηκεύσεις",
        );
    }
    async function restore() {
      try {
        const { data, error } = await sb
          .from("estate_measurements")
          .select(
            "id,label,mode,width,height,calibration,metres,points,created_at",
          )
          .eq("visual_id", v.id)
          .order("created_at", { ascending: false });
        if (error) throw error;
        if (!dlg.isConnected) return;
        saved = saved.concat(
          data.filter((x) => !saved.some((y) => x.id === y.id)),
        );
        history();
      } catch {
        $("History").textContent = errorMsg;
      }
    }
    if (editable) {
      $("Label").oninput = () => {
        changed();
        ui();
      };
      $("Save").onclick = async () => {
        if (saving || stored || !closed || !calc()) return;
        const label =
          $("Label").value.trim() ||
          (mode === "area" ? areaText : lenText) + " " + (saved.length + 1);
        const record = {
          visual_id: v.id,
          width,
          height,
          mode,
          label,
          metres,
          calibration: structuredClone(cal),
          points: structuredClone(pts),
        };
        saving = true;
        $("Label").disabled = true;
        ui();
        try {
          const { data, error } = await sb
            .from("estate_measurements")
            .insert(record)
            .select("id,created_at")
            .single();
          if (error || !data?.id) throw error || Error();
          if (!dlg.isConnected) return;
          saved = [
            { ...record, ...data },
            ...saved.filter((x) => x.id !== data.id),
          ];
          stored = true;
          history();
          $("Msg").textContent = t(
            "המדידה נשמרה",
            "Measurement saved",
            "Αποθηκεύτηκε",
          );
        } catch {
          $("Msg").textContent = errorMsg;
        } finally {
          saving = false;
          $("Label").disabled = false;
          ui();
        }
      };
    }
    if (onPrint)
      $("Sheet").onclick = () => {
        if (calibrating || (pts.length && !metres)) {
          message(
            t(
              "יש להשלים כיול לפני הדפסת המדידה",
              "Calibrate before printing",
              "Ορίστε κλίμακα",
            ),
          );
          $("Warning").scrollIntoView({ block: "nearest" });
          return;
        }
        if (pts.length && (!closed || !calc())) {
          $("Msg").textContent = t(
            "סיימו את הסימון לפני ההדפסה",
            "Finish the measurement first",
            "Ολοκληρώστε τη μέτρηση",
          );
          $("Msg").scrollIntoView({ block: "nearest" });
          return;
        }
        onPrint(
          closed && calc()
            ? {
                width,
                height,
                points: structuredClone(pts),
                calibration: structuredClone(cal),
                metres,
                mode,
                label:
                  $("Label")?.value?.trim() ||
                  (mode === "area" ? areaText : lenText),
                draft: !stored,
              }
            : null,
        );
      };
    const observer = new ResizeObserver(draw);
    observer.observe(cv);
    dlg.oncancel = (e) => {
      if (pan) {
        e.preventDefault();
        setPan(false);
        ui();
        return;
      }
      if (calibrating) {
        e.preventDefault();
        leaveCal();
        ui();
        return;
      }
      if (!discard()) e.preventDefault();
    };
    $("Close").onclick = () => {
      if (discard()) dlg.close();
    };
    const cleanup = new MutationObserver(() => {
      if (!dlg.isConnected) {
        abortScale.abort();
        observer.disconnect();
        cleanup.disconnect();
      }
    });
    cleanup.observe(root, { childList: true });
    dlg.onclose = () => dlg.remove();
    automatic = window.EstateScale?.mount({
      target: $("Auto"),
      sb,
      v,
      img,
      t,
      signal: abortScale.signal,
      apply(basis, length, force) {
        if (
          !dlg.isConnected ||
          saving ||
          calibrating ||
          (!force && (metres || $("Ref").value.trim()))
        )
          return false;
        if (
          force &&
          pts.length &&
          !confirm(
            t(
              "לחשב את הסימון מחדש לפי קנה המידה שזוהה?",
              "Recalculate using the detected scale?",
              "Να αλλάξει η κλίμακα;",
            ),
          )
        )
          return false;
        cal = basis;
        metres = length;
        autoActive = true;
        if (force) {
          changed();
          $("Compare").value = "";
          $("Ref").value = "";
        }
        ui();
        return true;
      },
      highlight(line) {
        highlighted = line;
        if (line) {
          const [cm, x, y, u, v] = line;
          zoom = Math.min(
            24,
            Math.max(
              1,
              (Math.min(
                w / (Math.abs(u - x) + 20),
                h / (Math.abs(v - y) + 20),
              ) *
                0.76) /
                Math.min(w / width, h / height),
            ),
          );
          const k = zoom * Math.min(w / width, h / height);
          dx = ((width - x - u) * k) / 2;
          dy = ((height - y - v) * k) / 2;
        }
        draw();
      },
    });
    setPan(false);
    ui();
    restore();
  }
  if (typeof module !== "undefined" && module.exports) module.exports = { anonymousData, report, isPublicCode };
  else window.EstateTools = { report, measure, measurable, geometry, isPublicCode };
})();
