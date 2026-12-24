(() => {
  const base = new URL(".", document.currentScript.src);
  async function start(ctx) {
    try {
      const { tour } = await import(
        new URL("estate-tour.js?v=building2312a", base)
      );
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
    tours.className = "estateRoute";
    const candidates = visuals.filter((v) =>
      ["floor", "site"].includes(v.category),
    );
    if (candidates.length)
      (async () => {
        add(
          tours,
          "h2",
          t("סיור וירטואלי", "Virtual tour", "Εικονική περιήγηση"),
        );
        const status = add(
          tours,
          "small",
          t("טוען קומות…", "Loading floors…", "Φόρτωση…"),
        );
        const levels = [],
          rooms = [];
        const ids = candidates.map((v) => v.id);
        for (let i = 0; i < ids.length; i += 60) {
          const part = ids.slice(i, i + 60);
          const [plans, scales] = await Promise.all([
            sb
              .from("estate_tours")
              .select(
                "visual_id,unit:plan->>unit,level:plan->>level,stops:plan->stops,whole:plan->levelPlan->>level,common:plan->levelPlan->stops",
              )
              .in("visual_id", part),
            sb
              .from("estate_drawing_scales")
              .select("visual_id")
              .in("visual_id", part),
          ]);
          if (!box.isConnected) return;
          if (plans.error || scales.error) throw Error();
          for (const v of candidates.filter((v) => part.includes(v.id))) {
            const p = plans.data.find((x) => x.visual_id === v.id);
            const detailed = p?.unit != null;
            if (detailed)
              rooms.push({
                v,
                label:
                  t("דירה ", "Unit ", "Διαμέρισμα ") +
                  p.unit +
                  " · " +
                  t("קומה ", "Floor ", "Όροφος ") +
                  p.level,
                unit: true,
              });
            if (!scales.data.some((x) => x.visual_id === v.id)) continue;
            const level = detailed ? p.whole : p?.level;
            const label =
              level == null
                ? v.title
                : level === "roof"
                  ? t("גג", "Roof", "Στέγη")
                  : Number(level) === -1
                    ? t("מרתף", "Basement", "Υπόγειο")
                    : Number(level) === 0
                      ? t("קרקע", "Ground", "Ισόγειο")
                      : t("קומה ", "Floor ", "Όροφος ") + level;
            levels.push({
              v,
              label,
              order:
                level === "roof" ? 999 : level == null ? v.seq : Number(level),
              whole: detailed,
              stops: (detailed ? p.common : p?.stops) || [],
            });
          }
        }
        levels.sort((a, b) => a.order - b.order);
        const pages = [...levels, ...rooms];
        if (!pages.length) {
          status.textContent = t(
            "נדרשת תוכנית בקנה מידה לסיור",
            "Calibrate a drawing first",
            "Χρειάζεται βαθμονόμηση",
          );
          return;
        }
        const bar = add(tours, "div", "", "routeStrip");
        const shortcuts = add(tours, "div", "", "routeStrip");
        const choices = [];
        let pending = false;
        async function open(page, key, previous) {
          if (pending || !box.isConnected) return;
          pending = true;
          const v = page.v;
          const msg = previous?.querySelector(".routeState") || status;
          msg.textContent = t("טוען…", "Loading…", "Φόρτωση…");
          try {
            const { data, error } = await sb
              .from("estate_visuals")
              .select("image")
              .eq("asset_id", asset.id)
              .eq("id", v.id)
              .single();
            if (error || !data?.image) throw Error();
            const img = new Image();
            img.src = data.image;
            await img.decode();
            if (!box.isConnected || (previous && !previous.open)) return;
            const { tour } = await import(
              new URL("estate-tour.js?v=building2312a", base)
            );
            if (!box.isConnected || (previous && !previous.open)) return;
            previous?.close();
            const route = { levels, pages, choices, page, key, open };
            await tour({ root, sb, t, img, v, route });
            status.textContent = "";
          } catch {
            msg.textContent = t(
              "הטעינה נכשלה. אפשר לנסות שוב.",
              "Could not load. Retry.",
              "Αποτυχία φόρτωσης",
            );
          } finally {
            pending = false;
          }
        }
        function choice(parent, page, label, key, cls = "btn") {
          const b = add(parent, "button", label, cls);
          b.type = "button";
          b.onclick = () => open(page, key);
          choices.push({ label, page, key });
        }
        for (const p of levels) choice(bar, p, p.label);
        for (const p of rooms) choice(shortcuts, p, p.label, null, "primary");
        for (const [key, label] of [
          ["stairs", t("חדר מדרגות", "Stairs", "Σκάλες")],
          ["yard", t("חצר", "Yard", "Αυλή")],
          ["lobby", t("לובי", "Lobby", "Λόμπι")],
          ["lift", t("מעלית", "Lift", "Ασανσέρ")],
          ["parking", t("חניון", "Parking", "Στάθμευση")],
          ["terrace", t("מרפסת גג", "Roof terrace", "Βεράντα")],
        ]) {
          const p =
            levels.find(
              (p) => p.order === 0 && p.stops.some((s) => s[0] === key),
            ) || levels.find((p) => p.stops.some((s) => s[0] === key));
          if (p) choice(shortcuts, p, label, key);
        }
        status.textContent = "";
        if (auto) await open(rooms[0] || levels[0]);
      })().catch(() => {
        if (tours.isConnected)
          tours.querySelector("small").textContent = t(
            "טעינת הקומות נכשלה. יש לרענן.",
            "Refresh to retry.",
            "Ανανεώστε.",
          );
      });
    if (!edit) return;
    const names = [
      t("שרטוטים ותוכניות", "Drawings", "Σχέδια"),
      t("דוחות שמאי ודוחות אפס", "Valuation & feasibility", "Εκτιμήσεις"),
      t("תב״ע והיתרים", "Zoning and permits", "Άδειες"),
      t("הסכמים ומסמכי זכויות", "Rights & agreements", "Συμφωνίες"),
      t("תמונות והדמיות", "Photos & renders", "Εικόνες"),
      t("בדיקות והשוואות", "Checks", "Έλεγχοι"),
    ];
    const renew = add(
      box,
      "button",
      t("חידוש החיבור לדרייב", "Reconnect Google", "Σύνδεση Google"),
      "primary",
    );
    renew.type = "button";
    renew.hidden = true;
    renew.onclick = () =>
      root.querySelector(".er-reports [data-drive-renew]")?.click();
    let snapshot = "",
      version = 0,
      online = false;
    box.addEventListener("driveSnapshot", ({ detail: { f, h, connected } }) => {
      if (!box.isConnected) return;
      const action = root.querySelector(".er-reports [data-drive-renew]");
      renew.hidden = !(
        ["DRIVE_AUTH_REQUIRED","DRIVE_SELECTION_REQUIRED","DRIVE_CONNECTED","DRIVE_UNAVAILABLE"].includes(h?.status) && action?.dataset.admin === "true"
      );
      if (action) renew.textContent = action.textContent;
      const wasOnline = online;
      online = connected;
      if (!f || f.asset_id !== asset.id) return;
      const key = JSON.stringify([
        f.folder,
        f.sections,
        f.issue,
        f.last_scan,
        f.inventory.map((x) => [x.id, x.modified, x.name, x.section]),
        h?.status,
        online,
      ]);
      if (key !== snapshot) {
        snapshot = key;
        refresh(0, null, f).catch(() => {});
      }
      if (online && !wasOnline && f.issue === "check_connection") {
        Promise.resolve(sb.rpc("rescan_estate", { deal: asset.id })).catch(
          () => {},
        );
      }
    });
    async function refresh(n = 0, old = null, current = null) {
      if (!box.isConnected) return;
      const token = ++version;
      const { data, error } = current
        ? { data: [current] }
        : await sb
            .from("estate_deal_files")
            .select("asset_id,folder,sections,inventory,last_scan,issue")
            .eq("asset_id", asset.id)
            .range(0, 0);
      if (!box.isConnected) return;
      if (token !== version) return;
      const expanded = files.querySelector("details")?.open;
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
      if (issue && (!online || issue !== "check_connection"))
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
      if (
        online &&
        (issue === "check_connection" || (!issue && !last_scan && folder))
      )
        add(
          files,
          "small",
          t(
            "דרייב מחובר · ממתין לסריקה ראשונה",
            "Connected · awaiting scan",
            "Αναμονή σάρωσης",
          ),
        );
      if (!issue && last_scan)
        add(
          files,
          "small",
          t("סריקה אחרונה", "Last scan", "Σάρωση") +
            " · " +
            new Date(last_scan).toLocaleString(),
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
      detail.open = !!expanded;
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
        (count || (issue || !last_scan ? "…" : "0"));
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

