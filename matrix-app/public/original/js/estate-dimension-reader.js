// On-device OCR for legible, axis-aligned numeric labels centered on dimension lines.
// Undocumented units and mutually inconsistent scales must never be auto-applied.
"use strict";
const bw = (ctx, w, h) => {
  const d = ctx.getImageData(0, 0, w, h).data,
    a = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < a.length; i++, j += 4)
    a[i] = +(d[j + 3] > 120 && d[j] + 2 * d[j + 1] + d[j + 2] < 705);
  return a;
};
function signature(a, w, L, R, T, B, rot) {
  const width = R - L + 1,
    height = B - T + 1;
  const u = rot ? height : width,
    v = rot ? width : height,
    grid = new Float32Array(12 * 18);
  for (let y = 0; y < 36; y++)
    for (let x = 0; x < 24; x++) {
      const i = Math.floor(((x + 0.5) / 24) * u),
        j = Math.floor(((y + 0.5) / 36) * v);
      const col = rot === 1 ? R - j : rot === -1 ? L + j : L + i;
      const row = rot === 1 ? T + i : rot === -1 ? B - i : T + j;
      grid[(y >> 1) * 12 + (x >> 1)] += a[row * w + col] / 4;
    }
  return { ratio: u / v, grid };
}
function samples() {
  const canvas = new OffscreenCanvas(72, 72),
    ctx = canvas.getContext("2d", { willReadFrequently: true }),
    out = [];
  for (const font of ["Arial", "sans-serif", "serif", "monospace"])
    for (const weight of ["normal", "bold"])
      for (const h of [14, 21, 40]) {
        for (let d = 0; d < 10; d++) {
          ctx.clearRect(0, 0, 72, 72);
          ctx.fillStyle = "black";
          ctx.font = weight + " " + h + "px " + font;
          ctx.fillText(String(d), 4, 54);
          let l = 72,
            r = -1,
            t = 72,
            b = -1;
          const a = bw(ctx, 72, 72);
          for (let y = 0; y < 72; y++)
            for (let x = 0; x < 72; x++)
              if (a[y * 72 + x]) {
                l = Math.min(x, l);
                r = Math.max(x, r);
                t = Math.min(t, y);
                b = Math.max(b, y);
              }
          if (r > l) out.push({ d, ...signature(a, 72, l, r, t, b, 0) });
        }
      }
  return out;
}
function digit(sig, patterns) {
  const hits = Array(10).fill(99);
  for (const tpl of patterns) {
    if (Math.abs(tpl.ratio - sig.ratio) > 0.32) continue;
    let cost = 0;
    for (let i = 0; i < 216; i++) {
      const e = tpl.grid[i] - sig.grid[i];
      cost += e * e;
    }
    hits[tpl.d] = Math.min(
      hits[tpl.d],
      cost / 216 + Math.abs(tpl.ratio - sig.ratio) * 0.18,
    );
  }
  const best = Math.min(...hits),
    d = hits.indexOf(best);
  hits[d] = 99;
  return best < 0.144 && Math.min(...hits) - best > 0.009 ? String(d) : "";
}
function analyze(bitmap) {
  const { width: w, height: h } = bitmap;
  if (w * h > 17000000 || w < 100 || h < 100) return null;
  const ctx = new OffscreenCanvas(w, h).getContext("2d", {
    willReadFrequently: true,
  });
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const a = bw(ctx, w, h),
    patterns = samples(),
    seen = new Uint8Array(w * h),
    queue = new Int32Array(w * h);
  const components = [];
  // Connected components separate numerals from rules, extension lines and room outlines.
  for (let k = 0; k < a.length; k++)
    if (a[k] && !seen[k]) {
      let head = 0,
        tail = 1,
        L = w,
        R = 0,
        T = h,
        B = 0;
      queue[0] = k;
      seen[k] = 1;
      while (head < tail) {
        const p = queue[head++],
          x = p % w,
          y = (p / w) | 0;
        if (x < L) L = x;
        if (x > R) R = x;
        if (y < T) T = y;
        if (y > B) B = y;
        for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++)
          for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) {
            const m = j * w + i;
            if (a[m] && !seen[m]) {
              seen[m] = 1;
              queue[tail++] = m;
            }
          }
      }
      if (tail >= 2 && R - L < 95 && B - T < 95)
        components.push({ L, R, T, B });
      if (components.length > 52000) return null;
    }
  const found = [];
  for (const rot of [0, -1, 1]) {
    const W = rot ? h : w,
      H = rot ? w : h;
    const pixel = (x, y) => (rot ? a[x * w + y] : a[y * w + x]);
    const map = (x, y) => (rot ? [y, x] : [x, y]);
    const chars = [],
      dots = [];
    for (const { L, R, T, B } of components) {
      const [l, r, t, b] = rot ? [T, B, L, R] : [L, R, T, B],
        z = b - t + 1,
        u = r - l + 1;
      if (z < 10 && u < 10) {
        dots.push({ l, r, t, b });
        continue;
      }
      if (z < 10 || u < 2 || u / z > 0.97 || u / z < 0.12) continue;
      const d = digit(signature(a, w, L, R, T, B, rot), patterns);
      if (d) chars.push({ l, r, t, b, z, d });
      if (chars.length > 4500) return null;
    }
    chars.sort((p, q) => p.l - q.l);
    for (let n = 0; n < chars.length; n++) {
      const first = chars[n];
      if (first.used) continue;
      let last = first,
        group = [first];
      const { l, z, t, b } = first;
      for (let i = n + 1; i < chars.length; i++) {
        const next = chars[i];
        if (next.l - last.r > z * 0.94) break;
        if (
          next.used ||
          next.l <= last.r ||
          Math.abs(next.t - t) > z * 0.2 ||
          Math.abs(next.b - b) > z * 0.2
        )
          continue;
        next.used = true;
        group.push(next);
        last = next;
      }
      if (group.length < 2 || group.length > 5) continue;
      const mid = Math.round((l + last.r) / 2);
      let str = first.d;
      for (let i = 1; i < group.length; i++) {
        if (
          dots.some(
            (dot) =>
              dot.l > group[i - 1].r &&
              dot.r < group[i].l &&
              Math.abs((rot === 1 ? dot.t : dot.b) - (rot === 1 ? t : b)) <
                0.25 * z,
          )
        )
          str += ".";
        str += group[i].d;
      }
      if (rot === -1) str = str.split("").reverse().join("");
      if (!/^\d+(?:\.\d{1,3})?$/.test(str) || /^0\d/.test(str) || !(+str > 0))
        continue;
      for (const step of [1, -1]) {
        let accepted = false;
        for (let dy = 1; dy <= z * 1.4 && !accepted; dy++) {
          const y = step > 0 ? b + dy : t - dy;
          if (y < 5 || y >= H - 5 || !pixel(mid, y)) continue;
          // Require paired perpendicular witness strokes, not just a nearby number.
          function endpoint(sign) {
            let skip = 0;
            for (let x = mid; x >= 2 && x < W - 2; x += sign) {
              if (!pixel(x, y)) {
                if (++skip > 1) break;
                continue;
              }
              skip = 0;
              if (Math.abs(x - mid) < Math.max(17, z * 1.45)) continue;
              const m = Math.min(10, Math.max(4, Math.round(z * 0.28)));
              if (y < m || y >= H - m) continue;
              let up = 0,
                down = 0;
              for (let j = 1; j <= m; j++) {
                if (pixel(x, y - j)) up++;
                if (pixel(x, y + j)) down++;
              }
              if (up === m && down === m) {
                let far = x;
                for (let k = 1; k <= 6; k++) {
                  const next = x + k * sign;
                  if (
                    next < 0 ||
                    next >= W ||
                    !pixel(next, y - m) ||
                    !pixel(next, y + m)
                  )
                    break;
                  far = next;
                }
                return (far + x) / 2;
              }
            }
            return null;
          }
          const left = endpoint(-1),
            right = endpoint(1);
          if (
            left === null ||
            right === null ||
            right - left < 70 ||
            Math.abs(left + right - 2 * mid) > Math.max(6, z * 0.68)
          )
            continue;
          if (
            !found.some(
              (p) =>
                p.rot === !!rot &&
                Math.abs(p.x - mid) < 3 &&
                Math.abs(p.y - y) < 5,
            )
          ) {
            found.push({
              rot: !!rot,
              x: mid,
              y,
              ratio: (right - left) / +str,
              line: [+str, ...map(left, y), ...map(right, y)],
            });
          }
          accepted = true;
        }
      }
    }
  }
  if (found.length < 3) return null;
  const ratios = found.map((f) => f.ratio).sort((a, b) => a - b);
  const scale = ratios[Math.floor(ratios.length / 2)];
  const matches = found.filter((f) => Math.abs(f.ratio / scale - 1) < 0.018);
  if (
    matches.length < 3 ||
    matches.length !== found.length ||
    new Set(matches.map((x) => x.line[0])).size < 2 ||
    new Set(matches.map((x) => x.rot)).size < 2
  )
    return null;
  return {
    source: "image",
    scale,
    lines: matches.map((f) => f.line).sort((a, b) => b[0] - a[0]),
  };
}
self.onmessage = (e) => {
  try {
    self.postMessage(analyze(e.data));
  } catch {
    self.postMessage(null);
  }
};
