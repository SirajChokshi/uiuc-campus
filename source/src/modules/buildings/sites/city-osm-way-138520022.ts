
import { SURF, at, edgeAB, pt2, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const SHELL: Surf = { s: SURF.plain, c: 0xe6e3d6 };
const RIB: Surf = { s: SURF.plain, c: 0xcfcbbd };
const FRAME: Surf = { s: SURF.plain, c: 0xa9b0b4 };
const DARK: Surf = { s: SURF.plain, c: 0x2a2c2e };
const BLADE: Surf = { s: SURF.plain, c: 0xb9bcbc };
const RAIL: Surf = { s: SURF.metal, c: 0xb0b4b6 };
const UNIT: Surf = { s: SURF.panel, c: 0xa9adae };
const UNIT2: Surf = { s: SURF.panel, c: 0x8e9396 };
const DUCT: Surf = { s: SURF.metal, c: 0x8a8f92 };
const GALV: Surf = { s: SURF.plain, c: 0x868b8e };
const MOTOR: Surf = { s: SURF.plain, c: 0x5f6a70 };
const CURB: Surf = { s: SURF.plain, c: 0x55585a };
const PAVE: Surf = { s: SURF.concrete, c: 0x9c9890 };
const JAMB: Surf = { s: SURF.plain, c: 0x3b3f43 };
const STEEL: Surf = { s: SURF.plain, c: 0x9a9d9f };

const X0 = 70.5, X1 = 99.5, Z0 = -850, Z1 = -840, DECK = 13.4;
const SX0 = 77.5, SX1 = 99, SZ0 = -838.3, SZ1 = -831.6, SDECK = 12.2;
const TAU = Math.PI * 2;

const sides = (x0: number, z0: number, x1: number, z1: number): Edge[] => [
  edgeAB([x0, z1], [x1, z1]), edgeAB([x1, z1], [x1, z0]), edgeAB([x1, z0], [x0, z0]), edgeAB([x0, z0], [x0, z1]),
];

function strip(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, lod: number) {
  if (lod === 0) m.relief(e, s0, s1, y0, y1, d, true);
  else m.wall(e, s0, s1, y0, y1, s0, y0, d);
}

function rail(m: MeshBuf, e: Edge, y: number, lod: number) {
  m.paint(RAIL);
  const o = -0.08;
  for (const h of lod === 0 ? [0.55, 1.07] : [1.07]) {
    m.wall(e, 0, e.len, y + h - 0.06, y + h, 0, 0, o);
    if (lod === 0) m.faceTo([at(e, 0, y + h - 0.06, o), at(e, e.len, y + h - 0.06, o), at(e, e.len, y + h, o), at(e, 0, y + h, o)], -e.nx, 0, -e.nz);
  }
  const n = Math.max(1, Math.round(e.len / (lod === 0 ? 2.4 : 5)));
  for (let i = 0; i < n; i++) {
    const s = (i * e.len) / n;
    if (lod === 0) m.ebox(e, s, s + 0.06, y, y + 1.07, o - 0.06, o, 3);
    else m.wall(e, s, s + 0.08, y, y + 1.07, 0, 0, o);
  }
}

function stack(m: MeshBuf, x: number, z: number, y: number, r: number, h: number, lod: number, big: boolean) {
  const floor = y + (big ? 1.65 : 0.08);
  const n = lod === 0 ? (big ? 24 : 14) : lod === 1 ? (big ? 12 : 8) : 6;
  const top = y + h, flare = big ? 0.22 : 0.12, rt = r + flare;
  const R = (f: number) => r + flare * f;
  const ring = (a: number, q: number, yy: number): P3 => [x + Math.cos(a) * q, yy, z + Math.sin(a) * q];
  if (lod === 2) {
    m.paint(SHELL).cyl(x, y, z, r, rt, h, n, false);
    m.paint(DARK).cyl(x, top - 0.2, z, rt * 0.95, rt * 0.95, 0.15, n);
    return;
  }
  if (big && lod === 0) {
    m.paint(RIB).cyl(x, y, z, r + 0.25, r, 0.4, n, false);
    m.paint(SHELL).cyl(x, y + 0.4, z, R(0.4 / h), rt, h - 0.4, n, false);
  } else m.paint(SHELL).cyl(x, y, z, r, rt, h, n, false);
  const ri = r - 0.08, ti = rt - 0.1;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, b = ((i + 1) / n) * TAU, c = (a + b) / 2;
    m.paint(RIB).faceTo([ring(a, ri, floor), ring(b, ri, floor), ring(b, ti, top), ring(a, ti, top)], -Math.cos(c), 0, -Math.sin(c));
    if (lod === 0) m.paint(SHELL).faceTo([ring(a, ti, top), ring(b, ti, top), ring(b, rt + 0.05, top), ring(a, rt + 0.05, top)], 0, 1, 0);
  }
  m.paint(DARK).cyl(x, floor - 0.08, z, ri, ri, 0.08, n);
  const blades = big ? 8 : 6, by = y + h * (big ? 0.78 : 0.55), w = r * 0.15;
  m.paint(BLADE);
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * TAU + x, c = Math.cos(a), s = Math.sin(a);
    const P = (d: number, t: number): P3 => [x + c * d - s * t, by + t * 0.35, z + s * d + c * t];
    m.faceTo([P(0.3, -w * 0.5), P(ri - 0.08, -w), P(ri - 0.08, w), P(0.3, w * 0.5)], 0, 1, 0);
  }
  if (big) {
    for (const f of lod === 0 ? [0.32, 0.55, 0.78] : [0.6]) m.paint(RIB).cyl(x, y + h * f, z, R(f) + 0.08, R(f) + 0.08, 0.12, n, false);
  }
  if (lod > 0) return;
  m.paint(FRAME).cyl(x, by - 0.12, z, r * 0.2, r * 0.16, 0.28, 8);
  m.paint(SHELL).cyl(x, top - 0.14, z, rt + 0.05, rt + 0.05, 0.14, n, false);
  if (!big) return;
  m.paint(RIB);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU, c = Math.cos(a), s = Math.sin(a), q = R(0.5) + 0.03;
    m.box(x + c * q, y + 0.35, z + s * q, 0.16, h - 0.5, 0.07, c, s, 3);
  }
}

