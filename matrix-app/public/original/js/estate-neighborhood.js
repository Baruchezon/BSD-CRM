import * as T from "./estate-3d-lib.js?v=touch23";
// A site requires an explicitly mapped local frame and traced footprints.
// Position units are cm. Neighbour heights and street furnishings are illustrative.
export function neighborhood(scene, site, maps) {
  const town = new T.Group();
  scene.add(town);
  let seed = 311;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const {
    origin: [u, v],
    cm,
    grade: G,
  } = site;
  const X = (x) => (x - u) * cm,
    Z = (z) => (z - v) * cm;
  const pos = [],
    col = [],
    pi = Math.PI,
    cache = new Map();
  function quad(a, b, c, d, k, gain = 1) {
    if (!cache.has(k)) cache.set(k, new T.Color(k));
    const t = cache.get(k);
    for (const p of [a, b, c, a, c, d]) {
      pos.push(...p);
      col.push(t.r * gain, t.g * gain, t.b * gain);
    }
  }
  function mesh(g, m) {
    const o = new T.Mesh(g, m);
    town.add(o);
    return o;
  }
  function box(x, z, y, w, d, h, k, rot = 0) {
    const cs = Math.cos(rot),
      sn = Math.sin(rot);
    const corner = (a, b) => [
      x + (a * w * cs) / 2 - (b * d * sn) / 2,
      G + y,
      z + (a * w * sn) / 2 + (b * d * cs) / 2,
    ];
    const a = corner(-1, -1),
      b = corner(1, -1),
      c = corner(1, 1),
      e = corner(-1, 1);
    const [A, B, C, D] = [a, b, c, e].map(([x, y, z]) => [x, y + h, z]);
    quad(A, D, C, B, k, 1.16);
    if (h > 5) {
      quad(a, A, B, b, k, 0.75);
      quad(b, B, C, c, k, 0.61);
      quad(c, C, D, e, k, 0.86);
      quad(e, D, A, a, k, 1);
    }
  }
  function disk(x, z, r, y, k) {
    for (let i = 0; i < 32; i++) {
      let a = (i * pi) / 16,
        b = a + pi / 16;
      quad(
        [x, G + y, z],
        [x + r * Math.cos(a), G + y, z + r * Math.sin(a)],
        [x + r * Math.cos(b), G + y, z + r * Math.sin(b)],
        [x, G + y, z],
        k,
      );
    }
  }
  function line(x, z, U, V, w, y, k) {
    box(
      (x + U) / 2,
      (z + V) / 2,
      y,
      Math.hypot(U - x, V - z) + 2,
      w,
      1,
      k,
      Math.atan2(V - z, U - x),
    );
  }
  const land = mesh(
    new T.PlaneGeometry(82000, 82000),
    new T.MeshBasicMaterial({ color: 0x818953 }),
  );
  land.rotation.x = -pi / 2;
  land.position.y = G - 14;
  const sky = mesh(
    new T.SphereGeometry(44900, 56, 28, 0, 2 * pi, 0, pi * 0.55),
    new T.MeshBasicMaterial({ map: maps.sky, side: T.DoubleSide, fog: false }),
  );
  sky.rotation.y = -0.84;
  sky.scale.x = -1;
  const trees = [...site.trees];
  const cars = [0xe4e3de, 0x304152, 0xd9d9d6, 0x7a838b, 0xbf4441, 0xefeee8];
  function car(x, z, a) {
    const body = cars[Math.floor(rand() * cars.length)];
    if (
      site.circles.some(([a, b, r]) => Math.hypot(x - X(a), z - Z(b)) < r + 595)
    )
      return;
    box(x + 28, z + 38, 35, 485, 213, 1, 0x444543, a);
    box(x, z, 43, 422, 177, 69, body, a);
    box(x, z, 111, 265, 163, 39, 0x3b4d55, a);
    box(x, z, 150, 198, 150, 7, body, a);
    for (const q of [-1, 1])
      for (const t of [-1, 1]) {
        const shift = (dx, dz) => [
          x + Math.cos(a) * dx - Math.sin(a) * dz,
          z + Math.cos(a) * dz + Math.sin(a) * dx,
        ];
        box(...shift(133 * q, 82 * t), 34, 70, 24, 47, 0x202023, a);
        box(
          ...shift(212 * q, 61 * t),
          83,
          6,
          34,
          18,
          q > 0 ? 0xe8ddd2 : 0xb13725,
          a,
        );
      }
  }
  for (const [width, ...points] of site.roads) {
    for (let j = 1; j < points.length; j++) {
      const [u0, v0] = points[j - 1],
        [u1, v1] = points[j];
      const x = X(u0),
        z = Z(v0),
        U = X(u1),
        V = Z(v1),
        len = Math.hypot(U - x, V - z),
        dx = (U - x) / len,
        dz = (V - z) / len;
      const at = (s, d) => [x + s * dx - d * dz, z + s * dz + d * dx];
      line(x, z, U, V, width + 420, 0, 0xc8baab);
      line(x, z, U, V, width + 42, 3, 0xf1e5d5);
      line(x, z, U, V, width, 5, 0x656766);
      disk(U, V, width / 2, 7, 0x656766);
      if (width > 580) {
        line(x, z, U, V, 156, 9, 0x788958);
        for (let s = 700; s < len - 450; s += 980)
          trees.push([u0 + (s * dx) / cm, v0 + (s * dz) / cm, 420]);
      } else
        for (let s = 180; s < len - 190; s += 530)
          line(...at(s, 0), ...at(s + 155, 0), 10, 11, 0xe6dec8);
      for (let s = 690; s < len - 520; s += 560 + rand() * 1100) {
        let sign = rand() < 0.5 ? -1 : 1;
        car(
          ...at(s, sign * (width > 580 ? 195 : 95)),
          Math.atan2(dz, dx) + (sign < 0 ? pi : 0),
        );
      }
      for (let s = 510; s < len - 280; s += 1230) {
        const sign = rand() > 0.5 ? 1 : -1;
        trees.push([
          u0 + (s * dx - sign * dz * (width * 0.5 + 164)) / cm,
          v0 + (s * dz + sign * dx * (width * 0.5 + 164)) / cm,
          555 + rand() * 435,
        ]);
      }
    }
  }
  for (const [u0, v0, r] of site.circles) {
    const x = X(u0),
      z = Z(v0);
    disk(x, z, r + 290, 18, 0x676867);
    disk(x, z, r, 21, 0xe4d1b2);
    disk(x, z, r - 48, 25, 0x7e8d4d);
    disk(x, z, r * 0.45, 28, 0xccaf83);
    for (const s of [-1, 1])
      for (let i = -5; i <= 5; i++)
        box(x + s * (r + 530), z + 45 * i, 20, 184, 23, 2, 0xe5dfcf);
  }
  function house(u0, v0, floors, ww, dd, red = false, far = false) {
    const x = X(u0),
      z = Z(v0),
      w = ww * cm,
      d = dd * cm,
      h = 300 * floors,
      sk = [0xe4dccb, 0xf5ead9, 0xd6cdc3, 0xddcdbb, 0xcabea8, 0xeee7d6][
        Math.floor(rand() * 6)
      ];
    box(x, z, 0, w + 230, d + 235, 3, 0xbbae95);
    box(x + 210, z + 100, 6, w + 155, d + 114, 1, 0x757664);
    box(x, z, 8, w, d, h, sk);
    if (!far) {
      const shade = red ? 0xb59174 : 0xcac0b1;
      for (const side of [-1, 1]) {
        box(x + side * (w * 0.5 + 12), z + d * 0.18, 8, 34, d * 0.22, h, shade);
        box(x, z + side * (d * 0.5 + 5), 18, w + 20, 20, 68, 0x928477);
        if (!red) {
          box(
            x + w * 0.31,
            z + side * (d / 2 + 15),
            12,
            w * 0.13,
            43,
            h,
            0xada394,
          );
          box(
            x + w * 0.31,
            z + side * (d / 2 + 37),
            75,
            w * 0.09,
            5,
            h - 75,
            0x5f6a6e,
          );
        }
        for (let j = 0; j < floors; j++) {
          const yy = j * 300;
          box(x + side * (w / 2 + 7), z, yy + 268, 26, d + 20, 22, 0xe8e0d2);
          if (!red && j > 0) {
            box(
              x + side * (w / 2 + 78),
              z - d * 0.21,
              yy + 18,
              170,
              401,
              35,
              0xede6d7,
            );
            box(
              x + side * (w / 2 + 155),
              z - d * 0.21,
              yy + 49,
              15,
              402,
              88,
              0x829596,
            );
          }
        }
      }
    }
    if (!far) {
      for (let i = 0; i < floors; i++) {
        const y = 300 * i + 14;
        for (let s of [-1, 1]) {
          for (let j = -w / 2 + 175; j < w / 2 - 70; j += 345) {
            box(
              x + j,
              z + s * (d / 2 + 4),
              y + 94,
              147,
              12,
              122,
              rand() < 0.26 ? 0xb5b8ae : 0x576068,
            );
            box(x + j, z + s * (d / 2 + 8), y + 86, 159, 19, 10, 0xe2dece);
          }
          for (let j = -d / 2 + 172; j < d / 2 - 78; j += 320) {
            box(
              x + s * (w / 2 + 4),
              z + j,
              y + 86,
              14,
              154,
              138,
              rand() < 0.32 ? 0x9ca5aa : 0x425765,
            );
          }
          if (!red) {
            box(x - w * 0.18, z + s * (d / 2 + 71), y, 560, 167, 26, 0xf3f0e5);
            box(
              x - w * 0.18,
              z + s * (d / 2 + 144),
              y + 21,
              560,
              15,
              88,
              0x869b9e,
            );
            box(
              x - w * 0.18,
              z + s * (d / 2 + 144),
              y + 109,
              560,
              16,
              8,
              0xf7efe2,
            );
            box(x + s * w * 0.24, z, y + 180, w * 0.26, d + 27, 28, 0xc7bfaf);
          }
        }
      }
    }
    if (red) {
      const k = [0xac6044, 0xc58061, 0xd79172, 0xbb6942][
          Math.floor(rand() * 4)
        ],
        y = G + h + 5;
      const [a, b, c, d1, e, f] = [
        [-0.54, -0.54, 0],
        [0.54, -0.54, 0],
        [0.54, 0.54, 0],
        [-0.54, 0.54, 0],
        [0, -0.22, 230],
        [0, 0.22, 230],
      ].map(([u, v, t]) => [x + u * w, y + t, z + d * v]);
      quad(a, b, e, e, k, 0.89);
      quad(b, c, f, e, k, 0.66);
      quad(c, d1, f, f, k, 0.95);
      quad(d1, a, e, f, k, 1.18);
      box(x + w * 0.25, z + 20, h + 144, 164, 125, 33, 0x4b5b64);
    } else {
      box(x, z, h + 10, w + 24, d + 24, 34, 0xe5e2d9);
      box(x, z, h + 45, w * 0.37, d * 0.38, 236, 0xd8d3cb);
      if (!far)
        for (let j = 0; j < 3; j++) {
          box(
            x - w * 0.35,
            z + d * (j - 1) * 0.21,
            h + 50,
            162,
            105,
            47,
            0x485866,
          );
          box(
            x - w * 0.32,
            z + d * (j - 1) * 0.21 + 79,
            h + 50,
            75,
            71,
            110,
            0xede6d6,
          );
        }
    }
  }
  for (const a of site.red)
    house(...a, 2, 24 + rand() * 5, 22 + rand() * 4, true);
  for (const a of site.blocks) house(...a);
  // Distant skyline only. No parcel level inference outside the mapped area.
  for (let i = 0; i < 260; i++) {
    const u0 = rand() * 1520 - 300,
      v0 = rand() * 1380 - 305;
    if (u0 > 20 && u0 < 916 && v0 > 5 && v0 < 762) continue;
    house(
      u0,
      v0,
      1 + Math.floor(rand() * 4),
      24 + rand() * 13,
      31,
      false,
      true,
    );
  }
  for (let i = 0; i < 750; i++) {
    const x = rand() * 1300 - 195,
      z = rand() * 1090 - 201;
    if (Math.hypot(x - 462, z - 367) > 166)
      trees.push([x, z, 590 + rand() * 740]);
  }
  // Textured pavements, planters and cast shadows at street level.
  const board = document.createElement("canvas");
  board.width = board.height = 2048;
  const pen = board.getContext("2d"),
    S = 2048 / 30000;
  pen.translate(1024, 1024);
  pen.scale(S, S);
  pen.fillStyle = "#99976d";
  pen.fillRect(-15000, -15000, 30000, 30000);
  function cloud(x, z, r, color) {
    const grad = pen.createRadialGradient(x, z, r * 0.18, x, z, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, "rgba(60,72,33,0)");
    pen.fillStyle = grad;
    pen.fillRect(x - r, z - r, r * 2, r * 2);
  }
  for (let k = 0; k < 1950; k++)
    cloud(
      rand() * 30000 - 15000,
      rand() * 30000 - 15000,
      270 + rand() * 840,
      rand() < 0.65 ? "#616836b0" : "#b99b62ac",
    );
  const buildings = [
    ...site.blocks,
    ...site.red.map(([a, b]) => [a, b, 2, 25, 24]),
  ];
  for (const [a, b, f, w, d] of buildings) {
    const x = X(a),
      z = Z(b),
      W = w * cm,
      D = d * cm;
    pen.fillStyle = f < 4 ? "#707c46" : "#b8ac93";
    pen.fillRect(x - W / 2 - 485, z - D / 2 - 415, W + 970, D + 830);
    pen.strokeStyle = "#e1d2bb";
    pen.lineWidth = 42;
    pen.strokeRect(x - W / 2 - 426, z - D / 2 - 365, W + 852, D + 730);
    pen.fillStyle = "#b9ad98";
    pen.fillRect(x - W / 2 - 159, z - D / 2 - 140, W + 318, D + 280);
    pen.fillStyle = "#9a9186";
    pen.fillRect(x - W / 2 - 535, z - 88, 560, 228);
    if (f > 3) {
      pen.fillStyle = "#868375";
      pen.fillRect(x - W / 2 - 475, z - D / 2 - 530, W + 800, 530);
      for (let m = 0; m < W; m += 284) {
        pen.fillStyle = "#d1caba";
        pen.fillRect(x - W / 2 + m, z - D / 2 - 532, 15, 490);
        if (rand() < 0.54) car(x - W / 2 + m + 116, z - D / 2 - 256, pi / 2);
      }
    }
    for (let i = 0; i < 7; i++) {
      const u = a + (rand() - 0.5) * (w + 13),
        v = b + (i % 2 ? 1 : -1) * (d / 2 + 6);
      if (Math.hypot(u - 466, v - 358) < 280)
        trees.push([u, v, 260 + rand() * 420]);
    }
  }
  pen.lineJoin = "round";
  pen.lineCap = "round";
  for (const [width, ...pts] of site.roads) {
    for (const [extra, color] of [
      [424, "#b6a596"],
      [60, "#eee7d2"],
      [0, "#686a68"],
    ]) {
      pen.beginPath();
      pen.lineWidth = width + extra;
      pen.strokeStyle = color;
      for (const [u, v] of pts) pen.lineTo(X(u), Z(v));
      pen.stroke();
    }
    if (width > 550) {
      pen.beginPath();
      pen.lineWidth = 128;
      pen.strokeStyle = "#979762";
      for (const [u, v] of pts) pen.lineTo(X(u), Z(v));
      pen.stroke();
    } else {
      pen.beginPath();
      pen.setLineDash([160, 340]);
      pen.lineWidth = 12;
      pen.strokeStyle = "#d2cfc9";
      for (const [u, v] of pts) pen.lineTo(X(u), Z(v));
      pen.stroke();
      pen.setLineDash([]);
    }
  }
  for (const [a, b, r] of site.circles) {
    const x = X(a),
      z = Z(b);
    for (const [radius, color] of [
      [r + 356, "#626561"],
      [r + 122, "#ded3bb"],
      [r + 73, "#b39971"],
      [r, "#536635"],
      [r * 0.7, "#cbb58c"],
      [r * 0.4, "#ac8c5f"],
    ]) {
      pen.beginPath();
      pen.arc(x, z, radius, 0, pi * 2);
      pen.fillStyle = color;
      pen.fill();
    }
    for (let i = 0; i < 14; i++) {
      const x1 = x + Math.sin(i * 0.449) * r * 0.81,
        z1 = z + Math.cos(i * 0.449) * r * 0.81;
      trees.push([x1 / cm + u, z1 / cm + v, 102]);
    }
    for (let j = -6; j <= 6; j++) {
      pen.fillStyle = "#e8e4d4";
      pen.fillRect(x - 213, z - 967 + j * 38, 360, 18);
      pen.fillRect(x + 938, z - 250 + j * 46, 177, 27);
      pen.fillRect(x - 1120, z - 250 + j * 46, 177, 27);
    }
  }
  for (const [a, b, f, w, d] of buildings) {
    const x = X(a),
      z = Z(b),
      W = (w * cm) / 2,
      D = (d * cm) / 2,
      h = 287 * f;
    pen.fillStyle = "#1c233959";
    pen.beginPath();
    for (const [dx, dz] of [
      [-W, D],
      [-W, -D],
      [h - W, -D - h * 0.45],
      [h + W, -D - h * 0.45],
      [h + W, D - h * 0.45],
      [W, D],
    ])
      pen.lineTo(x + dx, z + dz);
    pen.fill();
  }
  for (let i = trees.length - 1; i >= 0; i--) {
    const [x, z, h] = trees[i];
    if (
      h !== 102 &&
      site.circles.some(([a, b, r]) => Math.hypot(x - a, z - b) * cm < r + 760)
    )
      trees.splice(i, 1);
  }
  for (const [a, b, h = 660] of trees) {
    const x = X(a),
      z = Z(b);
    cloud(x, z, h * 0.47, "#1e3125cf");
    cloud(x + h * 0.44, z - h * 0.24, h * 0.6, "#19232cbb");
  }
  pen.resetTransform();
  pen.globalAlpha = 0.22;
  pen.globalCompositeOperation = "overlay";
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++)
      pen.drawImage(maps.asphalt.image, i * 512, j * 512, 512, 512);
  const roadMap = new T.CanvasTexture(board);
  roadMap.anisotropy = 4;
  roadMap.colorSpace = T.SRGBColorSpace;
  const ground = mesh(
    new T.PlaneGeometry(30000, 30000),
    new T.MeshBasicMaterial({ map: roadMap }),
  );
  ground.rotation.x = -pi / 2;
  ground.position.y = G + 32;

  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }));
  // Two intersecting cutouts per tree, procedurally shaded foliage.
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  let ctx = c.getContext("2d");
  ctx.fillStyle = "#534735";
  ctx.fillRect(248, 179, 15, 335);
  for (let i = 0; i < 90; i++) {
    const t = rand() * 6.28,
      rad = Math.sqrt(rand()),
      x = 253 + Math.sin(t) * rad * 183,
      y = 218 + Math.cos(t) * rad * 163;
    for (let j = 0; j < 110; j++) {
      const t = rand() * 6.28,
        r = Math.sqrt(rand()) * 64,
        s = 4 + rand() * 7,
        lum =
          20 +
          rand() * 15 +
          (216 - y) * 0.04 -
          (x - 240) * 0.021 +
          Math.sin(t) * 6;
      ctx.fillStyle = "hsl(" + (69 + rand() * 33) + ",30%," + lum + "%)";
      ctx.beginPath();
      ctx.arc(x + r * Math.cos(t), y + r * Math.sin(t), s, 0, 6.283);
      ctx.fill();
    }
  }
  const canopy = new T.CanvasTexture(c);
  canopy.colorSpace = T.SRGBColorSpace;
  const ps = [],
    uv = [],
    colors = [];
  for (const [u0, v0, h = 680 + rand() * 410] of trees) {
    const x = X(u0),
      z = Z(v0),
      w = h * (0.64 + rand() * 0.4),
      tone = 0.76 + rand() * 0.55;
    for (const [dx, dz] of [
      [w * 0.49, 0],
      [0, w * 0.49],
      [w * 0.32, w * 0.32],
    ]) {
      for (const [a, b] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [0, 1],
        [1, 0],
        [1, 1],
      ]) {
        ps.push(x + (2 * a - 1) * dx, G + h * b, z + (2 * a - 1) * dz);
        uv.push(a, b);
        colors.push(tone, tone, tone * 0.94);
      }
    }
  }
  const foliage = new T.BufferGeometry();
  foliage.setAttribute("position", new T.Float32BufferAttribute(ps, 3));
  foliage.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  foliage.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  mesh(
    foliage,
    new T.MeshBasicMaterial({
      map: canopy,
      side: T.DoubleSide,
      vertexColors: true,
      alphaTest: 0.35,
    }),
  );
  return town;
}
