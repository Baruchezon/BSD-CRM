import { finishes } from "./estate-light.js?v=touch23";
import * as T from "./estate-3d-lib.js?v=touch23";
import { construct } from "./estate-model.js?v=building2312a";
function draft(img, ppm) {
  const c = document.createElement("canvas"),
    s = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight)),
    W = (c.width = Math.round(img.naturalWidth * s)),
    H = (c.height = Math.round(img.naturalHeight * s)),
    g = c.getContext("2d");
  g.drawImage(img, 0, 0, W, H);
  const data = g.getImageData(0, 0, W, H).data,
    px = s * ppm,
    unit = 100 / px,
    walls = [],
    mask = new Uint8Array(W * H);
  if (px < 10 || px > 350) return null;
  for (let i = 0; i < mask.length; i++) {
    let r = data[4 * i],
      green = data[4 * i + 1],
      b = data[4 * i + 2];
    mask[i] =
      data[4 * i + 3] > 140 &&
      (Math.max(r, green, b) < 92 || (green < 100 && Math.abs(r - b) > 78))
        ? 1
        : 0;
  }
  for (const h of [true, false]) {
    const m = h ? W : H,
      n = h ? H : W,
      at = (x, y) => mask[h ? y * W + x : x * W + y],
      min = Math.max(2, Math.round(px * 0.085));
    let active = [];
    for (let y = 0; y < n; y++) {
      let row = [];
      for (let x = 0; x < m;) {
        if (!at(x, y)) {
          x++;
          continue;
        }
        let a = x;
        while (x < m && at(x, y)) x++;
        if (x - a < px * 0.62) continue;
        let last = active.find(
          (o) =>
            !o.used &&
            Math.min(o.end, x) - Math.max(o.a, a) >=
              0.73 * Math.max(x - a, o.end - o.a),
        );
        if (last) {
          last.used = true;
          row.push({
            a: Math.max(last.a, a),
            end: Math.min(last.end, x),
            y: last.y,
          });
        } else row.push({ a, end: x, y });
      }
      for (const v of active)
        if (
          !v.used &&
          y - v.y >= min &&
          y - v.y <= px * 0.5 &&
          v.end - v.a >= px * 0.6
        )
          walls.push([
            h ? "h" : "v",
            v.y * unit,
            (y - v.y) * unit,
            v.a * unit,
            v.end * unit,
          ]);
      active = row;
    }
  }
  if (walls.length < 4 || walls.length > 700) return null;
  const bounds = [0, 0, W * unit, H * unit];
  return {
    bounds,
    walls,
    ceiling: 270,
    objects: [],
    stops: [],
    floor: [bounds],
    draft: true,
    origin: [0, 0],
  };
}
export async function tour({ root, sb, img, v, t, manual, local, route }) {
  const d = document.createElement("dialog");
  d.className = "walk";
  root.append(d);
  const el = (tag, par, txt = "", cls = "") => {
    const o = document.createElement(tag);
    o.textContent = txt;
    o.className = cls;
    par.append(o);
    return o;
  };
  const button = (par, txt, fn) => {
    const b = el("button", par, txt);
    b.type = "button";
    b.onclick = fn;
    return b;
  };
  const bar = el("div", d, "", "walkHead"),
    brand = el("b", bar, "BSD  |  360°"),
    title = el("strong", bar, v.title);
  const body = el("div", d, "", "walkBody"),
    notice = el(
      "p",
      body,
      t("בונה מודל מהתוכנית…", "Building model…", "Κατασκευή μοντέλου…"),
      "walkMessage",
    );
  if (!local)
    button(bar, t("סגירה ×", "Close ×", "Κλείσιμο ×"), () => d.close());
  if (route) {
    const { page, pages, levels, choices, open } = route;
    const nav = el("div", d, "", "routeSelector");
    body.before(nav);
    const choose = el("select", nav);
    choose.setAttribute(
      "aria-label",
      t("קומה או אזור", "Floor or area", "Όροφος ή περιοχή"),
    );
    choices.forEach(({ label, page: item, key }, i) => {
      const o = el("option", choose, label);
      o.value = String(i);
      o.selected = page === item && !key;
    });
    choose.onchange = () => {
      const next = choices[choose.selectedIndex];
      choose.selectedIndex = pages.indexOf(page);
      const target =
        next.key && page.stops?.some((stop) => stop[0] === next.key)
          ? page
          : next.page;
      open(target, next.key, d);
    };
    const index = levels.findIndex((x) => x.v.id === page.v.id);
    for (const [offset, label] of [
      [1, t("קומה מעל", "Up", "Πάνω")],
      [-1, t("קומה מתחת", "Down", "Κάτω")],
    ]) {
      const dest = levels[index + offset];
      if (index >= 0 && dest) button(nav, label, () => open(dest, "stairs", d));
    }
    const alt = pages.find((x) => x.v.id === page.v.id && x !== page);
    if (alt)
      button(
        nav,
        alt.unit ? alt.label : t("כל הקומה", "Entire floor", "Όλος ο όροφος"),
        () => open(alt, null, d),
      );
    el("span", nav, "", "routeState").setAttribute("role", "status");
  }
  d.showModal();
  let renderer,
    scene,
    obs,
    raf,
    ro,
    abort = new AbortController();
  function dispose() {
    if (abort.signal.aborted) return;
    abort.abort();
    cancelAnimationFrame(raf);
    obs?.disconnect();
    ro?.disconnect();
    scene?.traverse((o) => {
      if (o.isReflector) o.getRenderTarget().dispose();
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose();
      o.shadow?.dispose();
    });
    renderer?.dispose();
    renderer?.forceContextLoss();
    d.remove();
  }
  d.onclose = dispose;
  obs = new MutationObserver(() => {
    if (!d.isConnected) dispose();
  });
  obs.observe(root, { childList: true });
  try {
    if (!img?.naturalWidth) await img.decode();
    let p = local?.plan,
      ppm = local?.ppm;
    if (!p) {
      const [s, m] = await Promise.all([
        sb
          .from("estate_drawing_scales")
          .select("visual_id,width,height,ppm,sheet,denominator,dimensions")
          .eq("visual_id", v.id)
          .range(0, 0),
        sb
          .from("estate_tours")
          .select("plan")
          .eq("visual_id", v.id)
          .range(0, 0),
      ]);
      if (s.error || m.error) throw Error("query");
      const scale = window.EstateScale.validate(
        s.data[0],
        img.naturalWidth,
        img.naturalHeight,
      );
      if (s.data.length && !scale) throw Error("scale");
      p = scale && m.data[0]?.plan;
      if (route?.page.whole) p = p?.levelPlan;
      ppm = p ? scale.ppm : manual || scale?.ppm;
    }
    if (!d.isConnected || !d.open) return;
    if (!ppm) {
      notice.textContent = t(
        "יש לכייל דרך מדידה ושטחים ולפתוח משם את הסיור.",
        "Calibrate in Measure drawing, then open 3D there.",
        "Βαθμονομήστε πρώτα τη μέτρηση.",
      );
      return;
    }
    if (!p) p = draft(img, ppm);
    if (!p && route) throw Error("No reliable geometry");
    if (!p) {
      notice.textContent = t(
        "אין מספיק קירות ברורים בשכבה זו. נדרשת תוכנית אדריכלית ברורה.",
        "Cannot detect reliable walls. Use a clear floor plan.",
        "Απαιτείται καθαρή κάτοψη.",
      );
      return;
    }
    const wrap = el("div", body, "", "walkStage"),
      panel = el("div", body, "", "walkPanel");
    const maps = await finishes(p.draft);
    if (!d.open || !d.isConnected) return;
    const model = construct(p, img, maps);
    scene = model.scene;
    const { camera, ceil, allowed, sun, light } = model;
    renderer = new T.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    const c = renderer.domElement;
    wrap.append(c);
    c.tabIndex = 0;
    notice.remove();
    const names = {
      stairs: t("חדר מדרגות", "Stairs", "Σκάλες"),
      lift: t("מעלית", "Lift", "Ασανσέρ"),
      yard: t("חצר", "Yard", "Αυλή"),
      garden: t("גינה", "Garden", "Κήπος"),
      terrace: t("מרפסת גג", "Roof terrace", "Βεράντα"),
      roof: t("גג", "Roof", "Στέγη"),
      lobby: t("לובי", "Lobby", "Λόμπι"),
      parking: t("חניון", "Parking", "Στάθμευση"),
      driveway: t("דרך גישה", "Access drive", "Πρόσβαση"),
      path: t("שביל כניסה", "Entrance path", "Είσοδος"),
      window: t("חלון הסלון", "Living window", "Παράθυρο"),
      balcony: t("המרפסת", "Terrace", "Βεράντα"),
      square: t("מבט לכיכר", "Roundabout", "Πλατεία"),
      kview: t("חלון המטבח", "Kitchen view", "Θέα κουζίνας"),
      living: t("סלון", "Living", "Σαλόνι"),
      entry: t("כניסה", "Entry", "Είσοδος"),
      dining: t("פינת אוכל", "Dining", "Τραπεζαρία"),
      kitchen: t("מטבח", "Kitchen", "Κουζίνα"),
      bath: t("חדר רחצה", "Bath", "Μπάνιο"),
      wc: t("שירותי אורחים", "Guest WC", "WC"),
      master: t("חדר הורים", "Main bedroom", "Κύριο δωμάτιο"),
      ensuite: t("רחצת הורים", "Shower", "Ντους"),
      bedroom: t("חדר שינה", "Bedroom", "Δωμάτιο"),
      safe: t("ממ״ד", "Safe room", "Ασφαλές δωμάτιο"),
    };
    for (const [key] of p.stops)
      if (/^unit[0-9]+$/.test(key))
        names[key] = t("דירה ", "Unit ", "Διαμέρισμα ") + key.slice(4);
    const overview = t("מבט על", "Overview", "Κάτοψη");
    title.textContent = p.draft
      ? (route?.page.label || v.title) +
        " · " +
        t("המחשה", "Illustration", "Ενδεικτικό")
      : t("דירה ", "Unit ", "Διαμέρισμα ") +
        p.unit +
        "  ·  " +
        t("קומה ", "Floor ", "Όροφος ") +
        p.level;
    const badge = el("div", wrap, "", "walkBadge"),
      hint = el("small", wrap, "", "walkHint");
    const buttons = el("div", panel, "", "walkButtons"),
      map = el("canvas", panel, "", "walkMap"),
      info = el(
        "small",
        panel,
        p.schematic
          ? t(
              "המחשה לפי תוכנית מוצעת. קירות, פתחים, מדרגות ופיתוח חוץ משוערים. המפה מציגה את השרטוט המקורי.",
              "Illustration of the proposed plan. Walls, openings, stairs and landscaping are approximate. See original plan below.",
              "Ενδεικτική απεικόνιση. Συμβουλευτείτε το σχέδιο.",
            )
          : p.draft
            ? t(
                "טיוטה לפי פסים עבים בשרטוט. גובה משוער 2.70 מ׳. פתחים וחדרים לא אומתו. לחצו במפה כדי להיכנס.",
                "Draft based on thick lines. Assumed height 2.70 m. Openings not verified. Tap the map.",
                "Προσχέδιο. Ύψος 2,70 μ. Επιλέξτε στην κάτοψη.",
              )
            : t(
                "הדמיה לפי תוכנית מוצעת. הנוף משוער לפי תצלום אוויר ומפת החלקה. גבהים, ריהוט וגמר להמחשה.",
                "Proposed plan. Approximate surroundings based on aerial imagery. Heights and finishes are illustrative.",
                "Προτεινόμενη κάτοψη. Ενδεικτικά υλικά και ανοίγματα.",
              ),
      );
    const [l, n, r, b] = p.bounds,
      wide = r - l,
      tall = b - n,
      cx = (l + r) / 2,
      cz = (n + b) / 2;
    map.width = 540;
    map.height = Math.round((540 * tall) / wide);
    const ctx = map.getContext("2d");
    const [ox, oy] = p.origin,
      F = 540 / wide;
    let over = true,
      yaw = 0,
      pitch = 0,
      orbit = 0.24,
      angle = 1.05,
      zoom = 1,
      X = cx,
      Z = cz,
      current = -1,
      waiting = false,
      drag = null;
    if (local) d.oncancel = (e) => e.preventDefault();
    const pad = el("div", wrap, "", "walkPad");
    const lenses = el("div", wrap, "", "walkLens");
    let offsetX = 0,
      offsetY = 0;
    const shrink = button(lenses, "−", () => magnify(1 / 1.25));
    const home = button(lenses, "100%", () => {
      if (over) zoom = 0.85;
      offsetX = offsetY = 0;
      magnify(1 / camera.zoom);
    });
    const enlarge = button(lenses, "+", () => magnify(1.25));
    for (const [b, label] of [
      [shrink, t("הקטנה", "Zoom out", "Σμίκρυνση")],
      [home, t("איפוס זום", "Reset zoom", "Επαναφορά ζουμ")],
      [enlarge, t("הגדלה", "Zoom in", "Μεγέθυνση")],
    ]) {
      b.title = label;
      b.setAttribute("aria-label", label);
    }
    function project() {
      const w = wrap.clientWidth,
        h = wrap.clientHeight;
      if (!w || !h) return;
      const limit = Math.max(0, (camera.zoom - 1) / 2);
      offsetX = Math.min(limit, Math.max(-limit, offsetX));
      offsetY = Math.min(limit, Math.max(-limit, offsetY));
      if (over && (offsetX || offsetY))
        camera.setViewOffset(w, h, w * offsetX, h * offsetY, w, h);
      else camera.clearViewOffset();
      home.textContent = Math.round(camera.zoom * 100) + "%";
      update();
    }
    function magnify(ratio, from, to = from) {
      const w = wrap.clientWidth,
        h = wrap.clientHeight;
      if (!w || !h) return;
      const old = camera.zoom;
      camera.zoom = Math.max(
        over ? 0.55 : 0.72,
        Math.min(over ? 6 : 4, old * ratio),
      );
      if (over) {
        const k = camera.zoom / old;
        offsetX *= k;
        offsetY *= k;
        if (from) {
          offsetX += (from[0] / w - 0.5) * k - (to[0] / w - 0.5);
          offsetY += (from[1] / h - 0.5) * k - (to[1] / h - 0.5);
        }
      } else if (from) {
        const f = h / 2 / Math.tan((camera.fov * Math.PI) / 360);
        const angleAt = (d, focus) => Math.atan2(d, f * focus);
        yaw +=
          (angleAt(from[0] - w / 2, old) -
            angleAt(to[0] - w / 2, camera.zoom)) /
          Math.max(0.35, Math.cos(pitch));
        pitch = Math.max(
          -1.42,
          Math.min(
            1.42,
            pitch -
              angleAt(from[1] - h / 2, old) +
              angleAt(to[1] - h / 2, camera.zoom),
          ),
        );
      }
      project();
    }
    function draw() {
      waiting = false;
      if (!d.isConnected) return;
      if (over) {
        const dist =
          ((Math.hypot(wide, tall) * 0.52) /
            Math.sin((camera.fov * Math.PI) / 360) /
            Math.min(1, camera.aspect)) *
          zoom;
        camera.position.set(
          cx + dist * Math.sin(orbit) * Math.cos(angle),
          dist * Math.sin(angle) + 100,
          cz + dist * Math.cos(orbit) * Math.cos(angle),
        );
        camera.lookAt(cx, 90, cz);
      } else {
        camera.position.set(X, 158, Z);
        camera.rotation.set(pitch, -yaw, 0, "YXZ");
      }
      model.selectMirror?.(
        over || !renderer.extensions.has("EXT_color_buffer_float"),
        X,
        Z,
      );
      renderer.render(scene, camera);
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, map.width, map.height);
      ctx.drawImage(
        img,
        ox + (l * ppm) / 100,
        oy + (n * ppm) / 100,
        (wide * ppm) / 100,
        (tall * ppm) / 100,
        0,
        0,
        map.width,
        map.height,
      );
      for (const [, x, z] of p.stops) {
        ctx.fillStyle = "#095749";
        ctx.beginPath();
        ctx.arc((x - l) * F, (z - n) * F, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "white";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (!over) {
        ctx.save();
        ctx.translate((X - l) * F, (Z - n) * F);
        ctx.rotate(yaw);
        ctx.beginPath();
        ctx.moveTo(0, -25);
        ctx.lineTo(-14, 13);
        ctx.lineTo(14, 13);
        ctx.closePath();
        ctx.fillStyle = "#d57914";
        ctx.strokeStyle = "#382312";
        ctx.lineWidth = 3;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    function update() {
      if (!waiting) {
        waiting = true;
        raf = requestAnimationFrame(draw);
      }
    }
    function size() {
      const w = wrap.clientWidth,
        h = wrap.clientHeight;
      if (w * h) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.fov = over
          ? 45
          : Math.min(86, Math.max(59, 90 - 18 * camera.aspect));
        project();
      }
    }
    function go(i) {
      const wasOver = over;
      current = i;
      over = i === -1;
      camera.zoom = 1;
      offsetX = offsetY = 0;
      drag = null;
      ceil.visible = !over && !p.outdoor;
      if (model.drawing) model.drawing.visible = over;
      if (model.panorama) model.panorama.visible = !over;
      if (wasOver !== over) renderer.shadowMap.needsUpdate = true;
      light.intensity = over ? 2.48 : 2.27;
      sun.intensity = over ? 1.55 : 3.35;
      scene.background.set(over ? 0xdee5e1 : 0xe1f1fd);
      if (i >= 0) {
        const [, x, z, u, v] = p.stops[i];
        X = x;
        Z = z;
        yaw = Math.atan2(u - x, z - v);
        pitch =
          {
            window: -0.11,
            balcony: -0.43,
            square: -0.553,
            kview: -0.37,
            bath: -0.29,
            wc: -0.39,
            ensuite: -0.38,
            stairs: 0.07,
          }[p.stops[i][0]] ?? -0.16;
      }
      if (over) {
        orbit = 0.06;
        angle = 1.23;
        zoom = 0.85;
      }
      badge.textContent = over
        ? overview
        : i >= 0
          ? names[p.stops[i][0]]
          : t("סיור חופשי", "Free walk", "Περιήγηση");
      if (
        p.site &&
        i >= 0 &&
        ["window", "balcony", "square", "kview"].includes(p.stops[i][0])
      )
        badge.textContent +=
          " · " + t("נוף משוער", "Approximate view", "Ενδεικτική θέα");
      [...buttons.children].forEach((b, j) =>
        b.setAttribute("aria-pressed", String(j === i + 1)),
      );
      hint.textContent = over
        ? t(
            "שתי אצבעות לזום · לחיצה על הרצפה לכניסה",
            "Pinch to zoom · Tap floor to enter",
            "Ζουμ με δύο δάχτυλα · Πατήστε στο δάπεδο",
          )
        : t(
            "גרירה לסיבוב · שתי אצבעות לזום · חצים להליכה",
            "Drag to look · Pinch to zoom · Arrows to walk",
            "Σύρετε · Ζουμ με δύο δάχτυλα · Βέλη για κίνηση",
          );
      size();
    }
    button(buttons, overview, () => go(-1));
    p.stops.forEach(([key], i) => button(buttons, names[key], () => go(i)));
    function enter(x, z) {
      if (!allowed(x, z)) {
        hint.textContent = t(
          "יש לבחור נקודה פנויה במפה",
          "Choose open floor space",
          "Επιλέξτε ελεύθερο χώρο",
        );
        return;
      }
      X = x;
      Z = z;
      pitch = -0.19;
      yaw = Math.atan2(cx - x, z - cz);
      go(-2);
    }
    map.onclick = (e) => {
      const rect = map.getBoundingClientRect(),
        x = l + ((e.clientX - rect.left) / rect.width) * wide,
        z = n + ((e.clientY - rect.top) / rect.height) * tall;
      const i = p.stops.findIndex(
        ([, u, v]) => Math.hypot(x - u, z - v) < wide * 0.023,
      );
      if (i < 0) enter(x, z);
      else go(i);
    };
    window.EstateTouch.bind(
      c,
      () => {
        drag = null;
      },
      magnify,
    );
    c.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0 || drag) return;
      c.focus({ preventScroll: true });
      c.setPointerCapture(e.pointerId);
      drag = [e.clientX, e.clientY, 0, e.pointerId];
    };
    c.onpointermove = (e) => {
      if (!drag || drag[3] !== e.pointerId) return;
      let dx = e.clientX - drag[0],
        dy = e.clientY - drag[1];
      drag = [
        e.clientX,
        e.clientY,
        drag[2] + Math.abs(dx) + Math.abs(dy),
        e.pointerId,
      ];
      if (over) {
        orbit -= dx * 0.008;
        angle = Math.max(0.24, Math.min(1.56, angle + dy * 0.006));
      } else {
        yaw -= (dx * 0.0055) / camera.zoom;
        pitch = Math.max(
          -1.42,
          Math.min(1.42, pitch + (dy * 0.0055) / camera.zoom),
        );
      }
      update();
    };
    c.onpointercancel = c.onlostpointercapture = (e) => {
      if (drag?.[3] === e.pointerId) drag = null;
    };
    c.onpointerup = (e) => {
      if (drag?.[3] !== e.pointerId) return;
      if (drag && drag[2] < 5 && over) {
        const rect = c.getBoundingClientRect(),
          v = new T.Vector3(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            1 - ((e.clientY - rect.top) / rect.height) * 2,
            0.5,
          )
            .unproject(camera)
            .sub(camera.position);
        if (v.y < 0) {
          v.multiplyScalar(-camera.position.y / v.y).add(camera.position);
          enter(v.x, v.z);
        }
      }
      drag = null;
    };
    function move(k, m = 1) {
      if (over) {
        if (k % 2) orbit += (k === 1 ? 0.1 : -0.1) * m;
        else
          zoom = Math.max(
            0.33,
            Math.min(2, zoom * (1 + (k === 0 ? -0.07 : 0.07) * m)),
          );
      } else {
        const a = yaw + (k * Math.PI) / 2;
        for (let i = 0; i < 8; i++) {
          let u = X + Math.sin(a) * 3 * m,
            v = Z - Math.cos(a) * 3 * m;
          if (allowed(u, Z)) X = u;
          if (allowed(X, v)) Z = v;
        }
      }
      update();
    }
    ["↑", "→", "↓", "←"].forEach((a, i) => {
      const btn = button(pad, a, () => move(i));
      let timer;
      btn.onpointerdown = (e) => {
        btn.setPointerCapture(e.pointerId);
        timer = setInterval(() => move(i, 0.5), 68);
      };
      btn.onlostpointercapture =
        btn.onpointercancel =
        btn.onpointerup =
          () => clearInterval(timer);
      abort.signal.addEventListener("abort", () => clearInterval(timer));
    });
    d.onkeydown = (e) => {
      if (e.target.tagName === "SELECT") return;
      let k = [
        "ArrowUp",
        "ArrowRight",
        "ArrowDown",
        "ArrowLeft",
        "w",
        "d",
        "s",
        "a",
      ].indexOf(e.key);
      if (k >= 0) {
        e.preventDefault();
        move(k % 4);
      }
    };
    c.onwheel = (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey || over) {
        const rect = c.getBoundingClientRect();
        return magnify(Math.exp(-e.deltaY * 0.002), [
          e.clientX - rect.left,
          e.clientY - rect.top,
        ]);
      }
      move(e.deltaY > 0 ? 2 : 0);
    };
    ro = new ResizeObserver(size);
    ro.observe(wrap);
    const start = p.stops.findIndex(([key]) => key === route?.key);
    go(start >= 0 ? start : p.draft || !p.stops.length ? -1 : 0);
  } catch (e) {
    console.error("tour", e);
    if (route && d.open && img.naturalWidth) {
      const fallback = el("div", body, "", "planFallback");
      notice.textContent = t(
        "תצוגת תלת ממד אינה זמינה. מוצג השרטוט המקורי.",
        "3D unavailable. Original drawing shown.",
        "Προβολή σχεδίου.",
      );
      img.alt = v.title;
      fallback.append(img);
      img.onclick = () => img.classList.toggle("enlarge");
      body.replaceChildren(notice, fallback);
      body.classList.add("flatPlan");
      return;
    }
    notice.textContent = t(
      "פתיחת המודל נכשלה. יש לבדוק תמיכת WebGL וחיבור לנתוני השרטוט.",
      "Check WebGL and drawing access.",
      "Ελέγξτε WebGL και πρόσβαση.",
    );
    body.replaceChildren(notice);
  }
}
