import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const DARK: Surf = { s: SURF.plain, c: 0x33383c };
const INFILL: Surf = { s: SURF.stucco, c: 0xd6d0c4 };
const ROOF: Surf = { s: SURF.seam, c: 0x9fb0bc };
const RIM: Surf = { s: SURF.metal, c: 0x8d969c };
const SOFFIT: Surf = { s: SURF.plain, c: 0xa9a59d };
const CAB: Surf = { s: SURF.metal, c: 0x5c6266 };

function strip(k: MassSite, e: Edge, xs: number[], lo: number[], hi: number[], o0: number, o1: number, face: Surf, top: Surf, under: Surf) {
  const m = k.m;
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], b = xs[i + 1];
    const q = (y0: number, y1: number): P3[] => [at(e, a, y0, o0), at(e, b, y1, o0), at(e, b, y1, o1), at(e, a, y0, o1)];
    m.paint(face).faceTo([at(e, a, lo[i], o1), at(e, b, lo[i + 1], o1), at(e, b, hi[i + 1], o1), at(e, a, hi[i], o1)], e.nx, 0, e.nz);
    if ((k.lod < 2 && top !== INFILL) || top === ROOF) m.paint(top).faceTo(q(hi[i], hi[i + 1]), 0, 1, 0);
    if (k.lod < 2 && (under !== INFILL) && !(k.lod && under === DARK)) m.paint(under).faceTo(q(lo[i], lo[i + 1]), 0, -1, 0);
  }
}

const SEG: Record<string, [number, number, number, number]> = {
  a: [0, 1, 1, 1], b: [1, 0.5, 1, 1], c: [1, 0, 1, 0.5], d: [0, 0, 1, 0], e: [0, 0, 0, 0.5], f: [0, 0.5, 0, 1], g: [0, 0.5, 1, 0.5], i: [0.5, 0, 0.5, 1],
};
const DIGITS = ['i', 'abc', 'abcdef', 'abcdg'];

function numerals(k: MassSite, e: Edge, s: number, top: number) {
  const w = 0.17, h = 0.28, t = 0.028;
  k.m.paint(DARK);
  DIGITS.forEach((d, i) => {
    const y = top - h - i * (h + 0.09);
    for (const c of d) { const [a, b, p, q] = SEG[c]; k.m.wall(e, s + a * w - t, s + p * w + t, y + b * h - t, y + q * h + t, 0, 0, 0.05); }
  });
}

const pl = (c: number): Surf => ({ s: SURF.plain, c });
const LINER = pl(0xdfe6ea), STEEL = pl(0x9aa3a8), WET: Surf = { s: SURF.glass, c: 0x2c3236 };
const BLUE = pl(0x2a6fc4), RED = pl(0xc8392e), YELLOW = pl(0xe0b020), ORANGE = pl(0xe2532a);
const LAMP: Surf = { s: SURF.lamp, c: 0xdfeeff };

const LANE = edgeAB([-1584.6, 1308.4], [-1546.6, 1308.7]);
const KIOSK = [-3.2, -2.7] as const;

