/* Scale is specific to the immutable image. Do not infer resolution from the screen or the file's DPI. */
(function () {
  "use strict";
  const lineLength = ([n, x, y, u, v]) => Math.hypot(u - x, v - y);
  function validate(row, w, h) {
    if (
      !row ||
      row.width !== w ||
      row.height !== h ||
      !Number.isFinite(row.ppm) ||
      row.ppm <= 0 ||
      !Number.isInteger(row.denominator) ||
      row.denominator < 1 ||
      !Array.isArray(row.dimensions)
    )
      return null;
    const dims = row.dimensions
      .filter((d) => {
        if (!Array.isArray(d) || d.length !== 5 || !d.every(Number.isFinite))
          return false;
        const [cm, x, y, u, v] = d;
        return (
          cm > 0 &&
          x >= 0 &&
          x <= w &&
          u >= 0 &&
          u <= w &&
          y >= 0 &&
          y <= h &&
          v >= 0 &&
          v <= h &&
          Math.abs((lineLength(d) * 100) / row.ppm - cm) <=
            Math.max(0.77, Math.min(2.61, cm * 0.0101))
        );
      })
      .sort((a, b) => b[0] - a[0]);
    const anchors = dims.filter(
      (d) =>
        d[0] >= 80 &&
        lineLength(d) >= 5 &&
        Math.abs((lineLength(d) * 100) / row.ppm / d[0] - 1) < 0.0101,
    );
    if (
      anchors.length < 2 ||
      new Set(anchors.map((x) => x[0])).size < 2 ||
      dims.length !== row.dimensions.length
    )
      return null;
    return {
      ppm: row.ppm,
      denominator: row.denominator,
      dims,
      sheet: row.sheet,
      source: "pdf",
    };
  }
  const script = new URL(
    "estate-dimension-reader.js?v=dim231226c",
    document.currentScript.src,
  );
  const cache = new WeakMap();
  async function automatic(sb, id, img, signal) {
    const { data, error } = await sb
      .from("estate_drawing_scales")
      .select("visual_id,width,height,ppm,sheet,denominator,dimensions")
      .eq("visual_id", id)
      .range(0, 0);
    if (signal.aborted) return null;
    if (error) throw error;
    if (data.length) {
      const ref =
        data[0].visual_id === id &&
        validate(data[0], img.naturalWidth, img.naturalHeight);
      if (!ref) throw Error("Drawing changed");
      return ref;
    }
    if (cache.has(img)) return cache.get(img);
    if (!window.Worker || !window.createImageBitmap || !window.OffscreenCanvas)
      return null;
    const bmp = await createImageBitmap(img);
    if (signal.aborted) {
      bmp.close();
      return null;
    }
    return new Promise((resolve, reject) => {
      const worker = new Worker(script);
      const stop = () => {
        worker.terminate();
        clearTimeout(timer);
      };
      const timer = setTimeout(() => {
        stop();
        resolve(null);
      }, 15000);
      signal.addEventListener(
        "abort",
        () => {
          stop();
          resolve(null);
        },
        { once: true },
      );
      worker.onerror = () => {
        stop();
        reject(Error("Drawing analysis failed"));
      };
      worker.onmessage = ({ data }) => {
        stop();
        if (data) cache.set(img, data);
        resolve(data);
      };
      worker.postMessage(bmp, [bmp]);
    });
  }
  function mount({ target, sb, v, img, t, apply, signal, highlight }) {
    const el = (name, text) => {
      const n = document.createElement(name);
      n.textContent = text || "";
      return n;
    };
    const btn = (label, fn) => {
      const b = el("button", label);
      b.type = "button";
      b.className = "btn";
      b.onclick = fn;
      return b;
    };
    const msg = el(
      "strong",
      t("קורא מידות מהשרטוט…", "Reading dimensions…", "Ανάγνωση διαστάσεων…"),
    );
    const reset = btn(
      t("חזרה לכיול אוטומטי", "Use drawing scale", "Αυτόματη κλίμακα"),
      () => activate(profile, true),
    );
    const details = el("details"),
      summary = el("summary"),
      find = el("input"),
      lines = el("div"),
      hint = el("small");
    let profile = null,
      selected = null;
    details.hidden = reset.hidden = true;
    details.append(summary, hint, find, lines);
    target.append(msg, reset, details);
    find.placeholder = t(
      "חיפוש מידה במטרים",
      "Find length in metres",
      "Μήκος σε μέτρα",
    );
    find.setAttribute("aria-label", find.placeholder);
    find.inputMode = "decimal";
    const format = (x) =>
      Number(x.toFixed(4)).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 4,
      });
    const paint = () => {
      const term = find.value.trim().replace(",", ".");
      lines.replaceChildren();
      const shown = profile.dims.filter(
        (d) => format(d[0] / 100).includes(term) || String(d[0]).includes(term),
      );
      for (const d of shown) {
        const [cm, x, y, u, v] = d,
          b = btn(
            (Math.abs(x - u) > Math.abs(y - v) ? "↔  " : "↕  ") +
              format(cm / 100) +
              " " +
              t("מ׳", "m", "μ."),
            () => {
              if (selected) selected.setAttribute("aria-pressed", "false");
              selected = b;
              selected.setAttribute("aria-pressed", "true");
              highlight(d);
            },
          );
        lines.append(b);
      }
      if (!shown.length)
        lines.append(
          el("small", t("אין התאמה", "No match", "Χωρίς αποτέλεσμα")),
        );
    };
    find.oninput = () => {
      highlight(null);
      paint();
    };
    details.ontoggle = () => {
      if (!details.open) {
        highlight(null);
        selected?.setAttribute("aria-pressed", "false");
      } else paint();
    };
    function show(active) {
      if (!profile) return;
      target.classList.toggle("etReady", active);
      reset.hidden = active;
      msg.textContent = active
        ? profile.source === "pdf"
          ? t("מוכן למדידה", "Ready to measure", "Έτοιμο για μέτρηση") +
            " · 1:" +
            profile.denominator
          : t(
              "כיול לפי זיהוי תמונה · יש לבדוק",
              "Image calibration · verify",
              "Κλίμακα εικόνας · Έλεγχος",
            )
        : t(
            "כיול ידני או מדידה שמורה",
            "Manual or saved scale",
            "Χειροκίνητη κλίμακα",
          );
    }
    function activate(result, force) {
      if (signal.aborted) return;
      profile = result;
      const d = profile.dims[0],
        basis = [
          [d[1], d[2]],
          [d[3], d[4]],
        ];
      const used = apply(basis, lineLength(d) / profile.ppm, force);
      details.hidden = false;
      summary.textContent =
        t("מידות שזוהו", "Detected dimensions", "Διαστάσεις") +
        " · " +
        profile.dims.length;
      hint.textContent =
        (profile.sheet
          ? t("גיליון ", "Sheet ", "Φύλλο ") + profile.sheet + " · "
          : "") +
        t(
          "לחיצה מדגישה את הקו בשרטוט. המידות מוצגות במטרים.",
          "Select to highlight a line. Lengths are in metres.",
          "Επιλέξτε γραμμή. Μήκη σε μέτρα.",
        );
      show(used);
    }
    const missing = () => {
      msg.textContent = t(
        "אין מספיק קווי מידה תואמים. אפשר לכייל ידנית.",
        "Not enough matching lines. Set the scale manually.",
        "Χρειάζεται χειροκίνητη κλίμακα.",
      );
    };
    automatic(sb, v.id, img, signal)
      .then((result) => {
        if (signal.aborted) return;
        if (!result) return missing();
        if (result.source === "pdf") return activate(result, false);
        if (!(result.scale > 0 && result.lines?.length >= 3)) return missing();
        const units = el("div");
        msg.textContent = t(
          "זוהו קווי מידה. באיזו יחידה נכתבו?",
          "Detected dimensions. Confirm units.",
          "Επιβεβαιώστε τις μονάδες.",
        );
        const raw = el(
          "small",
          result.lines
            .slice(0, 4)
            .map((d) => d[0])
            .join(" · "),
        );
        units.append(raw);
        for (const [factor, text] of [
          [0.01, t("ס״מ", "cm", "εκ.")],
          [1, t("מטר", "m", "μ.")],
          [0.001, t("מ״מ", "mm", "χιλ.")],
        ]) {
          units.append(
            btn(text, () => {
              const dims = result.lines.map(([n, ...p]) => [
                n * 100 * factor,
                ...p,
              ]);
              const ppm = result.scale / factor;
              if (!Number.isFinite(ppm) || ppm <= 0) return;
              units.remove();
              activate({ dims, ppm, source: "image" }, true);
            }),
          );
        }
        target.insertBefore(units, reset);
      })
      .catch(() => {
        msg.textContent = t(
          "קריאת המידות נכשלה. אפשר לכייל ידנית.",
          "Could not read scale. Manual calibration is available.",
          "Σφάλμα ανάγνωσης κλίμακας.",
        );
      });
    return {
      show,
      close() {
        details.open = false;
        highlight(null);
      },
    };
  }
  window.EstateScale = { mount, validate };
})();