function mainBank(m: MeshBuf, B: number, lod: number) {
  const y0 = B + 7.9, y1 = B + DECK, lo = y0 + 1.1, hi = y1 - 0.4, mid = (lo + hi) / 2;
  sides(X0, Z0, X1, Z1).forEach((e, i) => {
    if (i % 2 === 0) {
      m.paint(FRAME);
      strip(m, e, 0, e.len, y0 + 0.6, lo, 0.12, lod);
      strip(m, e, 0, e.len, hi, y1, 0.12, lod);
      m.paint(DARK).wall(e, 0, e.len, y0, y0 + 0.6, 0, 0, 0.04);
      if (lod < 2) {
        m.paint(FRAME);
        strip(m, e, 0, e.len, mid - 0.07, mid + 0.07, 0.1, lod);
        const n = lod === 0 ? 30 : 15, w = lod === 0 ? 0.12 : 0.18;
        for (let j = 0; j <= n; j++) {
          const s = Math.min(e.len - w, (j * e.len) / n);
          strip(m, e, s, s + w, lo, hi, 0.1, lod);
          if (j % (n / 5) === 0) strip(m, e, Math.min(s, e.len - 0.25), Math.min(s, e.len - 0.25) + 0.25, y0, y0 + 0.6, 0.14, lod);
        }
        if (lod === 0) {
          const bay = e.len / n;
          for (const s of [0.1, e.len - 2 * bay]) {
            m.beam(at(e, s, lo, 0.14), at(e, s + 2 * bay - 0.1, hi, 0.14), 0.09);
            m.beam(at(e, s, hi, 0.14), at(e, s + 2 * bay - 0.1, lo, 0.14), 0.09);
          }
        }
      }
    } else if (lod === 0) {
      m.paint(FRAME);
      for (let j = 1; j < 10; j++) m.relief(e, j - 0.03, j + 0.03, y0, y1, 0.03, true);
      m.relief(e, 0, e.len, y1 - 0.3, y1, 0.08, true);
    }
    if (lod < 2) rail(m, e, y1, lod);
  });
  for (let i = 0; i < 5; i++) {
    const x = 73.4 + 5.8 * i;
    stack(m, x, -845, y1, 2.5, 2.7, lod, true);
    if (lod < 2) {
      m.paint(MOTOR).box(x + 1.2, y1, -848.5, 0.8, 0.75, 0.7);
      const z = Z1 + 0.55;
      m.paint(DUCT).cyl(x, y0, z, 0.32, 0.32, 5.2, lod ? 6 : 10);
      m.box(x, y0 + 4.6, z - 0.3, 0.6, 0.6, 0.9, 1, 0, 0);
    }
    if (lod === 0) {
      m.paint(GALV).box(x + 1.2, y1 + 0.3, -847.8, 0.14, 0.14, 0.9, 1, 0, 0);
      m.paint(MOTOR).cyl(x, y0 + 1.6, Z1 + 0.55, 0.42, 0.42, 0.3, 10);
    }
  }
  if (lod === 0) {
    m.paint(RAIL);
    for (const d of [-0.25, 0.25]) m.box(X0 - 0.2, y0, -847 + d, 0.05, 6.6, 0.05);
    for (let h = 0.3; h < 6.4; h += 0.35) m.box(X0 - 0.2, y0 + h, -847, 0.04, 0.04, 0.5, 1, 0, 0);
  }
}