function tunnel(k: MassSite, head: number) {
  const m = k.m, e = LANE, L = e.len, g = (s: number) => k.groundY(-1584.6 + s, 1308.5);
  const flat = (s0: number, s1: number, o0: number, o1: number, up: number) => m.faceTo([at(e, s0, g(s0) + up, o0), at(e, s1, g(s1) + up, o0), at(e, s1, g(s1) + up, o1), at(e, s0, g(s0) + up, o1)], 0, 1, 0);
  const side = (s0: number, s1: number, y0: number, y1: number, o: number) => m.faceTo([at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s0, y1, o)], -e.nx * Math.sign(o), 0, -e.nz * Math.sign(o));
  const post = (s: number, o: number, w: number, y0: number, y1: number) => m.ebox(e, s - w, s + w, y0, y1, o - w, o + w, 3);

  const w = edgeAB([-1584.6, 1302.2], [-1584.6, 1313.4]), c = 6.2, y0 = g(0);
  m.paint(DARK);
  if (k.lod === 2) { m.wall(w, c - 2.3, c - 1.95, y0, head, 0, 0, 0.1); m.wall(w, c + 1.95, c + 2.3, y0, head, 0, 0, 0.1); m.wall(w, c - 2.3, c + 2.3, head, head + 0.3, 0, 0, 0.1); return; }
  m.ebox(w, c - 2.3, c - 1.95, y0 - 0.2, head + 0.3, 0, 0.16, 1);
  m.ebox(w, c + 1.95, c + 2.3, y0 - 0.2, head + 0.3, 0, 0.16, 1);
  m.ebox(w, c - 2.3, c + 2.3, head - 0.05, head + 0.3, 0, 0.18);
  m.paint(STEEL).ebox(e, 0.1, 0.5, head - 0.4, head, -1.95, 1.95, 2);
  m.paint(YELLOW);
  if (!k.lod) for (const o of [-2.15, 2.15]) { const [x, , z] = at(e, -0.5, 0, o); m.cyl(x, y0 - 0.2, z, 0.1, 0.1, 1.2, 6); }

  for (const o of [-1.96, 1.96]) {
    m.paint(LINER); side(0.05, L - 0.05, y0 - 0.3, head, o);
    m.paint(BLUE); side(0.05, L - 0.05, y0 + 1.1, y0 + 1.5, o * 0.99);
  }
  m.paint(LINER).faceTo([at(e, 0.05, head - 0.03, -1.96), at(e, L - 0.05, head - 0.03, -1.96), at(e, L - 0.05, head - 0.03, 1.96), at(e, 0.05, head - 0.03, 1.96)], 0, -1, 0);
  const seg = k.lod ? 2 : 6;
  for (let i = 0; i < seg; i++) {
    const a = (L * i) / seg, b = (L * (i + 1)) / seg;
    m.paint(WET); flat(a, b, -1.95, 1.95, 0.17);
    m.paint(YELLOW); flat(a, b, -1.0, -0.9, 0.2); if (!k.lod) flat(a, b, -0.6, -0.5, 0.2);
  }

  for (const s of k.lod ? [2.5] : [2.5, 16, 30, 35.5]) {
    const y = g(s);
    m.paint(STEEL); post(s, -1.65, 0.08, y, head - 0.5); post(s, 1.65, 0.08, y, head - 0.5);
    m.ebox(e, s - 0.1, s + 0.1, head - 0.65, head - 0.45, -1.75, 1.75);
    if (s < 32) m.paint(LAMP).ebox(e, s + 0.6, s + 3.0, head - 0.12, head - 0.04, -0.15, 0.15, 2);
  }
  for (const [s, surf] of (k.lod ? [[5, BLUE], [33, RED]] : [[5, BLUE], [10, RED], [20, BLUE], [25, RED], [33, RED]]) as [number, Surf][]) {
    const y = g(s);
    m.paint(surf);
    for (const o of [-1.62, 1.62]) {
      const [x, , z] = at(e, s, 0, o);
      m.cyl(x, y + 0.25, z, 0.32, 0.32, 2.2, k.lod ? 5 : 8);
      if (!k.lod) { m.paint(STEEL).cyl(x, y + 2.45, z, 0.05, 0.05, head - y - 2.45, 4, false); m.paint(surf); }
    }
  }
  for (const s of k.lod ? [7.5] : [7.5, 22.5, 31.5]) {
    const y = head - 0.85, r = 0.38, n = k.lod ? 4 : 8;
    m.paint(s < 10 || s > 30 ? RED : BLUE);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, Q = (t: number, o: number) => at(e, s + Math.cos(t) * r, y + Math.sin(t) * r, o);
      m.faceTo([Q(a, -1.5), Q(b, -1.5), Q(b, 1.5), Q(a, 1.5)], Math.cos((a + b) / 2), Math.sin((a + b) / 2), 0);
    }
  }

  const [ks, ko] = KIOSK, ky = g(ks);
  m.paint(STEEL).ebox(e, ks - 0.9, ks + 0.9, ky - 0.2, ky + 0.3, ko - 0.4, ko + 0.4, 1);
  m.paint(DARK).ebox(e, ks - 0.35, ks + 0.35, ky + 0.15, ky + 1.9, ko - 0.22, ko + 0.22, 1);
  m.paint(ORANGE).ebox(e, ks - 0.4, ks + 0.4, ky + 1.9, ky + 2.25, ko - 0.27, ko + 0.27);
  m.paint(LAMP).wall(e, ks - 0.22, ks + 0.22, ky + 1.2, ky + 1.6, 0, 0, ko + 0.23);
  m.paint(YELLOW).wall(e, ks - 0.15, ks + 0.15, ky + 0.95, ky + 1.1, 0, 0, ko + 0.23);
}

