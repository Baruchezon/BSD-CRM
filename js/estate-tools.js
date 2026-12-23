/* BSD Estate. Export only pixels painted from approved vocabulary and coarse bands. */
(function () {
  "use strict";
  function anonymousData({ a, ev, t, L, C, D }) {
    const p = a.payload,
      code = a.reference_code;
    if (!/^RE[0-9]{4,}$/.test(code)) throw Error("Missing property reference");
    const safe = (k) =>
      D.groups[k].includes(p[k]) && !["unknown", "na", "other"].includes(p[k])
        ? L(p[k])
        : null;
    const subtype =
      safe("type") &&
      D.subs(p.type).includes(p.subtype) &&
      p.subtype !== "other"
        ? L(p.subtype)
        : null;
    const number = (k) => {
      const list = ev.map((x) => x.payload).filter((x) => x.metric === k);
      if (list.length !== 1) return null;
      const item = list[0],
        raw = String(item.value).trim();
      return ["verified", "pending"].includes(C.grade(item)) &&
        /^\d{1,9}(?:\.\d{1,2})?$/.test(raw) &&
        +raw > 0
        ? +raw
        : null;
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
    text("CONNECT 360", end, 82, 25, "#e8eee7", true, "end");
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
  function measure({ root, sb, t, esc, img, v, editable, lang, code, onPrint }) {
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
      lenText = t("אורך", "Length", "Μήκος"),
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
      (onPrint?btn("Sheet",t("תצוגה והדפסה · PDF","Preview · Print · PDF","Προβολή · PDF")):"")+
      btn("Close", t("סגירה", "Close", "Κλείσιμο")) +
      "</div>" +
      '<div class="etWorkspace"><div class="etPaper"><div class="etButtons">' +
      btn("Plus", "＋") +
      btn("Minus", "−") +
      btn("Fit", t("התאמה למסך", "Fit", "Προσαρμογή")) +
      btn("Undo", t("ביטול נקודה", "Undo point", "Αναίρεση")) +
      "</div>" +
      '<canvas id="etDrawing"></canvas><div id="etGuide" role="status"></div></div>' +
      '<div class="etPanel"><div class="etButtons">' +
      btn("Cal", calText) +
      btn("Area", areaText) +
      btn("Len", lenText) +
      "</div>" +
      '<div id="etScale"><label>' +
      t(
        "המרחק הידוע במטרים",
        "Known distance in metres",
        "Γνωστό μήκος σε μέτρα",
      ) +
      '<input id="etRef" dir="ltr" type="text" inputmode="decimal" placeholder="5.00"></label>' +
      btn("Apply", t("אישור כיול", "Set scale", "Ορισμός κλίμακας")) +
      "</div>" +
      '<div id="etBasis"></div><div id="etOutput" aria-live="polite"></div>' +
      '<div id="etCheck"><label>' +
      t(
        "לבקרת כיול, הזינו אורך ידוע נוסף במטרים",
        "Check against another known length in metres",
        "Έλεγχος με δεύτερο γνωστό μήκος",
      ) +
      '<input id="etCompare" dir="ltr" inputmode="decimal" autocomplete="off"></label><strong id="etError"></strong></div>' +
      '<div class="etButtons">' +
      btn("Finish", t("סגירת שטח", "Close outline", "Κλείσιμο σχήματος")) +
      btn("Clear", t("מדידה חדשה", "New measurement", "Νέα μέτρηση")) +
      "</div>" +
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
        "יש לכייל לפי קו מידה ארוך באותו מבט ולבדוק מול מידה ידועה נוספת. התוצאה תלויה באיכות השרטוט ובסימון. אין להסתמך עליה כמדידה מוסמכת.",
        "Use a long dimension in this view and check a second known length. Accuracy depends on the image and point selection. Not a certified survey.",
        "Βαθμονομήστε με γνωστό μήκος και ελέγξτε δεύτερη διάσταση. Η μέτρηση είναι ενδεικτική.",
      ) +
      "</small></div></div>";
    root.append(dlg);
    dlg.showModal();
    const cv = $("Drawing"),
      ctx = cv.getContext("2d");
    let mode = "cal",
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
      return [e.clientX - r.left, e.clientY - r.top];
    };
    function draw() {
      const ratio = Math.min(devicePixelRatio || 1, 3);
      w = cv.clientWidth;
      h = cv.clientHeight;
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
      path(cal, "#ae5010", false);
      path(pts, "#006e67", mode === "area" && closed);
      if (hover && !closed && inside(world(hover))) {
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
    function changeZoom(f, anchor = [w / 2, h / 2]) {
      const z = Math.max(1, Math.min(40, zoom * f)),
        k = z / zoom;
      dx = (anchor[0] - w / 2) * (1 - k) + dx * k;
      dy = (anchor[1] - h / 2) * (1 - k) + dy * k;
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
    cv.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        changeZoom(Math.exp(-e.deltaY * 0.0018), xy(e));
      },
      { passive: false },
    );
    const calc = () => geometry(pts, mode, cal, metres);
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
    function ui() {
      accuracy();
      const init = mode === "cal",
        area = mode === "area",
        a = init ? cal : pts,
        g = calc();
      $("Scale").hidden = !init;
      $("Apply").disabled = cal.length !== 2 || dist(...cal) < 5;
      $("Undo").disabled = !a.length;
      $("Finish").hidden = !area || closed;
      $("Finish").disabled = !g;
      $("Clear").hidden = init;
      for (const [key, m] of [
        ["Cal", "cal"],
        ["Area", "area"],
        ["Len", "length"],
      ]) {
        $(key).disabled = init && m !== "cal";
        $(key).setAttribute("aria-pressed", mode === m);
      }
      $("Guide").textContent = init
        ? cal.length < 2
          ? t(
              "סמנו את שני קצותיו של קו שמידתו ידועה",
              "Mark both ends of a known dimension",
              "Σημειώστε γνωστή διάσταση",
            )
          : dist(...cal) < 5
            ? t(
                "בחרו קו ארוך יותר",
                "Select a longer line",
                "Επιλέξτε μακρύτερη γραμμή",
              )
            : t(
                "הזינו את אורך הקו במטרים ואשרו",
                "Enter the distance in metres",
                "Εισαγάγετε το μήκος σε μέτρα",
              )
        : closed
          ? t(
              "אפשר לגרור נקודה לתיקון הסימון",
              "Drag a point to adjust",
              "Σύρετε για διόρθωση",
            )
          : area
            ? t(
                "סמנו פינות לפי הסדר וסגרו בנקודה הראשונה",
                "Mark corners in order and return to the first",
                "Σημειώστε τις γωνίες με τη σειρά",
              )
            : t(
                "סמנו שתי נקודות למדידת אורך",
                "Select two endpoints",
                "Επιλέξτε δύο σημεία",
              );
      $("Basis").innerHTML = init
        ? ""
        : calText +
          " · <bdi>" +
          metres +
          " " +
          metresLabel +
          "</bdi> · " +
          dist(...cal).toFixed(1) +
          " px";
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
        : !init && pts.length >= (area ? 3 : 2)
          ? t(
              "סימון לא תקין. בדקו חפיפה או חציית קווים.",
              "Check for crossings or overlaps.",
              "Ελέγξτε το περίγραμμα.",
            )
          : t(
              "גרירה להזזה, גלגלת או כפתורים להגדלה",
              "Drag to pan. Scroll or use zoom buttons.",
              "Σύρετε για μετακίνηση και μεγεθύνετε.",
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
    function start(next) {
      if (!discard()) return;
      if (next === "cal") {
        cal = [];
        metres = 0;
        $("Ref").value = "";
      }
      mode = next;
      pts = [];
      closed = false;
      $("Compare").value = "";
      changed();
      if (editable) $("Label").value = "";
      ui();
    }
    $("Area").onclick = () => start("area");
    $("Len").onclick = () => start("length");
    $("Cal").onclick = () => start("cal");
    $("Clear").onclick = () => start(mode);
    $("Apply").onclick = () => {
      const raw = $("Ref").value.trim().replace(",", ".");
      if (!/^\d+(?:\.\d+)?$/.test(raw) || +raw < 0.0001 || +raw > 1e6) {
        $("Msg").textContent = t(
          "הזינו מרחק חיובי במטרים",
          "Enter a positive length in metres",
          "Εισαγάγετε θετικό μήκος",
        );
        return;
      }
      metres = +raw;
      start("area");
    };
    $("Ref").onkeydown = (e) => {
      if (e.key === "Enter") $("Apply").click();
    };
    $("Finish").onclick = () => {
      if (!saving && calc()) {
        closed = true;
        ui();
      }
    };
    $("Undo").onclick = () => {
      if (saving) return;
      changed();
      if (!(mode === "area" && closed)) (mode === "cal" ? cal : pts).pop();
      $("Compare").value = "";
      closed = false;
      ui();
    };
    cv.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0 || saving) return;
      const a = mode === "cal" ? cal : pts,
        pt = xy(e);
      let hit = -1,
        r = e.pointerType === "touch" ? 14 : 7;
      a.forEach((p, i) => {
        const d = dist(screen(p), pt);
        if (d < r) {
          r = d;
          hit = i;
        }
      });
      move = { id: e.pointerId, pt, hit, dx, dy, drag: false };
      cv.setPointerCapture(e.pointerId);
    };
    cv.onpointermove = (e) => {
      if (!e.isPrimary) return;
      hover = xy(e);
      if (!move || move.id !== e.pointerId) {
        draw();
        return;
      }
      if (dist(hover, move.pt) > 3) move.drag = true;
      if (!move.drag) return;
      if (move.hit < 0) {
        dx = move.dx + hover[0] - move.pt[0];
        dy = move.dy + hover[1] - move.pt[1];
        draw();
      } else if (inside(world(hover))) {
        (mode === "cal" ? cal : pts)[move.hit] = world(hover);
        changed();
        ui();
      }
    };
    cv.onpointerup = (e) => {
      if (!move || move.id !== e.pointerId) return;
      const { drag, hit } = move;
      move = null;
      hover = null;
      if (drag || closed || saving) return draw();
      const point = world(xy(e));
      if (!inside(point)) return;
      if (hit === 0 && mode === "area" && calc()) {
        closed = true;
        return ui();
      }
      if (hit >= 0) return;
      if (mode === "cal") {
        if (cal.length === 2) return;
        cal.push(point);
      } else if (pts.length < 256) {
        pts.push(point);
        if (mode === "length" && pts.length === 2) closed = true;
      }
      changed();
      ui();
    };
    cv.onpointercancel = () => {
      move = null;
      hover = null;
      draw();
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
          mode = row.mode;
          $("Compare").value = "";
          cal = structuredClone(row.calibration);
          metres = Number(row.metres);
          pts = structuredClone(row.points);
          closed = true;
          stored = true;
          if (editable) $("Label").value = row.label;
          $("Msg").textContent = row.label;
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
    if(onPrint)$("Sheet").onclick=()=>{
       if(pts.length && (!closed || !calc())){
         $("Msg").textContent=t("סיימו את הסימון לפני ההדפסה","Finish the measurement first","Ολοκληρώστε τη μέτρηση");
         $("Msg").scrollIntoView({block:"nearest"});return;
       }
       onPrint(closed && calc()?{width,height,points:structuredClone(pts),calibration:structuredClone(cal),metres,mode,
          label:$("Label")?.value?.trim()|| (mode==="area"?areaText:lenText),draft:!stored}:null);
    };
    const observer = new ResizeObserver(draw);
    observer.observe(cv);
    dlg.oncancel = (e) => {
      if (!discard()) e.preventDefault();
    };
    $("Close").onclick = () => {
      if (discard()) dlg.close();
    };
    const cleanup = new MutationObserver(() => {
      if (!dlg.isConnected) {
        observer.disconnect();
        cleanup.disconnect();
      }
    });
    cleanup.observe(root, { childList: true });
    dlg.onclose = () => dlg.remove();
    ui();
    restore();
  }
  window.EstateTools = { report, measure, measurable, geometry };
})();