function southBank(m: MeshBuf, B: number, lod: number) {
  const y0 = B + 7.9, y1 = B + SDECK;
  sides(SX0, SZ0, SX1, SZ1).forEach((e, i) => {
    if (i % 2 === 0) {
      for (let j = 0; j < 5; j++) {
        const s = j * 4.3;
        m.paint({ s: SURF.louver, c: 0x5a5f62 }).wall(e, s + 0.3, s + 4.0, y0 + 1.2, y0 + 3.4, 0, 0, 0.04);
        if (lod === 0) {
          m.paint(FRAME).relief(e, s, s + 0.12, y0, y1, 0.06);
          m.relief(e, s + 2.1, s + 2.2, y0 + 1.2, y0 + 3.4, 0.08, true);
        }
      }
      if (lod < 2) m.paint(FRAME).wall(e, 0, e.len, y0, y0 + 0.6, 0, 0, 0.04);
    }
    if (lod === 0) rail(m, e, y1, lod);
  });
  for (let i = 0; i < 5; i++) stack(m, 79.65 + 4.3 * i, -834.95, y1, 1.65, 1.1, lod, false);
}

function pipe(m: MeshBuf, a: P3, b: P3, r: number, lod: number) {
  if (lod > 0) { m.beam(a, b, r * 1.8); return; }
  const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, px = -dz / L, pz = dx / L, n = 8;
  const Q = (p: P3, i: number): P3 => { const t = (i / n) * TAU, c = Math.cos(t) * r; return [p[0] + px * c, p[1] + Math.sin(t) * r, p[2] + pz * c]; };
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n) * TAU;
    m.faceTo([Q(a, i), Q(b, i), Q(b, i + 1), Q(a, i + 1)], px * Math.cos(t), Math.sin(t), pz * Math.cos(t));
  }
}

function handler(m: MeshBuf, x: number, y: number, z: number, w: number, h: number, d: number, lod: number, v: number) {
  const body = v % 2 ? UNIT2 : UNIT;
  if (lod > 0) { m.paint(body).box(x, y, z, w, h, d); return; }
  m.paint(CURB).box(x, y, z, w - 0.2, 0.3, d - 0.2, 1, 0, 3);
  m.paint(body).box(x, y + 0.3, z, w, h - 0.3, d);
  const dir = v % 2 ? -1 : 1;
  for (const e of sides(x - w / 2, z - d / 2, x + w / 2, z + d / 2).filter((_, i) => i % 2 === 0)) {
    m.paint({ s: SURF.louver, c: 0x5c6164 }).wall(e, 0.25, e.len * 0.55, y + 0.55, y + h - 0.25, 0, 0, 0.02);
    m.paint(CURB);
    for (const f of [0.62, 0.8]) m.wall(e, e.len * f, e.len * f + 0.04, y + 0.4, y + h - 0.1, 0, 0, 0.02);
  }
  const hx = x - dir * w * 0.22, hr = Math.min(d, w * 0.5) * 0.36;
  m.paint(GALV).cyl(hx, y + h, z, hr, hr * 0.95, 0.35, 12, false);
  m.paint(DARK).cyl(hx, y + h, z, hr * 0.95, hr * 0.95, 0.25, 12);
  m.paint(GALV).cyl(hx, y + h + 0.25, z, hr * 0.25, hr * 0.2, 0.12, 6);
  const ex = x + dir * (w / 2 + 0.7);
  m.paint(GALV).box(ex, y + h * 0.35, z, 1.4, h * 0.45, d * 0.55, 1, 0, 0);
  m.box(ex + dir * 0.35, y, z, 0.7, h * 0.35, d * 0.55, 1, 0, 3);
  m.paint(CURB).box(ex - dir * 0.2, y + h * 0.35 - 0.03, z, 0.06, h * 0.45 + 0.06, d * 0.55 + 0.06, 1, 0, 0);
}