const CONCRETE: Surf = { s: SURF.concrete, c: 0xb3afa6 };
const CURB: Surf = { s: SURF.concrete, c: 0xc6c2b9 };
const GRAVEL: Surf = { s: SURF.gravel, c: 0xa39a8c };
const PAINT = pl(0xf4f4f0), TRACK: Surf = { s: SURF.concrete, c: 0x8e8b85 }, GATE = pl(0xe6e8e8);

type Col = [number, number, number];
const LOT: Col[][] = [
  [[-1600, 1290.2, 1302.2], [-1598.8, 1288.6, 1302.2], [-1596.5, 1288.6, 1302.2], [-1546.6, 1288.6, 1302.2]],
  [[-1546.6, 1288.6, 1299.6], [-1543, 1288.6, 1299.6], [-1537, 1290.6, 1299.6], [-1532.5, 1291.4, 1299.6]],
  [[-1600, 1302.0, 1313.7], [-1596.5, 1302.0, 1313.7], [-1584.6, 1302.0, 1313.7]],
  [[-1546.6, 1304.6, 1313.7], [-1544.4, 1304.6, 1313.7], [-1541.5, 1306.4, 1313.7], [-1538.5, 1309, 1313.7], [-1535.6, 1313.4, 1313.7]],
  [[-1600, 1313.4, 1323.6], [-1596, 1313.4, 1324.8], [-1544, 1313.4, 1324.8], [-1539, 1313.4, 1323.6], [-1536, 1313.4, 1320.6], [-1532.5, 1313.4, 1319.4]],
];
const RIMS: XZ[][] = [
  [[-1600, 1323.6], [-1600, 1290.2], [-1598.8, 1288.6], [-1543, 1288.6], [-1537, 1290.6], [-1532.5, 1291.4], [-1532.5, 1299.6], [-1546.6, 1299.6]],
  [[-1544.4, 1304.6], [-1541.5, 1306.4], [-1538.5, 1309], [-1535.8, 1313.4], [-1532.5, 1313.4], [-1532.5, 1319.4], [-1536, 1320.6], [-1539, 1323.6], [-1544, 1324.8], [-1596, 1324.8], [-1600, 1323.6]],
];

function rounded(cx: number, cz: number, hx: number, hz: number, r: number, n: number): XZ[] {
  const out: XZ[] = [];
  for (let q = 0; q < 4; q++) {
    const ox = cx + (q === 0 || q === 3 ? hx - r : r - hx), oz = cz + (q < 2 ? hz - r : r - hz);
    for (let i = 0; i <= n; i++) { const a = ((q + i / n) * Math.PI) / 2; out.push([ox + Math.cos(a) * r, oz + Math.sin(a) * r]); }
  }
  return out;
}
function smooth(path: XZ[], passes: number): XZ[] {
  for (let n = 0; n < passes; n++) {
    const out: XZ[] = [path[0]];
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, b] = path[i], [c, d] = path[i + 1];
      out.push([a * 0.75 + c * 0.25, b * 0.75 + d * 0.25], [a * 0.25 + c * 0.75, b * 0.25 + d * 0.75]);
    }
    out.push(path[path.length - 1]);
    path = out;
  }
  return path;
}
function halfRound(x: number, cz: number, rx: number, rz: number, n: number): XZ[] {
  return Array.from({ length: n + 1 }, (_, i): XZ => { const a = (i / n - 0.5) * Math.PI; return [x - Math.cos(a) * rx, cz + Math.sin(a) * rz]; });
}

