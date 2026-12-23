import { neighborhood } from "./estate-neighborhood.js?v=touch23";
import { lighting } from "./estate-light.js?v=touch23";
import * as T from "./estate-3d-lib.js?v=touch23";
export function construct(p, img, maps) {
  const solids = [],
    mirrors = [],
    site = p.site && maps;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(69, 1, 3, 50000),
    ceil = new T.Group(),
    world = new T.Group(),
    cut = new T.Group();
  scene.add(world, ceil, cut);
  const panorama = site ? neighborhood(scene, p.site, maps) : null;
  if (site) scene.fog = new T.Fog(0xe8e9e4, 2000, 34500);
  const finish = (name, col, roughness = 0.8, bump = 0.1) =>
    new T.MeshStandardMaterial({
      color: col,
      map: maps?.[name] || null,
      roughness,
      ...(maps?.[name] && bump ? { bumpMap: maps[name], bumpScale: bump } : {}),
    });
  const parket = site ? finish("floor", 0xeddfcc, 0.46, 0.18) : null,
    facade = site ? finish("marble", 0xeeeae4, 0.68, 0.12) : null;
  if (site) {
    maps.plaster.anisotropy = 2;
    maps.linen.anisotropy = 2;
  }

  scene.background = new T.Color(0xdbe6ef);
  let seed = 99;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mats = new Map(),
    blocks = [],
    spaces = [],
    H = p.ceiling,
    pi = Math.PI;
  function mat(k) {
    if (typeof k !== "string") return k;
    if (mats.has(k)) return mats.get(k);
    let m = new T.MeshStandardMaterial({ color: "#" + k, roughness: 0.76 });
    if (site) {
      if (k === "f8f5ee" || k === "fffdf4")
        m = finish("plaster", 0xfff7ed, 0.84, 0.08);
      if (k === "365951" || k === "ab6446") {
        m.map = maps.linen;
        m.color.set(k === "365951" ? 0x617e6a : 0xe1915c);
        m.roughness = 0.93;
      }
      if (k === "ba8c54") {
        m.metalness = 0.38;
        m.roughness = 0.32;
      }
      if (k === "26302f" || k === "1d2225") m.roughness = 0.42;
    }
    mats.set(k, m);
    return m;
  }
  function texture(name, color, kind) {
    if (site) {
      if (kind === "oak" || kind === "dark")
        return finish("oak", kind === "oak" ? 0xf4ebd9 : 0x926b54, 0.53, 0.1);
      if (kind === "tile") return finish("marble", 0xf0eee5, 0.51, 0.13);
      if (name === "cloth" || name === "rug")
        return finish(
          "linen",
          name === "cloth" ? 0xffe9c9 : 0xccb496,
          0.97,
          0.08,
        );
    }
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    let g = c.getContext("2d");
    g.fillStyle = "#" + color;
    g.fillRect(0, 0, 512, 512);
    if (kind === "oak" || kind === "dark") {
      for (let i = 0; i < 8; i++) {
        g.fillStyle = "rgba(48,19,5," + rand() * 0.14 + ")";
        g.fillRect(i * 64, 0, 64, 512);
        g.fillStyle = "#4a2d1950";
        g.fillRect(i * 64, 0, 1, 512);
        g.fillRect(i * 64, rand() * 512, 64, 1);
      }
      for (let i = 0; i < 8500; i++) {
        g.fillStyle = rand() < 0.5 ? "#54280713" : "#ffebbe1f";
        g.fillRect(rand() * 512, rand() * 512, rand() * 2, rand() * 120);
      }
    } else {
      for (let i = 0; i < 50000; i++) {
        g.fillStyle = rand() < 0.5 ? "#86664718" : "#ffffff25";
        g.fillRect(rand() * 512, rand() * 512, rand() * 4, rand() * 3);
      }
      if (kind === "tile") {
        g.strokeStyle = "#6f625539";
        g.lineWidth = 2;
        for (let i = 0; i < 512; i += 128)
          for (let j = 0; j < 512; j += 128) g.strokeRect(i, j, 128, 128);
      }
    }
    let map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
    let m = new T.MeshStandardMaterial({ map, roughness: 0.82 });
    mats.set(name, m);
    return m;
  }
  const wall = "f8f5ee",
    white = "fffdf4",
    dark = "26302f",
    green = "365951",
    brass = "ba8c54",
    terra = "ab6446",
    black = "1d2225",
    w = texture("wood", "b38055", "oak"),
    deep = texture("walnut", "815035", "dark"),
    cloth = texture("cloth", "ede3d2"),
    tile = texture("stone", "e0d8cb", "tile"),
    rug = texture("rug", "c1ac91");
  if (site) {
    for (const material of [wall, white]) {
      const m = mat(material);
      m.color.multiplyScalar(2.65);
    }
    cloth.color.multiplyScalar(2.05);
    rug.color.multiplyScalar(1.7);
  }
  const shadowC = document.createElement("canvas");
  shadowC.width = shadowC.height = 96;
  let ctx = shadowC.getContext("2d"),
    gradient = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  gradient.addColorStop(0, "#291606aa");
  gradient.addColorStop(0.62, "#30180350");
  gradient.addColorStop(1, "#36240b00");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 96, 96);
  let shade = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(shadowC),
    transparent: true,
    depthWrite: false,
  });
  function place(g, x, z, y, m, rot = 0, parent = world) {
    const mesh = new T.Mesh(g, mat(m));
    mesh.position.set(x, y, z);
    mesh.rotation.y = rot;
    mesh.castShadow = parent === world && m !== shade;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function B(x, z, y, a, b, h, m, r = 0, rot = 0, parent = world) {
    if (a <= 0 || b <= 0 || h <= 0) return;
    const interior = site && x >= -30 && z >= -25 && a <= 1450 && h <= 290;
    if (interior && !rot && a * b * h > 1600 && h >= 3 && !m.transparent)
      solids.push([x, z, y, a, b, h]);
    const seg = (k) =>
      interior
        ? Math.max(1, Math.ceil(k / (h > 190 || a > 250 || b > 250 ? 9 : 13)))
        : 1;
    const g = r
      ? new T.RoundedBoxGeometry(
          a,
          h,
          b,
          r >= 4 ? 2 : 1,
          Math.min(r, a / 2, h / 2, b / 2),
        )
      : new T.BoxGeometry(a, h, b, seg(a), seg(h), seg(b));

    if (
      site ||
      m === wall ||
      m === w ||
      m === deep ||
      m === tile ||
      m === rug
    ) {
      const { uv, normal: n, position: v } = g.attributes;
      for (let i = 0; i < v.count; i++) {
        let u = Math.abs(n.getX(i)) > 0.7 ? v.getZ(i) : v.getX(i),
          l = Math.abs(n.getY(i)) > 0.7 ? v.getZ(i) : v.getY(i);
        let s =
          m === parket
            ? 275
            : m === facade || m === tile
              ? 310
              : m === cloth || m === rug || m === green
                ? 62
                : m === wall || m === white
                  ? 185
                  : 155;
        if (site || m === wall) {
          u += Math.abs(n.getX(i)) > 0.7 ? z + b / 2 : x + a / 2;
          l += Math.abs(n.getY(i)) > 0.7 ? z + b / 2 : y + h / 2;
        }

        uv.setXY(i, u / s + 0.5, l / s + 0.5);
      }
    }
    return place(g, x + a / 2, z + b / 2, y + h / 2, m, rot, parent);
  }
  function C(x, z, y, r, h, m, b = r, parent = world) {
    return place(
      new T.CylinderGeometry(r, b, h, 24),
      x,
      z,
      y + h / 2,
      m,
      0,
      parent,
    );
  }
  function E(x, z, y, a, b, h, m, ang = 0) {
    let e = place(new T.SphereGeometry(1, 12, 8), x, z, y, m);
    e.scale.set(a, h, b);
    e.rotation.z = ang;
    return e;
  }
  function shadow(x, z, a, b) {
    const o = place(
      new T.PlaneGeometry(a * 1.6 + 18, b * 1.6 + 18),
      x + a / 2,
      z + b / 2,
      2,
      shade,
    );
    o.rotation.x = -pi / 2;
  }
  function block(x, z, a, b) {
    blocks.push([x, z, x + a, z + b]);
  }
  function floor(x, z, X, Z, m) {
    spaces.push([x, z, X, Z]);
    const outside = site && (x < 0 || z < 0);
    B(
      x,
      z,
      -8,
      X - x,
      Z - z,
      outside ? 6 : 8,
      site ? (outside ? facade : parket) : m,
    );
  }
  const [left, top, right, bottom] = site ? [-20, -20, 1300, 992] : p.bounds;
  for (const [x, z, X, Z] of p.floor) floor(x, z, X, Z, tile);
  B(
    left - 12,
    top - 12,
    H + 0.1,
    right - left + 24,
    bottom - top + 24,
    8,
    white,
    0,
    0,
    ceil,
  );
  let drawing;
  if (p.draft) {
    let tex = new T.CanvasTexture(img);
    tex.colorSpace = T.SRGBColorSpace;
    let plane = place(
      new T.PlaneGeometry(right, bottom),
      right / 2,
      bottom / 2,
      0.3,
      new T.MeshBasicMaterial({ map: tex }),
    );
    plane.rotation.x = -pi / 2;
    if (p.schematic) {
      drawing = plane;
      world.remove(plane);
      scene.add(plane);
      plane.scale.set(p.paper[0] / right, p.paper[1] / bottom, 1);
      plane.position.set(p.paper[0] / 2, 0.3, p.paper[1] / 2);
    }
  }
  const wallMat = new T.MeshStandardMaterial({
    color: 0xfffcf8,
    ...(maps
      ? {
          map: maps.plaster,
          bumpMap: maps.plaster,
          bumpScale: 0.21,
          roughness: 0.89,
        }
      : {}),
    vertexColors: true,
  });
  if (maps && !site) wallMat.color.set(0xfff6e7).multiplyScalar(2.35);
  const glass = new T.MeshStandardMaterial({
    color: 0xabc9d1,
    transparent: true,
    opacity: 0.115,
    roughness: 0.18,
    depthWrite: false,
    side: T.DoubleSide,
  });
  if (site) {
    // recess of the terrace as traced from the floor plan
    function rail(x, z, X, Z) {
      const dx = X - x,
        dz = Z - z,
        n = Math.ceil(Math.hypot(dx, dz) / 124);
      const a = Math.max(2, Math.abs(dx)),
        b = Math.max(2, Math.abs(dz)),
        l = Math.min(x, X),
        u = Math.min(z, Z);
      B(l, u, -3, a, b, 32, white);
      B(l, u, 29, a, b, 99, glass);
      B(l, u, 126, a, b, 4, dark);
      block(l, u, a, b);
      for (let i = 0; i <= n; i++)
        B(x + (i * dx) / n - 1, z + (i * dz) / n - 1, 29, 3, 3, 98, dark);
    }
    rail(-1276, -11, 396, -11);
    rail(-1276, -11, -1276, 397);
    rail(-1276, 397, -970, 397);
    rail(-970, 397, -970, 944);
    B(-970, 942, -3, 1108, 12, 142, wall);
    block(-970, 942, 1108, 12);
    B(-150, 596, -5, 288, 21, 278, wall);
    B(-150, 617, -5, 22, 329, 278, wall);
    block(-150, 596, 288, 21);
    block(-150, 617, 22, 329);
    for (const [x, z] of [
      [-1170, 85],
      [-1160, 317],
      [-245, 845],
      [270, 73],
    ]) {
      B(x - 30, z - 30, -2, 60, 60, 44, facade, 3);
      plant(x, z, 32, 1.28);
      block(x - 30, z - 30, 60, 60);
    }
    for (let i = 0; i < 2; i++) {
      const z = 104 + i * 112;
      B(-738, z, 19, 88, 83, 18, deep, 3);
      B(-735, z, 34, 82, 81, 13, cloth, 6);
      B(-662, z, 28, 10, 83, 47, cloth, 5);
      block(-738, z, 88, 83);
    }
    C(-793, 199, 0, 15, 39, deep);
    C(-793, 199, 39, 34, 4, tile);
  }
  for (const [dir, at, th, start, end, ...cuts] of p.walls) {
    const horizontal = dir === "h";
    function segment(a, b, y, h, m, ext = 0, side = 0, parent = world) {
      if (b <= a) return;
      const X = horizontal ? a : at + side,
        Z = horizontal ? at + side : a,
        A = horizontal ? b - a : th + ext,
        D = horizontal ? th + ext : b - a;
      if (!y && h > 50) block(X, Z, A, D);
      return B(X, Z, y, A, D, h, m, 0, 0, parent);
    }
    function panel(from, to) {
      if (to <= from) return;
      const surface = segment(from, to, 0, H, wall);
      {
        const geo = surface.geometry,
          V = geo.attributes.position,
          colors = [];
        for (let i = 0; i < V.count; i++) {
          let y = V.getY(i) + H / 2,
            a = 1 - 0.23 * Math.exp(-y / 17) - 0.08 * Math.exp(-(H - y) / 26);
          colors.push(a, a, a);
        }
        geo.setAttribute("color", V.clone().copyArray(colors));
        surface.material = wallMat;
      }
      segment(from, to, 0.35, 7, "e5ded3", 2.6, -1.3);
      segment(from, to, 7.35, 0.45, "a69988", 1.45, -0.725);
      segment(from, to, H - 3, 2.65, "f4eee4", 3, -1.5, ceil);
      segment(from, to, -3, 3, tile);
    }
    let last = start;
    for (const [a, b, sill, lintel, kind] of cuts) {
      panel(last, a);
      last = b;
      segment(a, b, lintel, H - lintel, wall, 0, 0, ceil);
      segment(a, b, 0, sill, wall);
      segment(a, b, -3, 3, site ? parket : tile);
      const door = !sill && b - a < 140,
        frame = door ? deep : dark;
      for (const side of [a, b - 3])
        segment(
          side,
          side + 3,
          sill,
          lintel - sill,
          frame,
          door ? 2 : 6 - th,
          door ? -1 : th / 2 - 3,
        );
      segment(
        a,
        b,
        lintel - 4,
        4,
        frame,
        door ? 2 : 6 - th,
        door ? -1 : th / 2 - 3,
        ceil,
      );
      if (door) {
        if (kind === "entry") {
          segment(a + 3, b - 3, 0, lintel - 3, deep, 5 - th, th / 2);
          B(at + th / 2 + 5, b - 17, 92, 6, 12, 3, brass, 1);
        } else {
          const sign = kind === "safe" ? -1 : 1;
          if (horizontal) {
            const xx = a + 3,
              zz = sign > 0 ? at + th : at - (b - a - 7);
            B(
              xx,
              zz,
              1,
              4,
              b - a - 7,
              lintel - 6,
              kind === "safe" ? dark : w,
              1,
              0,
              ceil,
            );
            B(
              xx - 3,
              zz + (sign > 0 ? b - a - 26 : 6),
              98,
              11,
              12,
              3,
              brass,
              1,
              0,
              ceil,
            );
          } else {
            const base = kind === "safe" ? at - (b - a - 7) : at + th;
            B(
              base,
              a + 3,
              1,
              b - a - 7,
              4,
              lintel - 6,
              kind === "safe" ? dark : w,
              1,
              0,
              ceil,
            );
            B(base + b - a - 26, a, 98, 13, 11, 3, brass, 1, 0, ceil);
          }
        }
      } else {
        segment(a, b, sill, 4, dark, 6 - th, th / 2 - 3);
        const n = Math.max(2, Math.round((b - a) / 95));
        for (let i = 1; i < n; i++)
          segment(
            a + ((b - a) * i) / n - 2,
            a + ((b - a) * i) / n + 2,
            sill,
            lintel - sill,
            dark,
            5 - th,
            th / 2 - 2,
          );
        if (site) {
          if (sill) segment(a, b, sill - 3, 3, tile, 4, -2);
          if (sill || b - a > 180) {
            segment(a, b, sill + 4, lintel - sill - 8, glass, 1 - th, th / 2);
            if (!sill) {
              segment(a, b, 0, 2, dark, 10 - th, th / 2 - 5);
              segment(a + 9, a + 11, 84, 34, dark, 8 - th, th / 2);
            }
          }
        }
        if (!sill && !site)
          horizontal ? block(a, at, b - a, th) : block(at, a, th, b - a);
      }
    }
    panel(last, end);
  }
  function plant(x, z, y = 0, s = 1) {
    C(x, z, y, 16 * s, 34 * s, "c09c7e", 12 * s);
    C(x, z, y + 34 * s, 14 * s, 1, "483522");
    for (let i = 0; i < 33; i++) {
      const a = rand() * 6.28,
        t = (40 + rand() * 76) * s;
      let xx = x + Math.sin(a) * 19 * s,
        zz = z + Math.cos(a) * 17 * s;
      C(xx, zz, y + 23 * s, 0.65 * s, t, "536240");
      const e = E(
        xx,
        zz,
        y + 21 * s + t,
        5 * s,
        1.7 * s,
        17 * s,
        ["496444", "819451", "344920", "a4b667"][i % 4],
        (rand() - 0.5) * 2.8,
      );
      e.rotation.y = a;
    }
  }
  function legs(x, z, a, b, h) {
    for (let X of [x + 5, x + a - 5])
      for (let Z of [z + 5, z + b - 5]) C(X, Z, 0, 2, h, dark, 1.5);
  }
  function tap(x, z, y) {
    C(x, z, y, 1.6, 23, brass);
    B(x - 1.6, z, y + 21, 3.2, 15, 3.2, brass, 1);
    C(x, z + 14, y + 16, 1.55, 6, brass);
  }
  function toilet(x, z, side = false) {
    const face = side ? 1 : -1;
    B(x - 20, z + (side ? -29 : 13), 0, 40, 16, 81, white, 4);
    E(x, z, 23, 19, 26, 19, white);
    E(x, z, 40, 19, 26, 3, "e6e6de");
    E(x, z, 42, 18, 25, 2, white);
    C(x, z - face * 21, 81, 3, 1, brass);
    block(x - 20, z - 29, 40, 58);
  }
  function basin(x, z, flip = false) {
    B(x, z, 26, 39, 65, 52, w, 3);
    B(x - 1, z - 1, 78, 41, 67, 4, white, 1);
    E(x + 19, z + 32, 83, 16, 25, 6, white);
    E(x + 19, z + 32, 87, 14, 21, 3, "d1d5cc");
    C(x + (flip ? 35 : 5), z + 32, 82, 1.7, 22, brass);
    B(x + (flip ? 21 : 5), z + 31, 102, 15, 3, 3, brass);
    const mx = x + (flip ? 35.7 : 1.4),
      face = flip ? -1 : 1;
    B(mx, z + 1, 108.5, 2.2, 63, 91, brass, 1);
    const plane = mx + (flip ? -0.4 : 2.6);
    B(mx + (flip ? -0.05 : 2.2), z + 2, 110, 0.05, 61, 88, "aec5c5");
    if (site) {
      const mirror = new T.Reflector(new T.PlaneGeometry(60.8, 87.8), {
        textureWidth: 512,
        textureHeight: 512,
        multisample: 0,
        clipBias: 0,
        color: 0xb8bcbd,
      });
      mirror.rotation.y = (face * pi) / 2;
      mirror.position.set(plane, 154, z + 32.5);
      mirror.visible = false;
      mirrors.push(mirror);
      scene.add(mirror);
      const led = new T.MeshBasicMaterial({ color: 0xffe9bd });
      B(mx - 0.1, z + 5, 202, 2.5, 55, 2, led, 0.6);
      for (const off of [3, 37])
        B(x + 38 * (flip ? 0 : 1), z + off, 52, 1.25, 24, 1.6, brass, 0.5);
    }
    block(x, z, 39, 65);
  }
  for (const [type, x, z, a, b, flip] of p.objects) {
    if (
      [
        "sofa",
        "bed",
        "chair",
        "desk",
        "coffee",
        "wardrobe",
        "table",
        "media",
      ].includes(type)
    ) {
      shadow(x, z, a, b);
      block(x, z, a, b);
    }
    if (type === "terrace") {
      B(x, z, -18, a, b, 16, tile);
      for (let j = 0; j <= a; j += 112) C(x + j, z, 0, 2, 110, dark);
      B(x, z, 107, a, 4, 4, dark);
      if (x < -40) {
        for (let j = 0; j < b; j += 105) C(x, z + j, 0, 2, 110, dark);
        B(x, z, 107, 4, b, 4, dark);
        for (let i = 0; i < 6; i++)
          plant(
            x + 54 + 40 * Math.cos(i),
            30 + 80 * i,
            0,
            1.05 + rand() * 0.45,
          );
      }
    }
    if (type === "curtain" && site) {
      for (let dz of [-31, a - 29]) {
        for (let j = 0; j < 25; j++) {
          let k = (2 * Math.PI * j) / 7;
          B(
            x + Math.sin(k) * 3,
            z + dz + j * 2.4,
            1,
            3.8,
            3.45,
            H - 2,
            cloth,
            1.2,
          );
        }
      }
      B(x - 5, z - 31, H - 4, 6, a + 65, 4, white);
      continue;
    }
    if (type === "curtain") {
      for (let dz of [-17, a - 33])
        for (let j = 0; j < 13; j++)
          B(x + Math.sin(j * 2) * 3, z + dz + j * 4, 2, 5, 7, H - 8, cloth, 2);
    }
    if (type === "plant") plant(x, z);
    if (type === "rug") {
      B(x, z, 0, a, b, 1.5, rug, 1);
      for (let k of [6, 10, a - 6, a - 10]) B(x + k, z, 1.51, 1, b, 0.1, cloth);
    }
    if (type === "art" && x !== 415) {
      const hor = flip === 1;
      function art(u, v, y, h, m) {
        B(
          x + (hor ? u : 0),
          z + (hor ? 0 : u),
          y,
          hor ? v : 3,
          hor ? 3 : v,
          h,
          m,
        );
      }
      art(0, a, 111, 86, deep);
      B(
        x + (hor ? 3 : 2),
        z + (hor ? 2 : 3),
        114,
        hor ? a - 6 : 2,
        hor ? 2 : a - 6,
        80,
        cloth,
      );
      for (let k = 0; k < 3; k++)
        E(
          x + (hor ? 25 + k * 28 : 4),
          z + (hor ? 4 : 25 + k * 28),
          148 + Math.sin(4 * k) * 17,
          hor ? 18 : 1,
          hor ? 1 : 18,
          24,
          [terra, green, brass][k],
        );
    }
    if (type === "sofa") {
      legs(x, z, a, b, 12);
      B(x, z, 10, a, b, 26, cloth, 8);
      for (let j = 0; j < 3; j++) {
        B(x + 10 + j * 54, z, 32, 53, 64, 17, cloth, 7);
        B(x + 10 + j * 54, z + 58, 36, 54, 26, 49, cloth, 10).rotation.x = 0.12;
      }
      for (let dx of [0, a - 12]) B(x + dx, z, 17, 12, b, 49, cloth, 6);
      for (let i = 0; i < 2; i++) {
        const cushion = B(
          x + 16 + 109 * i,
          z + 32,
          45,
          41,
          19,
          42,
          i ? green : terra,
          9,
        );
        cushion.rotation.set(-0.22, i ? 0.25 : -0.18, i ? 0.17 : -0.16);
      }
    }
    if (type === "chair") {
      C(x + a / 2, z + b / 2, 1, 27, 15, deep);
      B(x, z, 14, a, b, 34, green, 14);
      B(x + a - 18, z, 29, 21, b, 54, green, 10);
      for (let k of [0, b - 10]) B(x + 8, z + k, 29, a - 10, 10, 32, green, 5);
    }
    if (type === "coffee") {
      for (let [u, v, r, h] of [
        [25, 47, 32, 34],
        [70, 12, 21, 42],
      ]) {
        C(x + u, z + v, 2, r * 0.6, h, deep);
        C(x + u, z + v, h, r, 4, h === 34 ? w : cloth);
      }
      B(x + 6, z + 31, 38, 23, 28, 3, wall, 1, 0.25);
      B(x + 12, z + 38, 41, 18, 22, 2, green, 1, -0.15);
      C(x + 69, z + 11, 46, 7, 11, terra);
    }
    if (type === "media") {
      if (site) {
        // Stone backdrop, recessed edging and a warm light above the joinery.
        B(x - 15, z + 0.06, 7.8, 172, 1.6, H - 11, facade);
        for (const k of [40, 98])
          B(x + k, z + 1.68, 8, 0.25, 0.18, H - 12, "aa9e8d");
        B(x - 16, z + 1.9, 8, 1.4, 1.4, H - 12, brass);
        B(x - 17, z + 1, H - 9, 239, 11, 5, deep);
        const warm = new T.MeshBasicMaterial({ color: 0xffe3ab });
        B(x - 15, z + 8, H - 10, 234, 1.4, 1.5, warm);
        B(x + 1, z + 5, 15, 198, 26, 1.25, warm);
        B(x - 1, z + 1, 43, a + 2, b + 2, 1.7, facade, 0.7);
      }
      B(x, z + 2, 16, a, b - 3, 27, deep, 2);
      for (let i = 0; i < 4; i++) B(x + i * 50, z + b, 17, 49, 2, 25, w, 1);
      for (let i = 0; i < 26; i++) B(x + a - 44 + i * 3, z, 0, 2, 3, H, w);
      B(x + 17, z + 3, 69, 138, 5, 79, black, 1);
      B(x + 19, z + 8, 71, 134, 1, 75, "1e272c");
      plant(x + 177, z + 23, 43, 0.37);
    }
    if (type === "wardrobe") {
      B(x, z, 0, a, b, H - 7, w);
      let hor = a > b;
      for (let j = 0; j < 3; j++) {
        B(
          x + (hor ? (j * a) / 3 : a),
          z + (hor ? b : (j * b) / 3),
          4,
          hor ? a / 3 - 1 : 2,
          hor ? 2 : b / 3 - 1,
          H - 12,
          "dbd1bf",
          1,
        );
        C(
          x + (hor ? (j * a) / 3 + 6 : a + 3),
          z + (hor ? b + 3 : (j * b) / 3 + 6),
          79,
          1,
          40,
          deep,
        );
      }
    }
    if (type === "desk") {
      legs(x, z, a, b, 74);
      B(x, z, 74, a, b, 5, w, 1);
      B(x + 23, z + 15, 79, 5, b - 30, 37, black);
      C(x + a + 14, z + b / 2, 0, 5, 42, deep);
      C(x + a + 14, z + b / 2, 42, 23, 7, green);
    }
    if (type === "bed") {
      B(x, z, 0, a, b, 34, deep, 4);
      B(x, z, 31, a, b, 19, white, 8);
      B(x, z + (flip ? 0 : b - 10), 15, a, 10, 96, w, 4);
      B(x, z + (flip ? 58 : 0), 42, a, b - 60, 18, cloth, 8);
      B(x - 2, z + (flip ? b - 51 : 13), 48, a + 4, 46, 16, green, 6);
      for (let j = 0; j < (a > 100 ? 2 : 1); j++)
        B(
          x + 6 + (j * a) / 2,
          z + (flip ? 12 : b - 59),
          50,
          a > 100 ? a / 2 - 11 : a - 12,
          44,
          18,
          white,
          8,
        );
      if (a > 100)
        for (const dx of [-43, a + 6]) {
          B(x + dx, z + b - 41, 0, 36, 38, 50, deep, 2);
          C(x + dx + 18, z + b - 21, 50, 2, 32, brass);
          C(x + dx + 18, z + b - 21, 76, 10, 17, cloth, 14);
        }
    }
    if (type === "table") {
      B(x, z, 74, a, b, 6, deep, 3);
      for (let k of [35, b - 35]) C(x + a / 2, z + k, 0, 18, 74, w);
      for (let j = 0; j < 3; j++)
        for (let i of [-1, 1]) {
          const xx = x + (i < 0 ? -34 : a - 5),
            zz = z + 8 + j * 50;
          legs(xx, zz, 39, 40, 43);
          B(xx, zz, 42, 39, 40, 6, cloth, 3);
          B(xx + (i < 0 ? 0 : 35), zz, 44, 4, 40, 41, w, 2);
          C(x + a / 2 + i * 25, zz + 20, 80, 13, 1, white);
          C(x + a / 2 + i * 25, zz + 20, 81, 10, 1, "e6ddd0");
        }
      plant(x + a / 2, z + b / 2, 80, 0.3);
      for (let k of [35, 78, 121]) {
        C(x + 43, z + k, 172, 1, H - 172, brass, 1, ceil);
        C(x + 43, z + k, 160, 9, 14, deep, 20, ceil);
        C(
          x + 43,
          z + k,
          159,
          16,
          1,
          new T.MeshBasicMaterial({ color: 0xffe1a1 }),
          16,
          ceil,
        );
      }
    }
    if (type === "kitchen") {
      B(x, z, 0, 79, 72, 224, "7d8786", 2);
      B(x + 1, z + 72, 70, 77, 4, 152, "a6adab", 2);
      B(x + 1, z + 72, 1, 77, 4, 67, "a6adab", 2);
      B(x + 66, z + 76, 89, 2, 3, 110, dark);
      block(x, z, 79, 76);
      for (let [xx, zz, aa, bb] of [
        [x + 80, z, a - 80, 61],
        [x + a - 61, z + 61, 61, b - 61],
      ]) {
        B(xx, zz, 0, aa, bb, 89, deep);
        block(xx, zz, aa, bb);
        B(xx - 1, zz, 87, aa + 2, bb + 2, 5, cloth, 2);
        for (let i = 0; i < 4; i++) {
          if (aa > bb)
            B(xx + (aa * i) / 4, zz + bb, 6, aa / 4 - 1, 2, 79, "b8aa90", 1);
          else B(xx - 2, zz + (bb * i) / 4, 6, 2, bb / 4 - 1, 79, w, 1);
        }
      }
      B(x + 155, z + 8, 92, 59, 44, 1, dark, 1);
      B(x + 158, z + 11, 93, 53, 38, 1, "8b9592");
      tap(x + 185, z + 6, 93);
      B(x + 80, z, 93, 224, 2, 14, tile);
      B(x + a - 1, z, 93, 1, b, 56, tile);
      for (let i = 0; i < 3; i++) {
        C(
          x + a - 22,
          z + 187 + i * 17,
          92,
          7,
          14 + i * 4,
          i === 0 ? green : cloth,
        );
        C(x + a - 22, z + 187 + i * 17, 106 + i * 4, 7, 2, w);
      }
      B(x + a - 58, z + 76, 92, 54, 69, 2, black);
      for (let dx of [17, 43])
        for (let dz of [93, 128]) C(x + a - dx, z + dz, 94, 10, 1, "5e605c");
      B(x + a - 4, z + 81, 12, 3, 58, 65, black);
      B(x + a - 7, z + 84, 66, 4, 52, 3, brass);
      for (let i = 0; i < 4; i++)
        B(x + a - 38, z + 45 + i * 55, 155, 38, 54, 99, w, 1);
      plant(x + 101, z + 32, 92, 0.34);
      B(x + a - 66, z + 75, 151, 65, 72, 5, dark);
    }
    if (type === "bath" || type === "wc" || type === "ensuite") {
      B(x, z, 0.1, a, b, 0.6, tile);
      if (site) {
        for (let u = 60; u < a; u += 60)
          B(x + u, z, 0.73, 0.21, b, 0.05, "aea08e");
        for (let v = 60; v < b; v += 60)
          B(x, z + v, 0.73, a, 0.21, 0.05, "aea08e");
        const side = type === "wc" ? x + a - 1.15 : x;
        B(side, z, 1, 1.15, b, 235, facade);
        for (let r = 60; r < 236; r += 60)
          B(side - 0.03, z, r, 1.23, b, 0.24, "b3a797");
        for (let v = 90; v < b; v += 90)
          B(side - 0.04, z + v, 1, 1.23, 0.24, 235, "b3a797");
      }
      if (type === "bath") {
        if (!site) B(x, z, 0.5, 1, b, 135, tile);
        B(x, z, 0.5, a, 1, 137, tile);
        B(x + a - 1, z, 0.5, 1, b, 245, tile);
      } else {
        B(x, z + b - 1, 0.5, a, 1, 128, tile);
      }
    }
    if (type === "bath") {
      toilet(x + 31, z + 46, true);
      basin(x, z + 108);
      B(x + a - 73, z + 2, 0, 72, 169, 59, white, 5);
      B(x + a - 68, z + 8, 57, 62, 157, 3, "bdd2d3", 1);
      C(x + a - 36, z + 4, 61, 2, 157, brass);
      B(x + a - 37, z + 4, 215, 3, 34, 3, brass);
      C(x + a - 36, z + 36, 213, 12, 3, brass);
      B(x, z + 201, 0, 60, 65, 89, white, 2);
      E(x + 60, z + 234, 46, 3, 23, 23, black);
      block(x + a - 73, z, 73, 173);
      block(x, z + 201, 60, 65);
    }
    if (type === "wc") {
      toilet(x + 40, z + b - 30);
      basin(x + a - 40, z + 34, true);
    }
    if (type === "ensuite") {
      toilet(x + 116, z + 138);
      basin(x, z + 3);
      B(x, z + b - 83, 0, 82, 83, 5, white);
      C(x + 4, z + b - 49, 12, 2, 195, brass);
      B(x + 2, z + b - 50, 206, 34, 3, 3, brass);
      C(x + 35, z + b - 49, 204, 12, 3, brass);
      B(
        x + 82,
        z + b - 83,
        0,
        2,
        82,
        206,
        new T.MeshStandardMaterial({
          color: 0xbadcdf,
          transparent: true,
          opacity: 0.25,
        }),
      );
      B(x + 82, z + b - 83, 0, 2, 2, 206, dark);
    }
  }
  const light = new T.HemisphereLight(0xfffefa, 0xe3e6eb, 1.9);
  scene.add(light);
  const sun = new T.DirectionalLight(0xfff2d5, 2.25);
  sun.position.set(-1000, 815, 740);
  sun.target.position.set(480, 0, 400);
  scene.add(sun, sun.target);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -1020,
    right: 1020,
    top: 1020,
    bottom: -1020,
    near: 10,
    far: 3600,
  });
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.normalBias = 0.95;
  sun.shadow.bias = -0.00013;
  sun.shadow.radius = 3;
  if (!p.draft) {
    for (const [, x, z] of p.stops)
      C(
        x,
        z,
        H - 1,
        6,
        1,
        new T.MeshBasicMaterial({ color: 0xfff1ca }),
        6,
        ceil,
      );
  }
  // Optional, plan-specific landmarks are stored alongside the private floor geometry.
  if (p.schematic) {
    if (p.stair) {
      const [x, z, w, length, rise] = p.stair;
      const count = Math.max(6, Math.round(length / 28));
      block(x, z, w, length);
      for (let i = 0; i < count; i++) {
        const y = ((i + 1) * rise) / count,
          dz = length / count;
        B(x, z + i * dz, 0, w, dz + 0.5, y, "b2ac9f");
        B(x, z + i * dz, y, w, dz + 1, 3, "efe9dd");
        if (i % 2 === 0) C(x + w - 4, z + i * dz, y, 2, 83, "313a3a");
      }
      const rail = B(x + w - 6, z, 88, 5, length, 5, "394948");
      rail.position.y += rise / 2;
      rail.rotation.x = -Math.atan2(rise, length);
      rail.scale.z = Math.hypot(length, rise) / length;
    }
    for (const [x, z, w, l, h, color] of p.features || []) {
      B(x, z, 0, w, l, h, color);
      if (h > 38) block(x, z, w, l);
    }
    for (const [x, z] of p.trees || []) {
      C(x, z, 0, 9, 182, "74533e");
      E(x, z, 240, 78, 85, 108, "517754");
      E(x + 30, z, 202, 58, 62, 57, "74965e");
      block(x - 10, z - 10, 20, 20);
    }
    if (p.elevator) {
      const [x, z, w] = p.elevator;
      B(x, z, 0, w, 12, 224, "4a5555");
      for (let j = 0; j < 2; j++)
        B(x + 5 + (j * (w - 8)) / 2, z - 2, 2, (w - 12) / 2, 3, 211, "acb7b9");
      B(x + w + 5, z, 105, 10, 3, 25, "303a3c");
      B(x + w + 8, z - 1, 113, 4, 2, 4, "dbbb7f");
      block(x, z, w, 12);
    }
  }
  const bake = site ? lighting(solids) : null;
  if (site) {
    for (const m of [wallMat, mat(wall), mat(white)]) {
      m.color.set(0xfff8f0);
      m.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <map_fragment>",
          "diffuseColor.rgb *= mix(vec3(1.0),texture2D(map,vMapUv).rgb,0.21);",
        );
      };
    }
    for (const m of [cloth, rug, mat(green), mat(terra)])
      m.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <map_fragment>",
          "diffuseColor.rgb *= vec3(dot(texture2D(map,vMapUv).rgb,vec3(0.299,0.587,0.114)));",
        );
      };
    cloth.color.set(0xfff3db).multiplyScalar(2.05);
    rug.color.set(0xc0ae95).multiplyScalar(2.45);
    mat(green).color.set(0x4c695f).multiplyScalar(2.1);
    mat(terra).color.set(0xb7754e).multiplyScalar(2);
  }

  for (const group of [world, ceil]) {
    const set = new Map();
    for (const child of group.children.slice()) {
      let geo = child.geometry.index
        ? child.geometry.toNonIndexed()
        : child.geometry;
      child.updateMatrix();
      geo.applyMatrix4(child.matrix);
      if (bake) bake(geo, child.material);
      if (!set.has(child.material)) set.set(child.material, []);
      set.get(child.material).push(geo);
      group.remove(child);
    }
    for (const [m, geos] of set) {
      const mesh = new T.Mesh(T.mergeGeometries(geos), m);
      mesh.castShadow =
        m !== shade &&
        !m.transparent &&
        (group === world || (site && m.isMeshStandardMaterial));
      mesh.receiveShadow = true;
      group.add(mesh);
      for (let g of geos) g.dispose();
    }
  }
  function allowed(x, z) {
    const on =
      spaces.some(([l, t, r, b]) => x >= l && x <= r && z >= t && z <= b) ||
      p.walls.some(([dir, at, th, start, end, ...cuts]) =>
        cuts.some(
          ([a, b, s]) =>
            !s &&
            (dir === "h"
              ? x >= a && x <= b && z >= at && z <= at + th
              : z >= a && z <= b && x >= at && x <= at + th),
        ),
      );
    return (
      on &&
      !blocks.some(
        ([l, t, r, b]) => x > l - 11 && x < r + 11 && z > t - 11 && z < b + 11,
      )
    );
  }
  function selectMirror(over, x, z) {
    let nearest = null,
      limit = 290;
    if (!over)
      for (const m of mirrors) {
        const d = Math.hypot(x - m.position.x, z - m.position.z);
        if (d < limit && (x - m.position.x) * m.rotation.y > 0) {
          nearest = m;
          limit = d;
        }
      }
    for (const m of mirrors) m.visible = m === nearest;
  }
  return {
    scene,
    camera,
    ceil,
    allowed,
    sun,
    light,
    panorama,
    selectMirror,
    drawing,
  };
}