function exhaust(m: MeshBuf, x: number, y: number, z: number, r: number, lod: number) {
  if (lod > 0) { m.paint(GALV).cyl(x, y, z, r, r * 0.8, r * 2, 6); return; }
  m.paint(CURB).box(x, y, z, r * 1.8, 0.35, r * 1.8);
  m.paint(GALV).cyl(x, y + 0.35, z, r * 0.7, r * 0.7, r * 0.8, 10, false);
  m.cyl(x, y + 0.35 + r * 0.8, z, r, r * 0.9, r * 0.6, 10, false);
  m.cyl(x, y + 0.35 + r * 1.4, z, r * 0.9, 0.05, r * 0.35, 10, false);
}

function roofPlant(m: MeshBuf, y: number, lod: number) {
  handler(m, 71.8, y, -859.2, 3.2, 2.0, 2.0, lod, 0);
  handler(m, 81.0, y, -858.8, 2.8, 1.8, 2.2, lod, 1);
  handler(m, 90.0, y, -859.4, 3.4, 2.1, 1.9, lod, 2);
  handler(m, 98.6, y, -859.0, 2.6, 2.0, 2.3, lod, 3);
  m.paint(GALV).box(84, y + 0.35, -855.6, 24, 0.5, 0.7, 1, 0, lod ? 1 : 0);
  for (const x of [74.2, 78.8, 92.5, 96.5]) m.box(x, y + 0.35, -857.4, 0.7, 0.55, 3.0, 1, 0, lod ? 1 : 0);
  for (const x of [79, 88]) m.box(x, y + 0.35, -853.6, 0.7, 0.55, 3.4, 1, 0, lod ? 1 : 0);
  m.paint(DUCT);
  for (const z of lod ? [-852.2] : [-852.2, -851.6]) pipe(m, [70, y + 0.9, z], [99, y + 0.9, z], 0.2, lod);
  if (lod === 0) {
    m.paint(CURB);
    for (let x = 71; x < 99; x += 3.5) { m.box(x, y, -851.9, 0.12, 0.7, 1.3); m.box(x + 1.5, y, -855.6, 0.15, 0.35, 1.0); }
    m.paint(DUCT);
    for (const x of [76.3, 82.1, 87.9, 93.7]) pipe(m, [x, y + 0.9, -851.6], [x, y + 0.9, -850], 0.16, lod);
  }
  exhaust(m, 76.5, y, -861.2, 0.45, lod);
  exhaust(m, 85.6, y, -860.6, 0.55, lod);
  exhaust(m, 85.0, y, -853.8, 0.4, lod);
  exhaust(m, 94.6, y, -861.4, 0.4, lod);
  exhaust(m, 69.0, y, -854.5, 0.5, lod);
  m.paint(UNIT2).box(77.4, y, -851.2, 1.8, 2.0, 1.4);
  if (lod === 0) {
    m.paint(UNIT).box(85.5, y, -858.2, 1.6, 1.0, 1.2);
    m.box(68.4, y, -861.5, 1.2, 0.8, 1.2);
    m.paint(MOTOR).box(93.5, y, -853.8, 1.0, 1.3, 0.6);
    m.paint(GALV).box(100, y, -853.5, 1.2, 0.5, 1.6);
  }
  m.paint(UNIT).box(75, y, -835, 3.0, 3.0, 4.5);
  if (lod === 0) {
    m.paint(GALV).box(75, y + 3.0, -835, 3.2, 0.15, 4.7, 1, 0, 0);
    m.paint(MOTOR).box(75, y, -837.27, 1.0, 2.1, 0.06);
  }
  handler(m, 70.2, y, -833.4, 3.0, 1.9, 2.0, lod, 4);
  m.paint(DUCT);
  pipe(m, [69, y + 0.8, -837.5], [69, y + 0.8, -851.9], 0.22, lod);
  if (lod === 0) pipe(m, [69, y + 0.8, -837.5], [73.5, y + 0.8, -837.5], 0.22, lod);
}