const ISLANDS: [number, number, number][] = [[-1588.6, -1568, 1292.05], [-1588.6, -1568, 1295.5]];

function kiosk(k: MassSite, x: number, z: number, y: number, side = -1) {
  const m = k.m;
  m.paint(DARK).box(x, y, z, 0.6, 1.75, 0.42);
  m.paint(ORANGE).box(x, y + 1.75, z, 0.7, 0.28, 0.52);
  if (k.lod) return;
  const f = z + side * 0.22;
  m.paint(LAMP).faceTo([[x - 0.18, y + 1.15, f], [x + 0.18, y + 1.15, f], [x + 0.18, y + 1.5, f], [x - 0.18, y + 1.5, f]], 0, 0, side);
  const gx = x - 1.3;
  m.paint(GATE).box(gx, y, z, 0.34, 1.05, 0.3);
  m.paint(GATE).box(gx, y + 0.9, f, 0.08, 2.6, 0.05, 1, 0, 1);
  m.paint(RED).box(gx, y + 2.2, f, 0.1, 0.5, 0.07, 1, 0, 3);
  m.paint(DARK).box(gx + 0.4, y, z, 0.08, 2.1, 0.08, 1, 0, 3);
  m.box(gx + 0.4, y + 2.1, z, 0.3, 0.12, 0.12);
}

