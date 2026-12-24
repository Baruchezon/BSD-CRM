/* Private drawing sheets. Preview, print and PDF all use the same page geometry. */
(function () {
  "use strict";
  const make = (tag, cl, txt) => {
    const el = document.createElement(tag);
    if (cl) el.className = cl;
    if (txt) el.textContent = txt;
    return el;
  };
  function button(label, click, cl = "btn") {
    const b = make("button", cl, label);
    b.type = "button";
    b.onclick = click;
    return b;
  }
  function jpeg(cv) {
    return {
      src: cv.toDataURL("image/jpeg", 0.97),
      width: cv.width,
      height: cv.height,
    };
  }
  function canvas(w, h) {
    const c = make("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    return ctx;
  }
  // Preserve original drawing pixels in a separate PDF image object. Never capture the CRM.
  function picture(img, m, t) {
    const width = img.naturalWidth,
      height = img.naturalHeight;
    if (!m && img.src.startsWith("data:image/jpeg;base64,/9j/"))
      return { src: img.src, width, height };
    const ctx = canvas(width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const raster = () => {
      const data = jpeg(ctx.canvas);
      ctx.canvas.width = 1;
      return data;
    };
    if (!m) return raster();
    const g = window.EstateTools.geometry(
      m.points,
      m.mode,
      m.calibration,
      Number(m.metres),
    );
    if (m.width !== width || m.height !== height || !g)
      throw Error(
        t(
          "מידות השרטוט השתנו או שהמדידה אינה תקינה",
          "Invalid measurement or changed drawing size",
          "Μη έγκυρη μέτρηση",
        ),
      );
    const unit = t("מ׳", "m", "μ."),
      area = t("מ״ר", "m²", "τ.μ.");
    const fmt = (x) =>
      x.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: x < 0.01 ? 6 : 2,
      });
    const scale = Math.min(width, height) / 1000;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    function line(pts, color, fill) {
      ctx.beginPath();
      ctx.moveTo(...pts[0]);
      pts.slice(1).forEach((p) => ctx.lineTo(...p));
      if (fill) {
        ctx.closePath();
        ctx.fillStyle = "rgba(15,156,139,0.22)";
        ctx.fill();
      }
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 5 * scale;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3 * scale;
      ctx.stroke();
      pts.forEach(([x, y], i) => {
        ctx.beginPath();
        ctx.arc(x, y, 4 * scale, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = scale;
        ctx.stroke();
        if (pts.length > 24) return;
        const left = Math.min(width - 31 * scale, x + 4 * scale),
          top = Math.max(0, y - 24 * scale);
        ctx.fillStyle = color;
        ctx.fillRect(left, top, 27 * scale, 20 * scale);
        ctx.fillStyle = "#fff";
        ctx.font = "bold " + 14 * scale + "px Arial";
        ctx.textAlign = "center";
        ctx.fillText(String(i + 1), left + 13 * scale, top + 15 * scale);
      });
    }
    line(m.calibration, "#ac5107", false);
    line(m.points, "#006f65", m.mode === "area");
    const summary =
      m.mode === "area"
        ? t("שטח", "Area", "Εμβαδόν") +
          " " +
          fmt(g.value) +
          " " +
          area +
          "   ·   " +
          t("היקף", "Perimeter", "Περίμετρος") +
          " " +
          fmt(g.length) +
          " " +
          unit
        : t("אורך", "Length", "Μήκος") + " " + fmt(g.length) + " " + unit;
    return {
      ...raster(),
      summary:
        summary +
        "   ·   " +
        t("כיול", "Calibration", "Κλίμακα") +
        " " +
        m.metres +
        " " +
        unit,
    };
  }
  function layout(item, image, idx, count, opts) {
    const { code, t, lang, size, orientation } = opts,
      rtl = lang === "he";
    const wide =
      orientation === "auto"
        ? image.width > image.height * 1.14
        : orientation === "landscape";
    const [W, H] = wide ? [297, 210] : [210, 297],
      k = size === "A3" ? Math.SQRT2 : 1;
    const layers = [];
    const add = (data, x, y, w, h) =>
      layers.push({ ...data, x: x / W, y: y / H, w: w / W, h: h / H });
    const band = (top, h, draw) => {
      const ctx = canvas((W - 16) * 10, h * 10);
      ctx.scale(10, 10);
      ctx.direction = rtl ? "rtl" : "ltr";
      const w = W - 16,
        start = rtl ? w - 1 : 1,
        end = rtl ? 1 : w - 1;
      function write(s, y, font, max, color, bold = false, edge = false) {
        ctx.font = (bold ? "bold " : "") + font + "px Arial,sans-serif";
        ctx.textAlign = edge ? "end" : "start";
        ctx.fillStyle = color;
        ctx.fillText(
          String(s || "").replace(/[\r\n]/g, " "),
          edge ? end : start,
          y,
          max,
        );
      }
      draw(ctx, w, write);
      add(jpeg(ctx.canvas), 8, top, w, h);
    };
    const m = item.mark;
    const green = "#123e32",
      muted = "#3d5b52";
    band(6, 19, (c, w, write) => {
      write(item.title, 6, 4.9, w - 56, green, true);
      write(code + "    |    BSD", 6, 4.7, 51, green, true, true);
      write(item.info, 13.1, 3.35, w - 44, muted);
      write(
        rtl ? "עמוד " + (idx + 1) + " מתוך " + count : idx + 1 + " / " + count,
        13.1,
        3.7,
        35,
        muted,
        true,
        true,
      );
      c.fillStyle = "#ad843b";
      c.fillRect(0, 16, w, 0.48);
    });
    const footer = m ? 32 : 18,
      available = H - footer - 33;
    const factor = Math.min((W - 16) / image.width, available / image.height);
    const w = image.width * factor,
      h = image.height * factor;
    add(image, (W - w) / 2, 25 + (available - h) / 2, w, h);
    band(H - footer - 6, footer, (c, w, write) => {
      c.fillStyle = "#97aba3";
      c.fillRect(0, 1, w, 0.28);
      let y = 7;
      if (m) {
        write(
          (m.draft
            ? t("טיוטת מדידה", "Draft measurement", "Πρόχειρη μέτρηση")
            : t("מדידה שמורה", "Saved measurement", "Αποθηκευμένη μέτρηση")) +
            " · " +
            m.label,
          y,
          3.65,
          w - 2,
          green,
          true,
        );
        write(image.summary, y + 6.3, 4.35, w - 2, green, true);
        y += 14;
      }
      write(
        item.source || t("המקור לא צוין", "Source unavailable", "Χωρίς πηγή"),
        y,
        3.18,
        w - 2,
        muted,
      );
      write(
        t(
          "לשימוש פנימי בלבד  ·  העמוד מותאם לנייר. אין למדוד מההדפסה. יש לבדוק מול מסמך המקור.",
          "Internal use only  ·  Fitted to paper. Do not scale from this print. Check the original.",
          "Εσωτερική χρήση  ·  Χωρίς σταθερή κλίμακα. Ελέγξτε το πρωτότυπο.",
        ),
        y + 6.65,
        3.12,
        w - 2,
        green,
        true,
      );
    });
    return { wide, layers, W: W * k, H: H * k };
  }
  function pdf(pages) {
    const parts = [],
      offsets = [0];
    let n = 0;
    const write = (data) => {
      parts.push(data);
      n += data.length;
    };
    const start = (i) => {
        offsets[i] = n;
        write(i + " 0 obj\n");
      },
      end = () => write("endobj\n");
    const object = (i, data) => {
      start(i);
      write(data + "\n");
      end();
    };
    const stream = (i, meta, data) => {
      start(i);
      write("<< " + meta + " /Length " + data.length + " >>\nstream\n");
      write(data);
      write("\nendstream\n");
      end();
    };
    const f = (x) => x.toFixed(4);
    write("%PDF-1.4\n");
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    object(
      2,
      "<< /Type /Pages /Count " +
        pages.length +
        " /Kids [" +
        pages.map((_, i) => 3 + 5 * i + " 0 R").join(" ") +
        "] >>",
    );
    pages.forEach(({ W, H, layers }, i) => {
      const w = (W * 72) / 25.4,
        h = (H * 72) / 25.4,
        id = 3 + i * 5;
      object(
        id,
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " +
          f(w) +
          " " +
          f(h) +
          "] /Resources << /XObject << " +
          layers
            .map((_, j) => "/I" + j + " " + (id + 2 + j) + " 0 R")
            .join(" ") +
          " >> >> /Contents " +
          (id + 1) +
          " 0 R >>",
      );
      stream(
        id + 1,
        "",
        layers
          .map(
            (l, j) =>
              "q " +
              f(l.w * w) +
              " 0 0 " +
              f(l.h * h) +
              " " +
              f(l.x * w) +
              " " +
              f((1 - l.y - l.h) * h) +
              " cm /I" +
              j +
              " Do Q\n",
          )
          .join(""),
      );
      layers.forEach((l, j) => {
        if (!l.src.startsWith("data:image/jpeg;base64,")) throw Error("JPEG");
        const data = atob(l.src.split(",")[1]),
          bytes = new Uint8Array(data.length);
        for (let b = 0; b < data.length; b++) bytes[b] = data.charCodeAt(b);
        stream(
          id + 2 + j,
          "/Type /XObject /Subtype /Image /Width " +
            l.width +
            " /Height " +
            l.height +
            " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode",
          bytes,
        );
      });
    });
    const xref = n;
    write("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
    offsets
      .slice(1)
      .forEach((x) => write(String(x).padStart(10, "0") + " 00000 n \n"));
    write(
      "trailer\n<< /Size " +
        offsets.length +
        " /Root 1 0 R >>\nstartxref\n" +
        xref +
        "\n%%EOF\n",
    );
    return new Blob(parts, { type: "application/pdf" });
  }
  function pageNode(page) {
    const sheet = make("div", page.wide ? "epPage wide" : "epPage tall");
    sheet.style.cssText =
      "position:relative;background:white;aspect-ratio:" +
      page.W +
      "/" +
      page.H;
    for (const layer of page.layers) {
      const img = make("img");
      img.alt = "";
      img.src = layer.src;
      img.style.cssText =
        "position:absolute;max-width:none;max-height:none;left:" +
        100 * layer.x +
        "%;top:" +
        100 * layer.y +
        "%;width:" +
        100 * layer.w +
        "%;height:" +
        100 * layer.h +
        "%;border-radius:0";
      sheet.append(img);
    }
    return sheet;
  }
  // Render exactly the selection for both the print button and the browser print menu.
  function printDocument(pages, size) {
    const sheet = make("section");
    sheet.id = "epPrintPages";
    const style = make("style");
    style.textContent =
      "@media print { @page epTall {size:" +
      size +
      " portrait;margin:0} @page epWide {size:" +
      size +
      " landscape;margin:0} }";
    sheet.append(style);
    for (const page of pages) sheet.append(pageNode(page));
    document.body.append(sheet);
    return sheet;
  }
  function bind({ root, sb, t, lang, nodes, filter, itemFor, code, toast }) {
    const caption = t(
      "צפייה והדפסה · PDF",
      "Preview · Print · PDF",
      "Προβολή · Εκτύπωση · PDF",
    );
    const wait = t(
      "חלק מהתמונות לא נטענו. נסו שוב לאחר הטעינה.",
      "Images unavailable. Retry after loading.",
      "Αναμονή φόρτωσης εικόνων.",
    );
    const single = (group) =>
      button(caption, () => open(group), "btn epSingle");
    const gallery = nodes[0].closest(".gallery"),
      checks = new Map();
    if (filter && gallery) {
      const bar = make("div", "epBatch"),
        visible = () => nodes.filter((n) => !n.parentElement.hidden);
      const selected = () => nodes.filter((n) => checks.get(n)?.checked);
      const batch = button("", () => open(selected()), "primary epBatchGo");
      const update = () => {
        batch.textContent = caption + " (" + selected().length + ")";
        batch.disabled = !selected().length;
      };
      const choose = (group) => {
        for (const [node, c] of checks) c.checked = group.includes(node);
        update();
      };
      bar.append(
        button(
          t("בחירת הכול", "Select all", "Επιλογή όλων") +
            " (" +
            nodes.length +
            ")",
          () => choose(nodes),
        ),
        button(t("בחירת המוצגים", "Select visible", "Επιλογή ορατών"), () =>
          choose(visible()),
        ),
        button(t("ניקוי בחירה", "Clear", "Καθαρισμός"), () => choose([])),
        batch,
      );
      gallery.querySelector(".artGrid").before(bar);
      for (const n of nodes) {
        const label = make("label", "epChoice"),
          input = make("input");
        input.type = "checkbox";
        input.onchange = update;
        input.setAttribute("aria-label", n.getAttribute("aria-label"));
        checks.set(n, input);
        label.append(input, t("בחירה", "Select", "Επιλογή"));
        n.parentElement.querySelector("figcaption").append(label);
      }
      update();
    }
    for (const n of nodes)
      n.parentElement.querySelector("figcaption")?.append(single([n]));
    function open(group, mark = null) {
      if (!group.length || !root.isConnected || !group[0].isConnected) return;
      const items = group.map(itemFor);
      if (items.some((x) => !x.img?.naturalWidth)) {
        toast(wait);
        return;
      }
      if (mark) items[0].mark = mark;
      const dlg = make("dialog", "estateSheet epDialog"),
        top = make("div", "etBar"),
        options = make("div", "epOptions"),
        viewport = make("div", "epView"),
        notice = make("div", "epNotice"),
        status = make("div", "epStatus");
      status.setAttribute("role", "status");
      notice.textContent = t(
        "לשימוש פנימי · השרטוטים והתמונות עשויים לחשוף את פרטי הנכס.",
        "Internal use · Drawings and images may identify the property.",
        "Εσωτερική χρήση · Ενδέχεται να εμφανίζονται στοιχεία ακινήτου.",
      );
      const size = make("select"),
        orientation = make("select");
      size.setAttribute(
        "aria-label",
        t("גודל נייר", "Paper size", "Μέγεθος χαρτιού"),
      );
      orientation.setAttribute(
        "aria-label",
        t("כיוון הדפסה", "Orientation", "Προσανατολισμός"),
      );
      ["A4", "A3"].forEach((x) => size.add(new Option(x, x)));
      orientation.add(
        new Option(t("כיוון אוטומטי", "Auto orientation", "Αυτόματα"), "auto"),
      );
      orientation.add(
        new Option(t("לאורך", "Portrait", "Κατακόρυφα"), "portrait"),
      );
      orientation.add(
        new Option(t("לרוחב", "Landscape", "Οριζόντια"), "landscape"),
      );
      const saved = make("input");
      saved.type = "checkbox";
      const include = make("label", "epChoice");
      include.append(
        saved,
        t(
          "הוספת עמודים עם מדידות שמורות",
          "Add saved measurements as extra pages",
          "Σελίδες με αποθηκευμένες μετρήσεις",
        ),
      );
      include.hidden =
        !!mark || !items.some((x) => window.EstateTools.measurable(x.v));
      let index = 0,
        pages = [],
        url = null,
        frame = null,
        generation = 0,
        zoom = 1;
      const prev = button(t("הקודם", "Previous", "Προηγούμενο"), () =>
          show(index - 1),
        ),
        next = button(t("הבא", "Next", "Επόμενο"), () => show(index + 1));
      const pos = make("bdi", "epPosition");
      const magnify = button(t("הגדלה", "Zoom", "Μεγέθυνση"), () => {
        zoom = zoom === 1 ? 2 : zoom === 2 ? 4 : 1;
        render();
      });
      const fit = button(t("התאמה", "Fit", "Προσαρμογή"), () => {
        zoom = 1;
        render();
      });
      const download = make(
        "a",
        "primary epPDF",
        t("הורדת PDF", "Download PDF", "Λήψη PDF"),
      );
      const print = button(
        t("הדפסה", "Print", "Εκτύπωση"),
        async () => {
          const ver = generation;
          print.disabled = true;
          try {
            if (!frame) return;
            await Promise.all(
              Array.from(frame.querySelectorAll("img"), (img) => img.decode()),
            );
            if (!dlg.isConnected || ver !== generation) return;
            window.print();
          } catch {
            if (ver === generation)
              status.textContent = t(
                "ההדפסה לא נפתחה. אפשר להדפיס את קובץ ה PDF.",
                "Print the PDF instead.",
                "Εκτυπώστε το PDF.",
              );
          } finally {
            if (ver === generation) print.disabled = false;
          }
        },
        "btn epPrint",
      );
      top.append(
        make(
          "b",
          null,
          code +
            " · " +
            t("תצוגה לפני הדפסה", "Print preview", "Προεπισκόπηση"),
        ),
        download,
        print,
        button(
          t("סגירה", "Close", "Κλείσιμο"),
          () => dlg.close(),
          "btn epClose",
        ),
      );
      options.append(size, orientation, include);
      const pager = make("div", "epNav");
      pager.append(prev, pos, next, magnify, fit);
      dlg.setAttribute("aria-label", caption);
      dlg.append(top, options, notice, status, viewport, pager);
      document.body.classList.add("epPrinting");
      root.append(dlg);
      dlg.showModal();
      function render() {
        const page = pages[index];
        if (!page || !viewport.clientWidth) return;
        const node = pageNode(page),
          r = page.W / page.H;
        node.style.width =
          Math.max(
            1,
            Math.min(
              viewport.clientWidth - 14,
              (viewport.clientHeight - 14) * r,
            ) * zoom,
          ) + "px";
        viewport.replaceChildren(node);
        viewport.scrollTop = viewport.scrollLeft = 0;
      }
      function show(i) {
        if (!pages[i]) return;
        index = i;
        zoom = 1;
        prev.disabled = i === 0;
        next.disabled = i + 1 >= pages.length;
        pos.textContent = i + 1 + " / " + pages.length;
        render();
      }
      function revoke() {
        if (url) URL.revokeObjectURL(url);
        url = null;
        frame?.remove();
        frame = null;
        download.removeAttribute("href");
      }
      async function build() {
        const gen = ++generation;
        revoke();
        pages = [];
        viewport.replaceChildren();
        download.hidden = true;
        print.disabled = prev.disabled = next.disabled = true;
        pos.textContent = "";
        const list = [];
        status.textContent = t(
          "מכין עמודים",
          "Preparing pages",
          "Προετοιμασία",
        );
        try {
          const marks = [];
          if (saved.checked) {
            const ids = items
              .filter((x) => window.EstateTools.measurable(x.v))
              .map((x) => x.v.id);
            for (let start = 0; start < ids.length; start += 50) {
              for (let offset = 0; ; offset += 200) {
                const { data, error } = await sb
                  .from("estate_measurements")
                  .select(
                    "id,visual_id,label,mode,width,height,calibration,metres,points",
                  )
                  .in("visual_id", ids.slice(start, start + 50))
                  .order("created_at")
                  .order("id")
                  .range(offset, offset + 199);
                if (gen !== generation) return;
                if (error) throw error;
                marks.push(...data);
                if (data.length < 200) break;
              }
            }
          }
          for (const it of items) {
            list.push(it);
            if (it.v)
              for (const row of marks)
                if (row.visual_id === it.v.id) list.push({ ...it, mark: row });
          }
          const opts = {
            code,
            lang,
            t,
            size: size.value,
            orientation: orientation.value,
          };
          for (const [i, it] of list.entries()) {
            if (gen !== generation || !dlg.isConnected) return;
            const pic = picture(it.img, it.mark, t);
            pages.push(layout(it, pic, i, list.length, opts));
            if (i % 3 === 2)
              await new Promise((resolve) => setTimeout(resolve, 0));
          }
          if (gen !== generation || !dlg.isConnected) return;
          const blob = pdf(pages);
          frame = printDocument(pages, size.value);
          url = URL.createObjectURL(blob);
          download.href = url;
          const ref =
            group.length === 1
              ? "_" + String(nodes.indexOf(group[0]) + 1).padStart(2, "0")
              : "";
          download.download =
            code +
            "_Drawings" +
            ref +
            (mark ? "_Measurement" : "") +
            "_" +
            size.value +
            ".pdf";
          download.hidden = false;
          print.disabled = false;
          status.textContent =
            saved.checked && !marks.length
              ? t(
                  "לא נמצאו מדידות שמורות לפריטים שנבחרו",
                  "No saved measurements for this selection",
                  "Δεν βρέθηκαν μετρήσεις",
                )
              : "";
          show(0);
        } catch (e) {
          if (gen !== generation) return;
          pages = [];
          status.textContent = t(
            "הכנת העמודים נכשלה. בדקו שהקבצים והמדידות זמינים.",
            "Could not prepare pages. Check images and measurements.",
            "Αποτυχία δημιουργίας σελίδων.",
          );
        }
      }
      size.onchange = orientation.onchange = saved.onchange = build;
      const resizer = new ResizeObserver(render);
      resizer.observe(viewport);
      const observer = new MutationObserver(() => {
        if (!dlg.isConnected) {
          generation++;
          revoke();
          document.body.classList.remove("epPrinting");
          resizer.disconnect();
          observer.disconnect();
        }
      });
      observer.observe(root, { childList: true });
      dlg.onclose = () => dlg.remove();
      build();
    }
    return { open, button: single };
  }
  window.EstatePrint = { bind };
})();