function westDuct(k: MassSite, e: Edge, B: number) {
  const { m, lod } = k, s = -852 - e.a[1], [gx, gz] = pt2(e, s, 1);
  const g = Math.max(k.groundY(gx, gz), B - 2) - 0.3, o0 = 0.22, o1 = 0.62, top = B + 6.7;
  m.paint(GALV).ebox(e, s - 0.26, s + 0.26, g, top, o0, o1, 3);
  m.ebox(e, s - 0.29, s + 0.29, top, top + 0.55, 0, o1 + 0.03);
  m.paint(CURB).ebox(e, s - 0.3, s + 0.3, g, g + 0.8, o0 - 0.04, o1 + 0.04, 1);
  if (lod > 0) return;
  for (let h = B + 0.8; h < top - 0.3; h += 1.2) {
    m.paint(DUCT).ebox(e, s - 0.29, s + 0.29, h, h + 0.06, o0 - 0.03, o1 + 0.03);
    m.paint(CURB).ebox(e, s - 0.42, s + 0.42, h - 0.08, h, 0, o0, 0);
  }
  m.paint(DUCT).ebox(e, s - 0.32, s + 0.32, top + 0.55, top + 0.61, 0, o1 + 0.06);
  m.paint(MOTOR).ebox(e, s + 0.58, s + 0.66, g, top - 0.5, 0.05, 0.13, 3);
  m.ebox(e, s + 0.45, s + 0.8, B + 1.2, B + 1.8, 0, 0.25);
}

function hall(k: MassSite, B: number) {
  const { m, lod } = k;
  if (lod === 2) return;
  roofPlant(m, B + 7.9, lod);
  const west = k.detail.walls.find((w) => w.e.nx < -0.9);
  if (west) westDuct(k, west.e, B);
}

const LIFT = 0.05, BEV = 0.14;

function paver(k: MassSite, e: Edge, sink: (s: number, d: number) => number, ground = (x: number, z: number) => k.groundY(x, z)) {
  const { m, lod } = k;
  const G = (s: number, d: number, h = LIFT - 0.07 * Math.min(1, Math.max(0, sink(s, d)))): P3 => { const [x, z] = pt2(e, s, d); return [x, ground(x, z) + h, z]; };
  const quad = (a: P3, b: P3, c: P3, d: P3) => m.faceTo([a, b, c, d], 0, 1, 0);
  const cuts = (u: number, v: number, step: number) => { const n = Math.max(1, Math.ceil((v - u) / (lod ? step * 4 : step))); return Array.from({ length: n + 1 }, (_, i) => u + ((v - u) * i) / n); };
  const slab = (s0: number, s1: number, d0: number, d1: number) => {
    const S = cuts(s0, s1, 1.6), T = cuts(d0, d1, 1.2);
    for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < T.length - 1; j++) quad(G(S[i], T[j]), G(S[i + 1], T[j]), G(S[i + 1], T[j + 1]), G(S[i], T[j + 1]));
  };
  const rim = (s0: number, d0: number, s1: number, d1: number, ds: number, dd: number) => {
    if (lod) return;
    const T = cuts(0, 1, 1.6 / Math.hypot(s1 - s0, d1 - d0));
    for (let i = 0; i < T.length - 1; i++) {
      const a = s0 + (s1 - s0) * T[i], b = d0 + (d1 - d0) * T[i], c = s0 + (s1 - s0) * T[i + 1], d = d0 + (d1 - d0) * T[i + 1];
      quad(G(a, b), G(c, d), G(c + ds * BEV, d + dd * BEV, -0.04), G(a + ds * BEV, b + dd * BEV, -0.04));
    }
  };
  m.paint(PAVE);
  return { slab, rim, G, quad };
}