function lot(k: MassSite) {
  const m = k.m, lod = k.lod, lift = [0.15, 0.2, 0.25][lod], cell = [4, 20, 80][lod];
  const seen = new Map<number, number>();
  const high = (i: number, j: number) => {
    const key = (i + 2000) * 4096 + j;
    let y = seen.get(key);
    if (y === undefined) {
      y = -Infinity;
      for (const [a, b] of [[0, 0], [-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]]) y = Math.max(y, k.groundY(i * 2 + a, j * 2 + b));
      seen.set(key, y);
    }
    return y;
  };
  const Y = (x: number, z: number, d = 0) => {
    const u = x / 2, v = z / 2, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const n = high(i, j) * (1 - fu) + high(i + 1, j) * fu, q = high(i, j + 1) * (1 - fu) + high(i + 1, j + 1) * fu;
    const edge = Math.min(1, Math.max(0, Math.min(x + 1600, -1532.5 - x) / 3.5));
    return n * (1 - fv) + q * fv + 0.04 + (lift - 0.04) * edge + d;
  };
  const P = (x: number, z: number, d = 0): P3 => [x, Y(x, z, d), z];
  const UP = 0.14;

  if (lod < 2) for (const [x0, , z] of ISLANDS) kiosk(k, x0 + 5.4, z, Y(x0 + 5.4, z, UP));
  const kx = -1589.6, kz = 1299.9;
  if (!k.col && lod < 2) m.paint(CURB).box(kx + 0.5, Y(kx, kz) - 0.2, kz, 2, 0.2 + UP, 0.9);
  if (lod < 2) kiosk(k, kx + 0.6, kz, Y(kx, kz, UP));

  const band = (cols: Col[], d = 0, step = cell) => {
    for (let c = 0; c + 1 < cols.length; c++) {
      const [xa, a0, a1] = cols[c], [xb, b0, b1] = cols[c + 1];
      const nx = Math.max(1, Math.ceil((xb - xa) / step - 0.2)), nz = Math.max(1, Math.ceil(Math.max(a1 - a0, b1 - b0) / step - 0.2));
      const G = (i: number, j: number) => {
        const u = i / nx, v = j / nz, z0 = a0 + (b0 - a0) * u, z1 = a1 + (b1 - a1) * u;
        return P(xa + (xb - xa) * u, z0 + (z1 - z0) * v, d);
      };
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) m.faceTo([G(i, j), G(i + 1, j), G(i + 1, j + 1), G(i, j + 1)], 0, 1, 0);
    }
  };
  const rect = (x0: number, z0: number, x1: number, z1: number, d: number, step = cell) => band([[x0, z0, z1], [x1, z0, z1]], d, step);
  const line = (path: XZ[], w: number, d: number, off = 0) => {
    const edge = path.map(([x, z], i): [P3, P3] => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const ox = -(b[1] - a[1]) / L, oz = (b[0] - a[0]) / L;
      return [P(x + ox * (off - w / 2), z + oz * (off - w / 2), d), P(x + ox * (off + w / 2), z + oz * (off + w / 2), d)];
    });
    for (let i = 0; i + 1 < edge.length; i++) m.faceTo([edge[i][0], edge[i + 1][0], edge[i + 1][1], edge[i][1]], 0, 1, 0);
  };
  const skirt = (path: XZ[], top: number, low: number, step: number, inside?: XZ) => {
    for (let c = 0; c + 1 < path.length; c++) {
      const [xa, za] = path[c], [xb, zb] = path[c + 1], L = Math.hypot(xb - xa, zb - za);
      if (L < 0.01) continue;
      let ox = (zb - za) / L, oz = -(xb - xa) / L;
      if (inside && ox * ((xa + xb) / 2 - inside[0]) + oz * ((za + zb) / 2 - inside[1]) < 0) { ox = -ox; oz = -oz; }
      const n = Math.max(1, Math.ceil(L / step - 0.2));
      for (let i = 0; i < n; i++) {
        const x0 = xa + ((xb - xa) * i) / n, z0 = za + ((zb - za) * i) / n, x1 = xa + ((xb - xa) * (i + 1)) / n, z1 = za + ((zb - za) * (i + 1)) / n;
        m.faceTo([P(x0, z0, low), P(x1, z1, low), P(x1, z1, top), P(x0, z0, top)], ox, 0, oz);
      }
    }
  };
  const bed = (ring: XZ[], fill: Surf) => {
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    m.paint(fill).faceTo(ring.map(([x, z]) => P(x, z, UP)), 0, 1, 0);
    if (!lod) { m.paint(CURB); skirt([...ring, ring[0]], UP, -0.05, 8, [cx, cz]); }
  };

  m.paint(CONCRETE);
  LOT.forEach((b, i) => band(b, i === 2 || i === 3 ? -0.008 : 0));
  if (!lod) for (const r of RIMS) skirt(r, 0, -0.4, cell);

  const n = [3, 1, 1][lod];
  m.paint(GRAVEL); rect(-1586, 1313.4, -1546.6, 1315.3, UP);
  if (!lod) {
    m.paint(CURB); rect(-1586, 1315.3, -1546.6, 1315.5, UP + 0.01);
    skirt([[-1546.6, 1313.4], [-1546.6, 1315.5], [-1586, 1315.5], [-1586, 1313.4]], UP + 0.01, -0.05, cell);
  }
  bed(halfRound(-1588.1, 1302.9, 4.4, 2.3, lod ? 4 : 10), GRAVEL);
  if (lod < 2) bed(rounded(-1590.2, 1313.4, 3.4, 2.1, 1.8, n), GRAVEL);
  if (lod === 2) return;

  for (const [x0, x1, z] of ISLANDS) {
    m.paint(CURB); rect(x0, z - 0.45, x1, z + 0.45, UP, 7);
    if (!lod) skirt([[x0, z - 0.45], [x1, z - 0.45], [x1, z + 0.45], [x0, z + 0.45], [x0, z - 0.45]], UP, -0.05, 7);
  }
  m.paint(CONCRETE); line(smooth([[-1544.6, 1301], [-1541.5, 1301.1], [-1538.6, 1302.6], [-1536.4, 1305.6], [-1534.6, 1309.6], [-1534.2, 1314.2]], lod ? 0 : 1), 1.5, -0.01);

  if (lod) return;
  m.paint(TRACK);
  const exit = smooth([[-1546.6, 1308.7], [-1542.5, 1309.2], [-1539.6, 1311.6], [-1538.8, 1315], [-1540.6, 1318.4], [-1545, 1320.2], [-1552, 1320.4]], 1);
  for (const o of [-0.8, 0.8]) line(exit, 0.4, 0.02, o);

  m.paint(PAINT);
  const d = 0.03;
  for (const [, x1, z] of ISLANDS) {
    for (let x = x1 + 1; x < -1556; x += 3) rect(x, z - 0.08, x + 2, z + 0.08, d);
  }
  for (const z of [1290.4, 1293.8, 1297.3]) rect(-1582.2, z - 1.1, -1581.9, z + 1.1, d);
  const arrow = (x: number, z: number, dir: number) => {
    const a = x - dir * 1.4, b = x + dir * 0.3;
    rect(Math.min(a, b), z - 0.14, Math.max(a, b), z + 0.14, d);
    m.faceTo([P(b, z - 0.6, d), P(b, z + 0.6, d), P(x + dir * 1.5, z, d)], 0, 1, 0);
  };
  arrow(-1550, 1295.8, -1); arrow(-1563, 1293.8, -1); arrow(-1563, 1297.3, -1); arrow(-1591, 1308.5, 1);
  arrow(-1560, 1320.2, -1); arrow(-1580, 1320.2, -1);
}

