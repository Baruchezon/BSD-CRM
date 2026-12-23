import * as T from "./estate-3d-lib.js?v=touch23";
// CC0 Poly Haven: white_plaster_02, oak_veneer_01, marble_01, rough_linen,
// herringbone_parquet, clean_asphalt and the upper sky of kloppenheim_06.
import a from "./estate-finish0.js?v=vista1";
import b from "./estate-finish1.js?v=vista1";
export async function finishes(draft = false) {
  const maps = {};
  await Promise.all(
    Object.entries(draft ? { plaster: a.plaster } : { ...a, ...b }).map(
      async ([k, url]) => {
        const im = new Image();
        im.src = url;
        await im.decode();
        const map = new T.CanvasTexture(im);
        map.colorSpace = T.SRGBColorSpace;
        map.anisotropy = 4;
        map.wrapS = T.RepeatWrapping;
        if (k !== "sky") map.wrapT = T.RepeatWrapping;
        maps[k] = map;
      },
    ),
  );
  return maps;
}
// Build local visibility from the dimensions of opaque solids, once per scene.
// Nearest occluder and sky visibility are evaluated in model space.
export function lighting(solids) {
  const nx = 344,
    nz = 270,
    ny = 75,
    s = 4,
    layer = nx * nz,
    vox = new Uint8Array(layer * ny);
  for (const [x, z, y, w, d, h] of solids) {
    const x0 = Math.max(0, Math.round((x + 40) / s)),
      x1 = Math.min(nx, Math.round((x + w + 40) / s));
    const z0 = Math.max(0, Math.round((z + 40) / s)),
      z1 = Math.min(nz, Math.round((z + d + 40) / s));
    const y0 = Math.max(0, Math.round((y + 12) / s)),
      y1 = Math.min(ny, Math.round((y + h + 12) / s));
    if (x1 <= x0) continue;
    for (let v = y0; v < y1; v++)
      for (let u = z0; u < z1; u++) {
        let j = v * layer + u * nx;
        vox.fill(1, j + x0, j + x1);
      }
  }
  let rays = [];
  for (let i = 0; i < 48; i++) {
    let h = (i + 0.5) / 24 - 1,
      r = Math.sqrt(1 - h * h),
      theta = i * 2.39996323;
    rays.push([Math.cos(theta) * r, h, Math.sin(theta) * r]);
  }
  const cache = new Map();
  function sample(x, y, z, dx, dy, dz) {
    if (x < -23 || z < -22 || x > 1310 || y > 279 || z > 987) return 1.08;
    const px = (x + 40) / s + dx * 0.82,
      py = (y + 12) / s + dy * 0.82,
      pz = (z + 40) / s + dz * 0.82;
    const key =
      ((px | 0) + nx * (pz | 0) + layer * (py | 0)) * 1000 +
      Math.round(dx * 4) +
      10 * Math.round(dy * 4) +
      100 * Math.round(dz * 4);
    if (cache.has(key)) return cache.get(key);
    let vis = 0,
      total = 0;
    for (const [a, b, c] of rays) {
      const w = a * dx + b * dy + c * dz;
      if (w <= 0.02) continue;
      let d = 1,
        open = true;
      while (d < 125) {
        const i = px + d * a,
          j = py + d * b,
          k = pz + d * c;
        if (i < 0 || i >= nx || k < 0 || k >= nz || j < 0 || j >= ny) break;
        if (vox[(i | 0) + nx * (k | 0) + layer * (j | 0)]) {
          open = false;
          break;
        }
        d += d < 8 ? 1.35 : d < 40 ? 2.7 : 4.3;
      }
      total += w;
      vis +=
        w *
        (open ? 1.28 : 1 - 0.82 * Math.exp(-d / 10) - 0.17 * Math.exp(-d / 50));
    }
    const ambient = 0.24 + (0.69 * vis) / Math.max(0.01, total);
    const day =
      (x < 400 && z >= 198 && z < 600
        ? 0.49 * Math.exp(-x / 230) * Math.exp(-Math.abs(z - 390) / 200)
        : 0) + (z < 270 ? 0.24 * Math.exp(-z / 210) : 0);
    const value = Math.min(1.28, ambient * (0.93 + day));
    cache.set(key, value);
    return value;
  }
  return function bake(g, m) {
    if (!m.isMeshStandardMaterial || m.transparent) return;
    const v = g.attributes.position,
      n = g.attributes.normal,
      colors = v.clone(),
      old = g.attributes.color;
    for (let i = 0; i < v.count; i++) {
      const shade =
        sample(
          v.getX(i),
          v.getY(i),
          v.getZ(i),
          n.getX(i),
          n.getY(i),
          n.getZ(i),
        ) * (old ? old.getX(i) : 1);
      colors.setXYZ(i, shade, shade * 0.995, shade * 0.983);
    }
    g.setAttribute("color", colors);
    m.vertexColors = true;
  };
}
