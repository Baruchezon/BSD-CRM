(() => {
  "use strict";
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  // The multi-touch sequence owns every participating contact until the last release.
  function bind(element, cancel, scale) {
    const contacts = new Map();
    let multi = false,
      previous;
    const pair = () => {
      const [a, b] = contacts.values();
      return {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        d: Math.max(6, Math.hypot(a.x - b.x, a.y - b.y)),
      };
    };
    function handle(e) {
      if (e.pointerType !== "touch") return;
      const id = e.pointerId;
      const down = e.type === "pointerdown",
        moving = e.type === "pointermove";
      if (!down && !contacts.has(id)) return;
      if (down || moving) {
        contacts.set(id, { x: e.clientX, y: e.clientY });
        if (down) {
          element.setPointerCapture(id);
          if (contacts.size >= 2) {
            if (!multi) cancel();
            multi = true;
            previous = pair();
          }
        }
      } else contacts.delete(id);
      if (!multi) return;
      e.stopImmediatePropagation();
      if (e.cancelable) e.preventDefault();
      if (contacts.size >= 2) {
        const now = pair(),
          before = previous;
        previous = now;
        if (moving && before) {
          const rect = element.getBoundingClientRect();
          scale(
            now.d / before.d,
            [before.x - rect.left, before.y - rect.top],
            [now.x - rect.left, now.y - rect.top],
          );
        }
      } else previous = null;
      if (!contacts.size) multi = false;
    }
    for (const type of [
      "pointerdown",
      "pointermove",
      "pointerup",
      "pointercancel",
      "lostpointercapture",
    ])
      element.addEventListener(type, handle, { capture: true, passive: false });
  }
  function viewer(box, zoomButton, t) {
    const viewport = box.querySelector(".artScroll"),
      image = viewport.querySelector("img");
    image.draggable = false;
    let factor = 1,
      tx = 0,
      ty = 0,
      drag = null,
      w = 0,
      h = 0;
    const group = document.createElement("div");
    group.className = "artMagnifier";
    zoomButton.before(group);
    const make = (symbol, label, action) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn";
      b.textContent = symbol;
      b.title = label;
      b.setAttribute("aria-label", label);
      b.onclick = action;
      group.append(b);
    };
    make("−", t("הקטנה", "Zoom out", "Σμίκρυνση"), () => change(1 / 1.5));
    group.append(zoomButton);
    zoomButton.title = t("התאמה למסך", "Fit to screen", "Προσαρμογή");
    zoomButton.setAttribute("aria-label", zoomButton.title);
    zoomButton.onclick = () => {
      factor = 1;
      tx = ty = 0;
      draw();
    };
    make("＋", t("הגדלה", "Zoom in", "Μεγέθυνση"), () => change(1.5));
    const hint = document.createElement("small");
    hint.className = "artGestureHint";
    hint.textContent = t(
      "שתי אצבעות לזום · גרירה להזזה",
      "Pinch to zoom · Drag to pan",
      "Ζουμ με δύο δάχτυλα · Σύρετε για μετακίνηση",
    );
    viewport.before(hint);
    function draw() {
      const W = viewport.clientWidth,
        H = viewport.clientHeight;
      if (!W || !H || !image.naturalWidth) return;
      if (w && h && (W !== w || H !== h)) {
        const k =
          Math.min(W / image.naturalWidth, H / image.naturalHeight) /
          Math.min(w / image.naturalWidth, h / image.naturalHeight);
        tx *= k;
        ty *= k;
      }
      w = W;
      h = H;
      const fit = Math.min(w / image.naturalWidth, h / image.naturalHeight);
      const iw = image.naturalWidth * fit,
        ih = image.naturalHeight * fit;
      const rangeX = Math.max(0, (iw * factor - w) / 2),
        rangeY = Math.max(0, (ih * factor - h) / 2);
      tx = clamp(tx, -rangeX, rangeX);
      ty = clamp(ty, -rangeY, rangeY);
      image.style.width = iw * factor + "px";
      image.style.height = ih * factor + "px";
      image.style.transform =
        "translate(" + tx + "px," + ty + "px) translate(-50%,-50%)";
      viewport.style.cursor = factor > 1 ? "grab" : "zoom-in";
      zoomButton.textContent = Math.round(factor * 100) + "%";
    }
    function change(f, from = [w / 2, h / 2], to = from) {
      const z = clamp(factor * f, 1, 40),
        k = z / factor;
      tx = to[0] - w / 2 - (from[0] - w / 2 - tx) * k;
      ty = to[1] - h / 2 - (from[1] - h / 2 - ty) * k;
      factor = z;
      draw();
    }
    bind(
      viewport,
      () => {
        drag = null;
      },
      change,
    );
    viewport.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      e.preventDefault();
      viewport.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, tx, ty };
    };
    viewport.onpointermove = (e) => {
      if (drag?.id !== e.pointerId) return;
      tx = drag.tx + e.clientX - drag.x;
      ty = drag.ty + e.clientY - drag.y;
      draw();
    };
    viewport.onpointerup =
      viewport.onlostpointercapture =
      viewport.onpointercancel =
        (e) => {
          if (e.pointerId === drag?.id) drag = null;
        };
    viewport.onwheel = (e) => {
      e.preventDefault();
      const r = viewport.getBoundingClientRect();
      change(Math.exp(-e.deltaY * 0.002), [
        e.clientX - r.left,
        e.clientY - r.top,
      ]);
    };
    viewport.ondblclick = (e) => {
      const r = viewport.getBoundingClientRect();
      change(factor > 1 ? 1 / factor : 2.5, [
        e.clientX - r.left,
        e.clientY - r.top,
      ]);
    };
    const ro = new ResizeObserver(draw);
    ro.observe(viewport);
    box.addEventListener("close", () => ro.disconnect(), { once: true });
    image.onload = draw;
    draw();
  }
  window.EstateTouch = { bind, viewer };
})();