export default {
  id: 'osm:way/332091962',
  keepCorrections: true,
  arrange(_city, model) {
    for (const d of model.detail ?? []) for (const w of d.walls) if (Math.abs(w.e.nx) > 0.9) for (const p of w.fit?.portals ?? []) p.trim = false;
  },
  draw(k) {
    const n = [14, 5, 3][k.lod];
    if (k.mass.part === 1) {
      const e = edgeAB([-1546.6, 1313.4], [-1546.6, 1302.2]);
      const c = 4.7, hw = 2.0, y0 = k.model.base, head = k.detail.hollows?.[0]?.top ?? y0 + 3.5;
      const rise = 0.7, t = 0.55, xs: number[] = [], arc: number[] = [];
      for (let i = 0; i <= n; i++) { const u = (i / n) * 2 - 1; xs.push(c + u * hw); arc.push(head - rise * u * u); }
      strip(k, e, xs, arc, xs.map(() => head + 0.05), 0, 0.06, INFILL, INFILL, INFILL);
      strip(k, e, xs, arc.map((y) => y - 0.04), arc.map((y) => y + t), 0, 0.18, DARK, DARK, DARK);
      k.m.paint(DARK);
      k.m.relief(e, c - hw - t, c - hw + 0.02, y0 - 0.2, head - rise + t, 0.18, k.lod === 2);
      k.m.relief(e, c + hw - 0.02, c + hw + t, y0 - 0.2, head - rise + t, 0.18, k.lod === 2);
      k.m.relief(e, c + hw + t, 8.8, head - rise, head - rise + t, 0.14, k.lod > 0);

      const rx: number[] = [], ry: number[] = [];
      for (let i = 0; i <= n; i++) {
        const s = 0.05 + (i / n) * 11.1, h = k.detail.roof.heightAt(-1547, 1313.4 - s);
        rx.push(s); ry.push(Number.isFinite(h) ? h + 0.06 : k.mass.y1);
      }
      strip(k, e, rx, ry.map((y) => y - 0.32), ry, -0.1, 1.3, RIM, ROOF, SOFFIT);
      tunnel(k, head);
      lot(k);
    } else if (k.mass.part === 2 && k.lod < 2) {
      const e = edgeAB([-1544.5, 1304.6], [-1544.5, 1300.4]), y = k.model.base;
      if (k.lod === 0) numerals(k, e, 3.5, y + 7.15);
      k.m.paint(CAB);
      k.m.ebox(e, 0.65, 1.45, y + 0.8, y + 2.0, 0, 0.25);
      k.m.ebox(e, 1.55, 1.85, y + 0.9, y + 1.9, 0, 0.18);
      k.m.ebox(e, 0.3, 0.55, y + 1.1, y + 1.8, 0, 0.15);
    }
  },
  collide(k) {
    if (k.mass.part !== 1) return;
    const [s, o] = KIOSK, y = k.groundY(-1584.6 + s, 1308.5);
    k.m.ebox(LANE, s - 0.35, s + 0.35, y - 0.2, y + 2.2, o - 0.22, o + 0.22);
  },
} satisfies Site;
