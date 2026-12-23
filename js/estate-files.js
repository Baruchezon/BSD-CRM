(() => {
  const base = new URL(".", document.currentScript.src);
  async function start(ctx) {
    try {
      const { tour } = await import(new URL("estate-tour.js?v=touch23", base));
      if (ctx.root.isConnected && ctx.img) await tour(ctx);
    } catch {
      alert(
        ctx.t(
          "לא ניתן לפתוח סיור. יש לבדוק חיבור וטעינת השרטוט.",
          "Tour unavailable. Check the drawing.",
          "Δεν είναι διαθέσιμο.",
        ),
      );
    }
  }
  async function bind({ root, sb, t, asset, visuals, edit, auto }) {
    const box = root.querySelector("#estateFiles");
    if (!box) return;
    const add = (par, tag, text, cls = "") => {
      let n = document.createElement(tag);
      n.textContent = text;
      n.className = cls;
      par.append(n);
      return n;
    };
    const link = (par, name, id, folder = true) => {
      if (!/^[a-zA-Z0-9_-]{10,150}$/.test(id || "")) return;
      const a = add(par, "a", name, "btn");
      a.href =
        "https://drive.google.com/" +
        (folder ? "drive/folders/" : "open?id=") +
        id;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    };
    const tours = add(box, "div", ""),
      files = add(box, "div", "");
    const ids = visuals.map((v) => v.id);
    if (ids.length)
      (async () => {
        const { data } = await sb
          .from("estate_tours")
          .select("visual_id")
          .in("visual_id", ids);
        if (!box.isConnected || !Array.isArray(data)) return;
        for (const { visual_id: id } of data) {
          const v = visuals.find((a) => a.id === id);
          if (!v) continue;
          const b = add(
            tours,
            "button",
            t("סיור תלת ממדי", "3D tour", "Περιήγηση 3D") + " · " + v.title,
            "primary",
          );
          b.type = "button";
          b.onclick = async () => {
            b.disabled = true;
            try {
              const { data } = await sb
                .from("estate_visuals")
                .select("image")
                .eq("asset_id", asset.id)
                .eq("id", id)
                .single();
              const img = new Image();
              img.src = data.image;
              await img.decode();
              if (box.isConnected) await start({ root, sb, t, img, v });
            } catch {
              if (b.isConnected)
                alert(t("השרטוט לא נטען", "Drawing unavailable", "Σφάλμα"));
            } finally {
              b.disabled = false;
            }
          };
          if (auto && data.length === 1) b.click();
        }
      })().catch(() => {});
    if (!edit) return;
    const names = [
      t("שרטוטים ותוכניות", "Drawings", "Σχέδια"),
      t("דוחות שמאי ודוחות אפס", "Valuation & feasibility", "Εκτιμήσεις"),
      t("תב״ע והיתרים", "Zoning and permits", "Άδειες"),
      t("הסכמים ומסמכי זכויות", "Rights & agreements", "Συμφωνίες"),
      t("תמונות והדמיות", "Photos & renders", "Εικόνες"),
      t("בדיקות והשוואות", "Checks", "Έλεγχοι"),
    ];
    async function refresh(n = 0, old = null) {
      if (!box.isConnected) return;
      const { data, error } = await sb
        .from("estate_deal_files")
        .select("asset_id,folder,sections,inventory,last_scan,issue")
        .eq("asset_id", asset.id)
        .range(0, 0);
      if (!box.isConnected) return;
      const job = data?.find((x) => x.asset_id === asset.id);
      files.replaceChildren();
      if (error || !job) {
        add(
          files,
          "small",
          t("אין מידע על תיק הדרייב", "Drive unavailable", "Μη διαθέσιμο"),
        );
        return;
      }
      const { folder, sections, inventory, last_scan, issue } = job;
      link(
        files,
        t("פתיחת תיק העסקה בדרייב", "Open Drive folder", "Άνοιγμα Drive"),
        folder,
      );
      if (issue)
        add(
          files,
          "p",
          issue === "check_connection"
            ? t(
                "הסנכרון עם דרייב ממתין לחידוש החיבור. הרשימה עשויה להיות חלקית.",
                "Drive connection needs attention. List may be incomplete.",
                "Απαιτείται επανασύνδεση.",
              )
            : t(
                "יש לבדוק את שיוך התיקיות",
                "Verify folder assignment",
                "Ελέγξτε τους φακέλους",
              ),
          "doubt",
        );
      if (!folder && !issue)
        add(
          files,
          "small",
          t("פותח תיק עסקה…", "Opening folder…", "Δημιουργία φακέλου…"),
        );
      if (
        n < 12 &&
        ((!folder && !issue) || (old && last_scan === old && !issue))
      )
        setTimeout(() => refresh(n + 1, old).catch(() => {}), 3000);
      if (!folder) return;
      let detail = add(files, "details", ""),
        summary = add(detail, "summary", "");
      names.forEach((name, i) => link(detail, name, sections[i]));
      const rescan = add(
        detail,
        "button",
        t("סריקה חוזרת", "Scan again", "Σάρωση"),
        "btn",
      );
      rescan.type = "button";
      rescan.onclick = async () => {
        rescan.disabled = true;
        try {
          const result = await sb.rpc("rescan_estate", { deal: asset.id });
          if (result.error) throw result.error;
          rescan.textContent = result.data
            ? t("ממתין לסריקה", "Scan requested", "Αναμονή")
            : t("יש להמתין לסריקה הבאה", "Please wait", "Περιμένετε");
          setTimeout(() => refresh(0, last_scan).catch(() => {}), 6500);
        } catch {
          rescan.disabled = false;
          rescan.textContent = t("ניסיון חוזר", "Retry", "Ξανά");
        }
      };
      if (last_scan)
        add(
          detail,
          "p",
          t("סריקה אחרונה", "Last scan", "Σάρωση") +
            " · " +
            new Date(last_scan).toLocaleString(),
        );
      const groups = new Map();
      for (const file of inventory)
        for (const f of file.facts || []) {
          const key =
            f.name +
            " · " +
            (f.unit || t("יחידה לא צוינה", "Unit unspecified", "Χωρίς μονάδα"));
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push({ file, f });
        }
      let count = 0;
      const report = add(detail, "div", "");
      for (const [key, items] of groups) {
        if (
          new Set(items.map((x) => x.file.id)).size < 2 ||
          new Set(items.map((x) => x.f.value)).size < 2
        )
          continue;
        count++;
        const part = add(report, "details", "");
        add(
          part,
          "summary",
          key +
            " · " +
            t("ערכים שונים לבדיקה", "Check differing values", "Έλεγχος τιμών"),
          "doubt",
        );
        for (const { file, f } of items) {
          link(part, file.name, file.id, false);
          add(
            part,
            "p",
            f.value +
              " · " +
              (f.unit || "") +
              " · " +
              f.line +
              " · " +
              t("מקטע", "Section", "Τμήμα") +
              " " +
              f.page,
          );
        }
      }
      summary.textContent =
        t("תיקיות ומסמכים", "Folders & documents", "Φάκελοι") +
        " · " +
        inventory.length +
        "  |  " +
        t("פערים אפשריים", "Potential differences", "Πιθανές διαφορές") +
        " · " +
        (count || "…");
      add(
        detail,
        "p",
        t(
          "השוואה ראשונית של טקסט. יש לבדוק מקור, תאריך, יחידות והתאמה לאותה דירה. סריקה חלקית אינה אישור להתאמה.",
          "Check the source, dates and units. A partial scan cannot establish agreement.",
          "Ελέγξτε τις πηγές και τις μονάδες.",
        ),
      );
      for (const file of inventory) {
        let part = add(detail, "details", "");
        add(
          part,
          "summary",
          file.name +
            " · " +
            (file.state === "indexed"
              ? t("חילוץ טקסט", "Text extracted", "Κείμενο")
              : t("נדרשת בדיקה", "Review needed", "Έλεγχος")),
        );
        link(part, t("מקור", "Source", "Πηγή"), file.id, false);
        for (const f of file.facts || [])
          add(
            part,
            "p",
            f.name +
              " · " +
              f.value +
              " " +
              (f.unit || "") +
              " · " +
              f.line +
              " · " +
              t("מקטע", "Section", "Τμήμα") +
              " " +
              f.page,
          );
      }
    }
    await refresh();
  }
  window.EstateFiles = { start, bind };
})();