function eastApron(k: MassSite, doors: Door[]) {
  const e = doors[0].wall.e, S = (z: number) => (z - e.a[1]) / e.tz, x0 = pt2(e, S(-846.1))[0];
  const span = (za: number, zb: number): [number, number] => [Math.min(S(za), S(zb)), Math.max(S(za), S(zb))];
  const CZ = -846.1, R = 1.8, wide = 104.8 - x0, slim = 1.3, N = CZ - R, M = CZ + R, F = -840.6, END = -854.0;
  const lawn = (x: number, z: number) => (z > N - 0.2 && z < M + 0.2 ? k.groundY(x, N - 0.2) + ((k.groundY(x, M + 0.2) - k.groundY(x, N - 0.2)) * (z - N + 0.2)) / (2 * R + 0.4) : k.groundY(x, z));
  const { slab, rim, G, quad } = paver(k, e, () => 0, lawn);
  const side = (z: number, d0: number, d1: number, dir: number) => rim(S(z), d0, S(z), d1, dir * Math.sign(e.tz), 0);
  const n = k.lod ? 6 : 12, cols = k.lod ? 1 : 2;
  const row = (i: number): P3[] => {
    const t = (Math.PI * i) / n, z = CZ - R * Math.cos(t), edge = wide - (R - 0.12) * Math.sin(t), s = S(z);
    const flat = Math.max(0.3, edge - 0.6);
    return [...Array.from({ length: cols + 1 }, (_, j) => G(s, (flat * j) / cols)), G(s, edge, LIFT - 0.03 * Math.min(1, 3 * Math.sin(t)))];
  };
  for (let i = 0; i < n; i++) {
    const p = row(i), q = row(i + 1);
    for (let j = 0; j < p.length - 1; j++) quad(p[j], q[j], q[j + 1], p[j + 1]);
  }
  const [a, b] = span(M, F), [c, d] = span(END, N);
  slab(a, b, 0, wide); rim(a, wide, b, wide, 0, 1);
  side(F, 0, wide, 1); side(N, slim, wide, -1);
  slab(c, d, 0, slim); rim(c, slim, d, slim, 0, 1);
  side(END, 0, slim, -1);
}

function southPad(k: MassSite, o: Door) {
  const e = o.wall.e, [x, z] = pt2(e, o.s), a = Math.max(0, o.s - o.w / 2 - 0.5), b = Math.min(e.len, o.s + o.w / 2 + 0.5);
  const end = -826.3 - (0.7 * (x - 59.8)) / 62.1 - 1.1 - z + 0.5;
  const { slab, rim } = paver(k, e, (_, d) => (d - (end - 0.9)) / 0.9);
  slab(a, b, 0, end);
  rim(a, 0, a, end, -1, 0); rim(b, 0, b, end, 1, 0);
}

function serviceDoor(k: MassSite, o: Door) {
  const { m } = k, e = o.wall.e, y = o.ground + o.rise, a = o.s - o.w / 2, b = o.s + o.w / 2, t = y + o.h;
  m.paint(JAMB);
  m.relief(e, a - 0.14, a + 0.03, y - 0.05, t, 0.2); m.relief(e, b - 0.03, b + 0.14, y - 0.05, t, 0.2); m.relief(e, a - 0.14, b + 0.14, t - 0.03, t + 0.14, 0.2);
  m.ebox(e, o.s - 0.025, o.s + 0.025, y, t, 0.1, 0.13, 3);
  m.paint(STEEL);
  for (const [p, q, d] of [[a + 0.06, o.s - 0.05, -1], [o.s + 0.05, b - 0.06, 1]]) {
    m.wall(e, p, q, y + 0.04, y + 0.26, 0, 0, 0.11);
    const h = o.s + d * 0.13;
    m.ebox(e, h - 0.015, h + 0.015, y + 0.9, y + 1.2, 0.15, 0.18);
    for (const v of [0.93, 1.15]) m.ebox(e, h - 0.012, h + 0.012, y + v, y + v + 0.025, 0.1, 0.15, 3);
  }
}

export default {
  id: 'osm:way/138520022',
  draw(k) {
    if (k.index !== 0) return;
    const B = k.model.base;
    hall(k, B);
    mainBank(k.m, B, k.lod);
    southBank(k.m, B, k.lod);
    if (k.lod === 2) return;
    const east = k.doors.filter((o) => o.wall.e.nx > 0.9);
    if (east.length) eastApron(k, east);
    for (const o of k.doors) {
      if (o.wall.e.nz > 0.9) southPad(k, o);
      if (k.lod === 0) serviceDoor(k, o);
    }
  },
  collide(k) {
    if (k.index !== 0) return;
    const west = k.detail.walls.find((w) => w.e.nx < -0.9);
    if (!west) return;
    const s = -852 - west.e.a[1];
    k.m.ebox(west.e, s - 0.26, s + 0.26, k.model.base - 1, k.model.base + 6.7, 0, 0.62);
  },
} satisfies Site;
