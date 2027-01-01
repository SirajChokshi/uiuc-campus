import type { XZ } from '../../../core/data.ts';
import { circle, clean, cross, Edge, edgesOf, inside, M, mat, norm, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';

const siding = mat('plain', 0xdcdcd6, { r: 0.85 });
const shake = mat('plain', 0xc6c3bb, { r: 0.9 });
const joint = tint(shake, 0.86), butt = tint(shake, 0.81);
const taupe = mat('plain', 0x7b7776, { r: 0.85 });
const brick = mat('brick', 0x8f4a38);
const roof = mat('slate', 0x6f655c, { r: 0.85 });
const seam = tint(roof, 1.06);
const deck = mat('concrete', 0x3f4043, { r: 0.95 });
const frame = mat('plain', 0xf0eee8, { r: 0.5 });
const coping = mat('concrete', 0xcfc8ba);
const paving = mat('concrete', 0xb9b0a2);
const glass = mat('glass', 0x4a5862);
const turf = mat('grass', 0x557f3c, { glow: 0.15 });
const block = mat('concrete', 0x9d988f, { glow: 0.5 });
const lap = tint(siding, 0.93), lapT = tint(taupe, 0.8);
const steel = mat('plain', 0xb4b7b8, { r: 0.35, m: 0.6 });
const orange = mat('plain', 0xf05a10, { r: 0.7 });
const dark = mat('plain', 0x2e3236, { glow: 0.3 });
const tee = mat('grass', 0x46702f, { glow: 0.15 });
const gravel = mat('concrete', 0xd8d6d0);
const hedge = mat('foliage', 0x3d5a2a);
const cover = mat('foliage', 0x4a6428);
const blade = mat('plain', 0x66763e, { r: 0.9 });
const cone = mat('slate', 0x4a4541, { r: 0.9 });
const mulch = mat('soil', 0x4e3a2c);
const shutter = mat('plain', 0xc2c3bf, { r: 0.6 });
const lampBar = mat('plain', 0xfff2dc, { glow: 2.6 });

const v3 = (p: XZ, y: number): V3 => [p[0], y, p[1]];
const hash = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };

const HW = -95.8, HR = -87.9, HE = -80, HN = 1489.7, HS = 1527, EAVE = 7.9, RIDGE = 12.8;
const PITCH = (RIDGE - EAVE) / (HR - HW);
const roofY = (x: number) => RIDGE - Math.abs(x - HR) * PITCH;
const bow = (z: number) => HE + 3.2 * Math.sin((Math.PI * (z - HN)) / (HS - HN));

const R1: XZ = [-69.8, 1496.5], R1R = 6.4, R1H = 6.3;
const R2: XZ = [-101.2, 1559.1], R2R = 5.8;

const ENTRY: XZ[] = [[-82.2, 1486.1], [-77.7, 1483.9], [-75.1, 1480.8], [-71.1, 1490.7], [-73, 1493], [-74, 1499], [-77, 1502], [-79, 1496], [-80.1, 1489.5]];
const WEST: XZ[] = [[-95.5, 1498.8], [-99.7, 1495.8], [-100.7, 1501.3], [-101.1, 1509.2], [-100, 1519.4], [-95.5, 1518.8]];

function arcAt([cx, cz]: XZ, r: (t: number) => number) {
  const at = (t: number, o = 0): XZ => [cx + Math.cos(t) * (r(t) + o), cz + Math.sin(t) * (r(t) + o)];
  const ts = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  const run = (a: number, b: number, o: number, n: number) => ts(a, b, n).map((t) => at(t, o));
  const strip = (a: number, b: number, o0: number, o1: number, n: number): XZ[] => [...run(a, b, o1, n), ...run(b, a, o0, n)];
  const wall = (a: number, b: number, o = 0) => new Edge(at(b, o), at(a, o));
  return { at, ts, run, strip, wall };
}
const A = arcAt([-125.6, 1510.4], (t) => 54.15 + t);
const T1 = 0.412, T2 = 0.996, DEPTH = 6.4;
const B = arcAt([-166, 1557.5], () => 69.5);
const U1 = 0.123, U2 = 0.381, DEEP2 = 7.2;

const GLAZED: XZ[] = [[-68.3, 1501], [-68.2, 1507.8], [-68.5, 1514.5], [-69.5, 1520.8], [-71.3, 1527.2], [-73.3, 1533.1]];

function shift(line: XZ[], d: number): XZ[] {
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [p[0] - ((b[1] - a[1]) / l) * d, p[1] + ((b[0] - a[0]) / l) * d];
  });
}

const HALL: XZ[] = [[HW, HN], ...Array.from({ length: 11 }, (_, i): XZ => { const z = HN + ((HS - HN) * i) / 10; return [bow(z), z]; }), [HW, HS]];
const FRONT: XZ[] = [...shift(GLAZED, 1.6).slice(0, -2), shift(GLAZED, 1.35)[4], A.at(T1, 1.4)];
const BACK: XZ[] = [A.at(T1, -DEPTH), [-80.2, 1527], [-80, 1521], [-77.6, 1510], [-78.5, 1496], [-71, 1498]];
const WING: XZ[] = [...FRONT, ...BACK];
const START = T1 + 0.065;
const GAP = A.strip(T1, START, -DEPTH, 0, 1);
const LINK: XZ[] = [...A.run(0.7, T2, -DEPTH + 0.1, 3), A.at(T2, 0), rim(R2, 4.5, -0.75), rim(R2, 4.5, -2.2), ...A.run(1.04, 0.74, -7.8, 3)];
const JOIN = 2 - DEEP2 - 0.05;
const ELBOW: XZ[] = [[-106.7, 1561.5], rim(R2, 4, 1.6), rim(R2, 5.5, 1.18), [-98.9, 1565.8], B.at(U1 + 0.005, JOIN), B.at(0.215, JOIN), B.at(0.215, -DEEP2 + 0.1), [-107.8, 1570.4], [-107.1, 1567.1], [-106.7, 1564.1]];

function covered(p: XZ, h: number, own?: XZ[]) {
  const near = (c: XZ, r: number) => Math.hypot(p[0] - c[0], p[1] - c[1]) < r - 0.3;
  if (h <= R1H && near(R1, R1R)) return true;
  if (h <= 5.9 && near(R2, R2R)) return true;
  const masses: [XZ[], number][] = [[HALL, 7.5], [WING, 5.4], [GAP, 5.17], [WEST, 5.2], [ENTRY, 4.9]];
  return masses.some(([r, top]) => r !== own && h <= top && inside(r, p[0], p[1]));
}
const buried = (e: Edge, h: number, own?: XZ[]) => [0.02, 0.25, 0.5, 0.75, 0.98].every((f) => covered(e.at(e.len * f, 0.15), h, own));

function laps(k: Kit, m: Mat, e: Edge, y0: number, y1: number, d = 0.015) {
  if (!k.hi) return;
  for (let y = y0 + 0.28; y < y1 - 0.1; y += 0.28) k.wall(m, e, y, y + (m === lapT ? 0.06 : 0.04), d);
}

function trimBand(k: Kit, m: Mat, r: XZ[], y0: number, y1: number, d: number) {
  if (k.hi) return k.band(m, r, y0, y1, d);
  if (k.lo) return;
  for (const e of edgesOf(r)) if (!buried(e, y1, r)) k.wall(m, e, y0, y1, d);
}

function solid(k: Kit, own: XZ[], h: number, base = 1.3, m: Mat = taupe) {
  const r = k.lo ? clean(own, 0.6) : own;
  const edges = edgesOf(r).filter((e) => !buried(e, h, own));
  for (const e of edges) k.wall(m, e, base > -3 ? base : -3, h);
  k.cap(deck, r, h);
  k.solidPrism(own, -3, h);
  trimBand(k, tint(m, 0.8), r, h - 0.5, h + 0.05, 0.1);
  for (const e of edges) {
    if (base > -3) k.wall(brick, e, -3, base, 0.05);
    if (m === taupe) laps(k, lapT, e, Math.max(base, 0), h - 0.5);
  }
}

function square(k: Kit, u: number, y: number, w = 1.1, h = w * 1.3) {
  if (k.mid) k.panel(frame, u - w / 2 - 0.16, y - 0.16, u + w / 2 + 0.16, y + h + 0.16, 0.03);
  k.win(u, y, { w, h, frame, glass, trim: null, cols: 1, rows: 2, lit: 0.5 });
}

function handrail(k: Kit, u: number, y: number, end: number) {
  if (!k.hi || end < 0.5) return;
  const g = Math.max(-3, k.terrain(u, end)), a = y + 0.92, b = g + 0.92, e = end + 0.1;
  k.tube(steel, [[u, y, 0.1], [u, a - 0.1, 0.1], [u, a, 0.2], [u, a, 0.4], [u, b, e - 0.1], [u, b - 0.1, e], [u, g - 0.1, e]], 0.025, 4, false);
}

function post(k: Kit, u: number, foot: number, reach: number, y0: number, y1: number, tie?: number) {
  k.tube(frame, [[u, y0 - 0.3, foot], [u, y1, reach]], 0.13, k.hi ? 10 : 5, k.hi);
  if (tie !== undefined && k.hi) {
    const d = foot + ((reach - foot) * (tie - y0 + 0.3)) / (y1 - y0 + 0.3);
    k.box(frame, u - 0.08, tie - 0.1, d - 0.7, u + 0.08, tie + 0.1, d, 's');
  }
}

function door(k: Kit, u: number, y: number, w = 1, h = 2.2, glazed = false) {
  if (k.lo) return;
  k.box(frame, u - w / 2 - 0.1, y - 0.5, 0, u + w / 2 + 0.1, y + h + 0.1, 0.1, k.hi ? 'nb' : 'nbt');
  if (!glazed) return k.panel(tint(taupe, 1.5), u - w / 2, y, u + w / 2, y + h, 0.12);
  const g: Mat = { ...glass, glow: 1.1 };
  for (const s of [-1, 1]) {
    const a = u + (s < 0 ? -w / 2 + 0.1 : 0.1), b = u + (s < 0 ? -0.1 : w / 2 - 0.1);
    k.panel(g, a, y + 0.25, b, y + 2.1, 0.12);
    k.panel(g, a, y + 2.4, b, y + h - 0.08, 0.12);
  }
}

const ground = (s: Site, p: XZ) => Math.min(1, Math.max(-2, s.ground(...p)));

function hall(k: Kit, s: Site) {
  const n = k.pick(10, 6, 3), zs = Array.from({ length: n + 1 }, (_, i) => HN + ((HS - HN) * i) / n);
  const ring: XZ[] = [[HW, HN], ...zs.map((z): XZ => [bow(z), z]), [HW, HS]];
  for (const e of edgesOf(ring)) {
    const [a, b] = [e.a, e.b];
    const hid = buried(e, 5.4, HALL);
    if (!hid) k.wall(brick, e, -3, 1.3);
    k.poly(siding, [v3(a, 1.3), v3(b, 1.3), v3(b, roofY(b[0])), v3(a, roofY(a[0]))]);
    if (k.mid && !hid) k.wall(frame, e, 1.3, 1.5, 0.03);
    laps(k, lap, e, hid ? 5.2 : 1.5, Math.min(roofY(a[0]), roofY(b[0])));
  }
  if (k.hi) {
    for (const [x, z] of [[HW, HN], [HW, HS]]) {
      k.cbox(frame, x, 1.3, z, 0.24, EAVE - 1.3, 0.24);
      k.box(frame, x - 0.04, 5.95, z < 1500 ? z : z - 4, x, 6.15, z < 1500 ? z + 4 : z, 'e');
    }
    for (const z of [1496, 1508, 1520]) { const x = bow(z); k.cbox(frame, x + 0.08, 5.2, z, 0.12, roofY(x) - 5.3, 0.12); }
  }
  k.solidPrism(ring, -3, 9);
  const o = 0.6, z0 = HN - o, z1 = HS + o, xw = HW - o;
  const lo = (p: V3): V3 => [p[0], p[1] - 0.42, p[2]];
  const slope = (a: V3, b: V3, c: V3, d: V3) => {
    k.polyTo(roof, [a, b, c, d], [0, 1, 0]);
    if (k.mid) k.polyTo(frame, [a, b, c, d].map(lo), [0, -1, 0]);
  };
  const top = (x: number, z: number): V3 => [x, roofY(x), z];
  const fascia = (a: V3, b: V3, out: V3) => k.polyTo(frame, [lo(a), lo(b), b, a], out);
  slope(top(xw, z0), top(xw, z1), top(HR, z1), top(HR, z0));
  fascia(top(xw, z0), top(xw, z1), [-1, 0, 0]);
  const rz = zs.map((z, i) => (i === 0 ? z0 : i === n ? z1 : z));
  for (let i = 0; i < n; i++) {
    const p = top(bow(zs[i]) + o, rz[i]), q = top(bow(zs[i + 1]) + o, rz[i + 1]);
    slope(top(HR, rz[i]), top(HR, rz[i + 1]), q, p);
    fascia(p, q, [1, 0, 0]);
  }
  if (k.mid) for (let i = 1; i < 4; i++) {
    const z = HN + ((HS - HN) * i) / 4, up = (x: number, d: number): V3 => [x, roofY(x) + 0.03, z + d];
    for (const x of [xw, bow(z) + o]) k.polyTo(seam, [up(HR, -0.08), up(x, -0.08), up(x, 0.08), up(HR, 0.08)], [0, 1, 0]);
  }
  for (const [z, zr, dir] of [[HN, z0, -1], [HS, z1, 1]]) {
    k.polyTo(siding, [top(HW, z), top(HE, z), top(HR, z)], [0, 0, dir]);
    fascia(top(xw, zr), top(HR, zr), [0, 0, dir]);
    fascia(top(HR, zr), top(HE + o, zr), [0, 0, dir]);
    k.face(HR, z, 0, dir, () => {
      if (k.hi) for (let y = EAVE + 0.1; y < RIDGE - 0.4; y += 0.28) { const w = (RIDGE - y) / PITCH; k.panel(lap, -w, y, w, y + 0.04, 0.015); }
      const disc = (r: number, d: number) => circle(0, 9.6, r, k.pick(20, 10, 6)).map(([x, y]): V3 => [x, y, d]);
      if (k.mid) k.poly(frame, disc(1.25, 0.04));
      k.poly(glass, disc(1, 0.08));
      const u = -dir * 5.9, edge = -dir * 7.9;
      if (k.mid) {
        k.panel(frame, Math.min(u + dir * 1.9, edge), 6.25, Math.max(u + dir * 1.9, edge), 7.55, 0.025);
        k.panel(frame, Math.min(u + dir * 1.9, edge), 5.95, Math.max(u + dir * 1.9, edge), 6.15, 0.025);
      }
      k.win(u + dir * 0.2, 6.45, { w: 2.9, h: 0.9, frame, glass, trim: null, cols: 2, rows: 2, lit: 0.5 });
    });
  }
  k.face(-90.1, HS, 0, 1, () => door(k, 0, ground(s, [-90.1, HS + 1])));
}

function rim([x, z]: XZ, r: number, t: number): XZ { return [x + Math.cos(t) * r, z + Math.sin(t) * r]; }

const SIXTH = Math.PI / 6;

function curve(k: Kit, m: Mat, c: XZ, r: number, a: number, b: number, lo: number, hi: number, n: number) {
  for (let i = 0; i < n; i++) k.wall(m, new Edge(rim(c, r, b + ((a - b) * i) / n), rim(c, r, b + ((a - b) * (i + 1)) / n)), lo, hi);
}

function hoop(k: Kit, m: Mat, c: XZ, r: number, a: number, b: number, lo: number, hi: number, n: number) {
  const row = (y: number) => Array.from({ length: n + 1 }, (_, i) => v3(rim(c, r, b + ((a - b) * i) / n), y));
  k.grid(m, [row(lo), row(hi)]);
}

function casing(k: Kit, c: XZ, r: number, a: number, b: number, y0: number, y1: number, n: number) {
  const cas = 0.15 / r;
  curve(k, frame, c, r + 0.04, a - cas, b + cas, y0 - 0.12, y1 + 0.14, n);
  if (!k.hi) return;
  hoop(k, frame, c, r + 0.13, a - cas, b + cas, y1, y1 + 0.14, n);
  hoop(k, frame, c, r + 0.13, a - cas, b + cas, y0 - 0.12, y0, n);
  for (const [p, q] of [[a - cas, a], [b, b + cas]]) hoop(k, frame, c, r + 0.12, p, q, y0, y1, 1);
  for (let i = 0; i < n; i++) {
    const p = a - cas + ((b - a + 2 * cas) * i) / n, q = a - cas + ((b - a + 2 * cas) * (i + 1)) / n;
    k.polyTo(frame, [v3(rim(c, r, p), y1 + 0.14), v3(rim(c, r, q), y1 + 0.14), v3(rim(c, r + 0.13, q), y1 + 0.14), v3(rim(c, r + 0.13, p), y1 + 0.14)], [0, 1, 0]);
    k.polyTo(frame, [v3(rim(c, r, p), y0 - 0.12), v3(rim(c, r, q), y0 - 0.12), v3(rim(c, r + 0.13, q), y0 - 0.12), v3(rim(c, r + 0.13, p), y0 - 0.12)], [0, -1, 0]);
  }
  const reveal = tint(frame, 0.82);
  for (let i = 0; i < n; i++) {
    const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 1)) / n;
    for (const [y, d] of [[y1, -1], [y0, 1]]) k.polyTo(reveal, [v3(rim(c, r + 0.04, p), y), v3(rim(c, r + 0.04, q), y), v3(rim(c, r + 0.13, q), y), v3(rim(c, r + 0.13, p), y)], [0, d, 0]);
  }
  for (const [t, d] of [[a, 1], [b, -1], [a - cas, -1], [b + cas, 1]]) k.polyTo(reveal, [v3(rim(c, r, t), y0), v3(rim(c, r + 0.12, t), y0), v3(rim(c, r + 0.12, t), y1), v3(rim(c, r, t), y1)], [-Math.sin(t) * d, 0, Math.cos(t) * d]);
}

function bowed(k: Kit, c: XZ, r: number, t: number, w: number, y0: number, y1: number, rows: number, lit: number, cased = true) {
  const half = w / 2 / r, n = k.pick(4, 2, 1), g: Mat = { ...glass, glow: lit };
  if (k.mid && cased) casing(k, c, r, t - half, t + half, y0, y1, n);
  curve(k, g, c, r + (k.lo ? 0.12 : 0.07), t - half, t + half, y0, y1, n);
  if (!k.mid) return;
  const bar = 0.06 / r;
  curve(k, frame, c, r + 0.1, t - bar, t + bar, y0, y1, 1);
  if (k.hi) for (let i = 1; i < rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; hoop(k, frame, c, r + 0.1, t - half, t + half, y - 0.03, y + 0.03, n); }
}

function bowedDoor(k: Kit, c: XZ, r: number, t: number, y: number, h: number) {
  const n = k.pick(4, 2, 1), g: Mat = { ...glass, glow: 1.1 }, A = (m: number) => t + m / r;
  const seg = (m: Mat, a: number, b: number, lo: number, hi: number, d: number, N = 2) => curve(k, m, c, r + d, A(a), A(b), y + lo, y + hi, N);
  if (k.lo) return seg(g, -1.1, 1.1, 0, h, 0.12, 1);
  casing(k, c, r, A(-1.08), A(1.08), y + 0.1, y + h, n);
  for (const [a, b] of [[-0.94, -0.16], [0.16, 0.94]]) {
    seg(g, a, b, 0.24, 1.98, 0.08);
    seg(g, a - 0.08, b + 0.08, 2.22, h - 0.06, 0.08);
    if (k.hi) {
      seg(frame, a - 0.08, b + 0.08, h - 0.28, h - 0.23, 0.1);
      seg(steel, a, b, 1.0, 1.05, 0.11);
      const hx = a < 0 ? b + 0.08 : a - 0.08;
      seg(steel, hx - 0.02, hx + 0.02, 0.85, 1.3, 0.12, 1);
    }
  }
}

function shingles(k: Kit, c: XZ, r: number, a: number, b: number, lo: number, hi: number, joints: boolean, gaps: [number, number, number][] = []) {
  if (!k.hi) return;
  const facet = (Math.PI * 2) / 40, A0 = Math.floor(a / facet) * facet, n = Math.ceil((b - A0) / facet), B0 = A0 + n * facet;
  const rows = Math.round((hi - lo) / 0.2), H = (hi - lo) / rows, rr = r + 0.012, apothem = rr * Math.cos(facet / 2), hw = 0.007 / r;
  const on = (t: number): XZ => rim(c, apothem / Math.cos((((t - A0) % facet) + facet) % facet - facet / 2), t);
  for (let i = 0; i < rows; i++) {
    const y = lo + i * H;
    if (i) hoop(k, butt, c, rr, A0, B0, y - 0.012, y + 0.012, n);
    if (!joints) continue;
    for (let t = A0 + (0.1 + 0.2 * hash(i, 99)) / r, j = 0; t < B0; t += (0.2 + 0.16 * hash(i, j)) / r, j++) {
      if (gaps.some(([p, q, top]) => t > p && t < q && y + H < top)) continue;
      k.poly(joint, [v3(on(t + hw), y), v3(on(t - hw), y), v3(on(t - hw), y + H), v3(on(t + hw), y + H)]);
    }
  }
}

function drum(k: Kit, c: XZ, r: number, base: number, eave: number, front: [number, number], tall: number[], doorAt?: number) {
  const ring = circle(c[0], c[1], r, 12, r, SIXTH / 2), fy = eave - 1.15, [x, z] = c, R = r - 0.08;
  k.solidPrism(ring, -3, eave);
  const sill = base + 1.3, head = Math.min(base + 2.95, fy - 1.45), ww = c === R1 ? 2.2 : 2.1;
  const seg = k.pick(40, 30, 32);
  k.lathe(brick, x, 0, z, [[R, -3], [R, sill]], seg);
  k.lathe(k.lod === 1 ? tint(shake, 0.98) : shake, x, 0, z, [[R, k.lod === 1 ? sill + 0.16 : sill], [R, k.lod === 1 ? fy - 0.12 : fy]], seg);
  const gaps = [...tall, ...(doorAt === undefined ? [] : [doorAt])].map((i): [number, number, number] => [i * SIXTH - (ww / 2 + 0.1) / R, i * SIXTH + (ww / 2 + 0.1) / R, head + 0.14]);
  shingles(k, c, R, (c === R1 ? -2.3 : front[0] - 0.7) * SIXTH, (front[1] + 0.7) * SIXTH, sill + 0.16, fy - 0.12, c === R1, gaps);
  k.lathe(frame, x, 0, z, [[R, k.lod === 1 ? fy - 0.12 : fy], [R, eave]], seg);
  if (k.hi) {
    k.lathe(frame, x, sill, z, [[R + 0.04, 0], [R + 0.04, 0.16]], 40);
    k.lathe(frame, x, fy - 0.1, z, [[R, -0.05], [R + 0.1, 0], [R + 0.1, 0.14], [R, 0.16]], 40);
  } else if (k.mid) k.lathe(frame, x, sill, z, [[R, 0], [R, 0.16]], seg);
  for (let i = front[0]; i <= front[1]; i++) {
    const t = i * SIXTH;
    const cw = (R * SIXTH) * 0.62;
    bowed(k, c, R, t, cw, fy + 0.2, eave - 0.38, 2, 0.6, false);
    if (k.hi) {
      const p = t + (cw / 2 + 0.14) / R, q = t + SIXTH - (cw / 2 + 0.14) / R, inset = tint(frame, 0.86);
      hoop(k, inset, c, R + 0.05, p, q, fy + 0.24, eave - 0.42, 2);
      hoop(k, tint(frame, 0.96), c, R + 0.07, p + 0.06 / R, q - 0.06 / R, fy + 0.3, eave - 0.48, 2);
    }
    if (i === doorAt) bowedDoor(k, c, R, t, base, head - base);
    else if (tall.includes(i)) bowed(k, c, R, t, ww, base + 0.4, head, 5, 0.7);
    if (k.hi && i < front[1]) {
      const [sx, sz] = rim(c, R + 0.1, t + SIXTH / 2);
      k.cyl(steel, sx, head - 0.75, sz, 0.1, 0.34, 6);
    }
  }
  if (k.mid) k.lathe(frame, x, eave - 0.25, z, k.hi ? [[R - 0.1, 0], [r + 0.2, 0.06], [r + 0.62, 0.16], [r + 0.68, 0.22], [r + 0.68, 0.4]] : [[R - 0.1, 0], [r + 0.65, 0.18], [r + 0.65, 0.4]], seg);
  if (k.hi) {
    k.lathe(cone, x, eave + 0.15, z, [[r + 0.72, -0.06], [r - 0.6, 0.45], [0.7, 3.0]], 40);
    k.cyl(cone, x, eave + 3.05, z, 0.85, 0.4, 12, 0.1);
  } else k.lathe(cone, x, eave + 0.15, z, [[r + 0.72, -0.06], [0, 3.3]], seg);
  if (k.hi) k.cyl(steel, x, eave + 3.35, z, 0.05, 0.5, 6, 0.02);
}

const TERRACE = 0.7;
const riser = mat('concrete', 0xa59d90);

function soften(k: Kit, v0: number, o: V3, y0: number, h: number) {
  const { pos, nor, col } = k.buf, C = k.world(o), base = k.world([o[0], y0, o[2]])[1];
  for (let i = v0 * 3; i < k.buf.count * 3; i += 3) {
    const n = norm([pos[i] - C[0], pos[i + 1] - C[1] + 0.3, pos[i + 2] - C[2]]);
    nor[i] = n[0]; nor[i + 1] = n[1]; nor[i + 2] = n[2];
    const f = 0.7 + 0.4 * Math.max(0, Math.min(1, (pos[i + 1] - base) / h));
    col[i] *= f; col[i + 1] *= f; col[i + 2] *= f;
  }
}
function leaf(k: Kit, m: Mat, p: V3, o: V3, size: number, seed: number) {
  const d = norm([p[0] - o[0], p[1] - o[1] + 0.3, p[2] - o[2]]);
  const a = hash(seed, 5) * 6.283, t = norm(cross(d, [Math.cos(a), 0.4, Math.sin(a)])), u = cross(d, t);
  const P = (x: number, y: number, z: number): V3 => [0, 1, 2].map((i) => p[i] + (t[i] * x + u[i] * y + d[i] * z) * size) as V3;
  k.polyTo(m, [P(-1, 0, -0.3), P(0, -0.6, 0), P(1, 0, 0.35), P(0, 0.6, 0)], d);
}

function shrub(k: Kit, m: Mat, x: number, y: number, z: number, w: number, h: number, seed: number, count = 70) {
  const n = k.pick(10, 6, 4), rows = k.pick(5, 2, 2), o: V3 = [x, y + h * 0.35, z], v0 = k.buf.count;
  const lump = (a: number, v: number) => 0.86 + 0.1 * Math.sin(a * 3 + seed + v * 4) + 0.07 * Math.sin(a * 5 - seed * 2 + v * 7);
  const P = (a: number, v: number, f = 1): V3 => { const q = Math.sqrt(Math.max(0, 1 - v * v)) * lump(a, v) * f; return [x + Math.cos(a) * w * q, y + h * (0.42 + 0.56 * v * (v > 0 ? lump(a, v) * f : 1)), z - Math.sin(a) * w * q]; };
  k.grid(m, Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: n + 1 }, (_, i) => P((i / n) * 2 * Math.PI, -0.75 + (1.75 * j) / rows))), { wrap: true });
  if (!k.hi) return;
  const tones = [0.92, 1, 1.08].map((f) => tint(m, f));
  for (let i = 0; i < count; i++) leaf(k, tones[i % 3], P(i * 2.39996 + seed, 0.98 - (1.4 * (i + 0.5)) / count, 1.02 + 0.1 * hash(seed, i)), o, 0.09 + 0.05 * hash(seed + 7, i), seed * 100 + i);
  soften(k, v0, o, y, h);
}

function tuft(k: Kit, x: number, y: number, z: number, h: number, seed: number) {
  const n = 34, v0 = k.buf.count;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + seed, f = 0.65 + 0.4 * hash(seed, i), ca = Math.cos(a), sa = Math.sin(a), lean = 0.15 + 0.5 * hash(i, seed);
    const P = (o: number, v: number, w = 0): V3 => [x + ca * o - sa * w, y + v * h * f, z + sa * o + ca * w];
    const m = tint(blade, 0.8 + (i % 4) * 0.1), q: V3[] = [P(0.08, -0.05, -0.03), P(0.08, -0.05, 0.03), P(lean * 0.45, 0.72, 0.022), P(lean * 0.45, 0.72, -0.022)];
    k.quad2(m, q[0], q[1], q[2], q[3]);
    const tip: V3[] = [q[3], q[2], P(lean, 0.95)];
    k.poly(m, tip); k.poly(m, [...tip].reverse());
  }
  soften(k, v0, [x, y - 0.3, z], y, h);
}

function lounge(k: Kit, s: Site) {
  const y = TERRACE;
  drum(k, R1, R1R, y, R1H, [-3, 2], [-1, 0, 1], 2);

  const C: XZ = [-67.2, 1498.2], T = arcAt(C, () => 8.7), t0 = -1.2, t1 = 0.62, t2 = 1.72, n = k.pick(10, 6, 3);
  const slab: XZ[] = [R1, [-66.5, 1491.5], ...T.run(t0, t1, 0, n), ...T.run(t1, t2, 0, k.pick(8, 5, 3)).slice(1), [-70.2, 1506.6]];
  k.cap(paving, slab, y);
  for (const e of edgesOf(slab)) {
    const [mx, mz] = e.mid, t = Math.atan2(mz - C[1], mx - C[0]);
    if (t > t0 && t < t1 - 0.05 && Math.hypot(mx - C[0], mz - C[1]) > 7) continue;
    k.wall(riser, e, -3, y);
  }
  if (k.hi) for (const t of T.ts(t0 + 0.2, t2 - 0.1, 9)) {
    const a = T.at(t, -5), b = T.at(t, 0), d = 0.004;
    k.polyTo(tint(paving, 0.75), [v3(a, y + 0.01), v3(T.at(t + d, -5), y + 0.01), v3(T.at(t + d, 0), y + 0.01), v3(b, y + 0.01)], [0, 1, 0]);
  }
  const solidSlab: XZ[] = [R1, [-66.5, 1491.5], ...T.run(t0, t2, 0, 14), [-70.2, 1506.6]];
  k.solidPrism(solidSlab, -3, y);
  const tw = T.ts(t0, t1, n);
  for (let i = 0; i < n; i++) {
    k.wall(brick, T.wall(tw[i], tw[i + 1]), -3, y + 0.6);
    k.wall(brick, new Edge(T.at(tw[i], -0.45), T.at(tw[i + 1], -0.45)), y, y + 0.6);
  }
  k.wall(brick, new Edge(T.at(t0), T.at(t0, -0.45)), y, y + 0.6);
  k.solidPrism(T.strip(t0, t1, -0.45, 0, 10), y, y + 0.8);
  k.prism(coping, T.strip(t0 - 0.007, t1, -0.51, 0.06, n), y + 0.6, y + 0.8, coping, k.hi);

  const run = 0.4, g = Math.min(...T.ts(t1, t2, 4).map((t) => s.ground(...T.at(t, 1.4)))), drop = Math.max(0.15, y - g);
  const count = Math.max(2, Math.round(drop / 0.15)), end = (count - 1) * run, m = k.pick(8, 5, 3);
  const [px, pz] = T.at(t1), reach = Math.max(1.2, end - 0.3);
  k.at(px, 0, pz, -t1, () => {
    k.box(brick, -0.55, -3, -0.75, reach, y + 0.7, 0.05, 'bt');
    k.box(coping, -0.63, y + 0.7, -0.83, reach + 0.08, y + 0.96, 0.13, k.mid ? '' : 'b');
    k.solid(-0.55, -3, -0.75, reach, y + 0.96, 0.05);
  });
  if (k.lo && count > 1) {
    const ts = T.ts(t1, t2, m), foot = y - (drop * (count - 1)) / count;
    for (let i = 0; i < m; i++) k.polyTo(paving, [v3(T.at(ts[i]), y), v3(T.at(ts[i + 1]), y), v3(T.at(ts[i + 1], end), foot), v3(T.at(ts[i], end), foot)], [0, 1, 0]);
    for (const t of [t1, t2]) { const q = [v3(T.at(t), -3), v3(T.at(t, end), -3), v3(T.at(t, end), foot), v3(T.at(t), y)]; k.poly(riser, q); k.poly(riser, [...q].reverse()); }
  } else for (let i = 1; i < count; i++) {
    const top = y - (drop * i) / count, ts = T.ts(t1, t2, m), o0 = (i - 1) * run, o1 = i * run;
    k.cap(paving, T.strip(t1, t2, o0, o1, m), top);
    for (let j = 0; j < m; j++) k.wall(riser, T.wall(ts[j], ts[j + 1], o1), i === count - 1 ? -3 : top - drop / count - 0.05, top);
    k.wall(riser, new Edge(T.at(t2, o0), T.at(t2, o1)), -3, top);
    k.wall(riser, new Edge(T.at(t1, o1), T.at(t1, o0)), -3, top);
  }
  const cs = T.ts(t1, t2, 6);
  for (let i = 0; i < 6; i++) k.solidQuad(v3(T.at(cs[i]), y), v3(T.at(cs[i + 1]), y), v3(T.at(cs[i + 1], end + 0.3), g - 0.1), v3(T.at(cs[i], end + 0.3), g - 0.1));
  for (const t of [t1 + 0.22, t2 - 0.2]) {
    const e = new Edge(T.at(t, -0.2), T.at(t + 0.05, -0.2));
    k.on(new Edge(e.b, e.a), () => handrail(k, 0, y, end + 0.3));
  }

  if (!k.mid) return;
  const edge = T.ts(t0, t1 - 0.07, n).map((t): V3[] => [0, 1.95].map((o) => { const p = T.at(t, o); return v3(p, s.ground(...p) + 0.06); }));
  for (let i = 0; i < n; i++) k.polyTo(mulch, [edge[i][0], edge[i + 1][0], edge[i + 1][1], edge[i][1]], [0, 1, 0]);
  const N = k.hi ? 40 : 10, prof: P2[] = k.hi ? [[1.95, -0.06], [1.82, 0.12], [1.5, 0.2], [1.0, 0.22], [0.5, 0.2], [0.25, 0.1]] : [[1.95, -0.05], [1.6, 0.22], [0.4, 0.22]];
  const ta = t0 + 0.02, tb = t1 - 0.09;
  const cols = T.ts(ta, tb, N).map((t, i) => {
    const g = s.ground(...T.at(t, 1)), taper = Math.min(1, 0.85 + Math.min(i, N - i) / (N / 12));
    return prof.map(([o, v], j) => v3(T.at(t, 0.4 + (o - 0.4) * taper + (hash(i, j) - 0.5) * 0.12), g + v * (0.8 + 0.4 * hash(j + 5, i)) * taper));
  });
  k.grid(cover, prof.map((_, j) => cols.map((c) => c[j]).reverse()));
  if (k.hi) {
    const tones = [0.85, 1, 1.15].map((f) => tint(cover, f));
    for (let i = 0; i < 560; i++) {
      const f = (i + hash(i, 1)) / 560, t = ta + 0.03 + (tb - ta - 0.06) * f, o = 0.45 + 1.4 * hash(i, 2), [x, z] = T.at(t, o), g = s.ground(x, z);
      const v0 = k.buf.count, c: V3 = [x - Math.cos(t) * 0.25, g - 0.4, z - Math.sin(t) * 0.25];
      leaf(k, tones[i % 3], [x, g + (o > 1.6 ? 0.15 : 0.22) + 0.05 * hash(i, 4), z], c, 0.11, 900 + i);
      soften(k, v0, c, g - 0.3, 0.6);
    }
  }
  const shrubs: [number, number, number, number][] = [[0.43, 1.2, 0.7, 1.1], [-0.05, 1.0, 0.65, 0.95], [-0.6, 1.05, 0.75, 1.15], [-1.05, 1.0, 0.65, 1.0]];
  shrubs.forEach(([t, o, w, h], i) => {
    const [x, z] = T.at(t, o), b = s.ground(x, z), m = tint(hedge, 0.92 + ((i * 5) % 4) * 0.06);
    shrub(k, m, x, b, z, w, h, i + 1);
    if (k.hi) { const [x2, z2] = T.at(t - 0.08, o + 0.25); shrub(k, tint(m, 1.08), x2, b, z2, w * 0.65, h * 0.65, i + 11, 36); }
  });
  if (k.hi) [0.2, 0.12, -0.3, -0.38, -0.85].forEach((t, i) => { const [x, z] = T.at(t, i % 2 ? 1.35 : 1.0); tuft(k, x, s.ground(x, z) + 0.1, z, 1.0 + (i % 3) * 0.15, i + 1); });
}

function entry(k: Kit, s: Site) {
  const h = 4.9;
  solid(k, ENTRY, h, 0.55);
  if (k.hi) k.band(tint(taupe, 0.9), ENTRY, h - 0.75, h - 0.62, 0.06);
  const e = new Edge(ENTRY[3], ENTRY[2]), c = 2.4, g = ground(s, e.at(c, 1)), L = e.len;
  for (const [u0, u1, y0] of [[c - 1.6, c - 1.0, g], [c + 1.0, c + 1.6, g], [c - 1.0, c + 1.0, g + 3.0]]) k.curtain(e, y0, 3.5, { u0, u1, frame, glass, bay: 1.0, row: 0.7, lit: 0.8 });
  k.on(e, () => {
    door(k, c, g, 1.8, 2.9, true);
    square(k, L - 1.7, g + 1.0, 1.0);
    k.box(frame, c - 2.2, 3.6, 0, L + 0.6, 4.05, 2.6, 'n');
    if (k.hi) k.panel(tint(frame, 0.8), c - 2.2, 3.8, L + 0.6, 3.84, 2.61);
    if (k.mid) { for (const u of [c - 1.8, c + 1.8, L - 2.6]) post(k, u, 2.2, 3.0, g, 4.6, 3.8); k.light([c, 3.3, 1.5]); }
  });
  const corner = new Edge(ENTRY[2], ENTRY[1]);
  k.on(corner, () => {
    square(k, corner.len / 2, g + 1.0, 1.0);
    k.box(frame, -1.2, 3.6, -0.3, corner.len + 0.5, 4.05, 1.6, 'n');
    if (k.hi) k.panel(tint(frame, 0.8), -1.2, 3.8, corner.len + 0.5, 3.84, 1.61);
    if (k.mid) post(k, corner.len - 0.4, 1.3, 1.95, g, 4.6, 3.8);
  });
  const nw = new Edge(ENTRY[1], ENTRY[0]);
  k.on(nw, () => {
    square(k, nw.len - 1.4, 1.3, 1.0);
    k.box(frame, -0.9, 3.6, 0, nw.len - 0.3, 4.05, 1.1, 'n');
  });
  const lay = (a: XZ, b: XZ, c2: XZ, d: XZ, nu: number, nv: number) => {
    const P = (i: number, j: number): V3 => {
      const f = i / nu, q = j / nv, lerp2 = (m: number) => (a[m] * (1 - f) + b[m] * f) * (1 - q) + (d[m] * (1 - f) + c2[m] * f) * q;
      const x = lerp2(0), z = lerp2(1);
      return [x, s.ground(x, z) + 0.07, z];
    };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) k.polyTo(M.concrete, [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], [0, 1, 0]);
  };
  const nu = k.pick(6, 3, 1), nv = k.pick(2, 1, 1);
  lay(e.at(-0.5, 0), e.at(L, 0), e.at(L, 3.8), e.at(-0.5, 3.8), nu, nv);
  lay(e.at(L - 3.2, 3.8), e.at(L, 3.8), [-66.2, 1477.6], [-65.4, 1480.4], 1, k.pick(4, 2, 1));
  const w = new Edge(ENTRY[0], ENTRY[8]);
  k.on(w, () => door(k, w.len / 2, ground(s, w.at(w.len / 2, 1))));
}

function glazedWing(k: Kit, s: Site) {
  const h = 5.4, gy = 4.15;
  const front = FRONT;
  const lip: XZ[] = [...shift(GLAZED, 0.3).slice(0, -2), shift(GLAZED, 0.1)[4], A.at(T1, 2.6)];
  const over = A.at(T1 + 0.022, 2.6), body = WING;
  for (const e of edgesOf(body)) if (!buried(e, h, body)) k.wall(taupe, e, -3, h);
  k.cap(deck, body, h);

  const canopy = [...lip, over, A.at(T1 + 0.022, -0.2), A.at(T1, -0.2), ...[...front].reverse()];
  const inner = (e: Edge) => front.some((p, i) => i && ((p === e.a && front[i - 1] === e.b) || (p === e.b && front[i - 1] === e.a)));
  for (const e of edgesOf(canopy)) if (!inner(e)) k.wall(frame, e, gy + 0.35, gy + 0.85);
  k.cap(frame, canopy, gy + 0.85);
  if (k.mid) k.cap(frame, canopy, gy + 0.35, true);
  for (let i = 0; i + 1 < front.length; i++) {
    k.wall(frame, new Edge(front[i + 1], front[i]), gy, gy + 0.4, 0.04);
    if (k.hi) k.wall(tint(frame, 0.8), new Edge(lip[i + 1], lip[i]), gy + 0.58, gy + 0.62, 0.015);
  }
  trimBand(k, tint(taupe, 0.8), body, h - 0.25, h + 0.05, 0.08);
  for (const e of edgesOf(body)) if (!buried(e, h, body)) laps(k, lapT, e, gy + 0.7, h - 0.25);
  if (k.hi) k.wall(tint(frame, 0.8), new Edge(over, lip[lip.length - 1]), gy + 0.58, gy + 0.62, 0.015);
  const fitted: XZ[] = [...shift(GLAZED, 1.6).slice(0, -1), A.at(T1, 0.6)];
  k.solidPrism([...fitted, ...BACK], -3, h);
  const walk = [...front.slice(1), A.at(T1, -0.3), A.at(T1 + 0.022, -0.3), over, ...lip.slice(1).reverse()], wy = TERRACE;
  for (const e of edgesOf(walk)) {
    if (inner(e)) continue;
    k.wall(brick, e, -3, k.mid ? wy - 0.16 : wy);
    if (k.mid) k.wall(coping, e, wy - 0.16, wy, 0.03);
  }
  k.cap(paving, walk, wy);
  k.solidPrism([...fitted.slice(1), ...[...shift(GLAZED, 0.3).slice(0, -1), A.at(T1, 2.2)].slice(1).reverse()], -3, wy);
  const L = lip.length, st = new Edge(over, lip[L - 2]);
  k.on(st, () => {
    const end = k.steps(M.concrete, 1.6, 3.2, wy, 0, 0.36, 'ground');
    for (const u of [0.2, 3.0]) handrail(k, u, wy, end);
  });
  const ret = new Edge(A.at(T1, 0.05), front[front.length - 1]);
  k.wall(frame, ret, gy, gy + 0.4, 0.04);
  k.curtain(ret, wy, gy, { u0: 0, u1: ret.len, glass, bay: 1.3, row: 0.68, lit: 0.6 });
  if (k.mid) k.on(ret, () => {
    const w = ret.len, top = wy + 2.2;
    k.box(frame, 0, wy, 0.06, 0.14, gy, 0.18, 'nbt'); k.box(frame, w - 0.14, wy, 0.06, w, gy, 0.18, 'nbt');
    k.box(frame, 0, top, 0.06, w, top + 0.16, 0.17, 'new'); k.box(frame, 0, gy - 0.06, 0.06, w, gy + 0.05, 0.16, 'new');
    k.box(frame, 0.14, wy, 0.06, w - 0.14, wy + 0.3, 0.15, 'nbew');
    k.box(frame, 0.14, wy + 0.3, 0.06, 0.26, top, 0.15, 'nbt'); k.box(frame, w - 0.26, wy + 0.3, 0.06, w - 0.14, top, 0.15, 'nbt');
    if (k.hi) { k.panel(frame, 0, top + 0.85, w, top + 0.92, 0.12); k.box(steel, 0.3, wy + 0.95, 0.15, 0.34, wy + 1.35, 0.22, 'n'); }
  });
  for (let i = 0; i + 1 < front.length; i++) {
    const e = new Edge(front[i + 1], front[i]);
    const w = i === 0 ? 4.2 : e.len;
    k.curtain(e, wy, gy, { u0: 0, u1: w, glass, bay: 1.3, row: 0.68, lit: 0.6 });
    if (k.hi) k.on(e, () => {
      const nb = Math.max(1, Math.round(w / 1.3)), nr = Math.max(1, Math.round((gy - wy) / 0.68));
      for (let j = 0; j <= nb; j++) { const u = (w * j) / nb; k.box(frame, u - 0.05, wy, 0.06, u + 0.05, gy, 0.18, 'nbt'); }
      for (let j = 0; j <= nr; j++) { const yy = wy + ((gy - wy) * j) / nr; k.box(frame, 0, yy - 0.05, 0.06, w, yy + 0.05, 0.16, 'new'); }
    });
    if (k.mid) k.on(e, () => { for (const u of i === front.length - 2 ? [-0.6, e.len / 2] : [e.len / 2]) post(k, u, i >= 3 ? 0.35 : 0.6, i >= 3 ? 1.6 : 1.75, wy, gy + 1.45, gy + 0.6); });
  }
  const flank = new Edge([-80.2, 1527], A.at(T1, -DEPTH));
  k.wall(brick, flank, -3, 1.5, 0.04);
  k.on(flank, () => door(k, flank.len / 2 + 0.1, Math.max(0.3, ground(s, flank.at(1.6, 1)))));
  if (k.mid) for (const t of [0.02, 0.1, 0.19, 0.28, 0.37]) { const [x, z] = A.at(t, -4.4); k.cbox(mat('metal', 0x9c9e9c), x, h, z, 1.3, 1, 1.3); if (k.hi) k.cap(M.iron, circle(x, z, 0.455, 8), h + 1.06); }
}

function bays(k: Kit, arc: ReturnType<typeof arcAt>, n: number, from: number, to: number, depth: number, top: number, floor: number, paired: boolean) {
  const open = Math.max(floor + 3.2, top - 1.4), rec = 2 - depth, ts = arc.ts(from, to, n);
  k.solidPrism(arc.strip(from, to, -depth, 0, n), -3, top);
  const seg = k.lo ? Math.ceil(n / 2) : n;
  k.prism(taupe, arc.strip(from, to, -depth, 0, seg), open, top, deck, paired);
  const ps = arc.ts(from, to, seg);
  for (let i = 0; i < seg; i++) k.wall(taupe, new Edge(arc.at(ps[i], -depth), arc.at(ps[i + 1], -depth)), -3, open);
  k.wall(taupe, new Edge(arc.at(from, rec), arc.at(from, -depth)), -3, open);
  k.wall(taupe, new Edge(arc.at(to, -depth), arc.at(to, rec)), -3, open);
  const plinth = paired ? brick : paving;
  for (let i = 0; i < seg; i++) k.wall(plinth, arc.wall(ps[i], ps[i + 1], 0.5), -3, floor);
  k.wall(plinth, new Edge(arc.at(from, 0.5), arc.at(from, rec)), -3, floor);
  k.wall(plinth, new Edge(arc.at(to, rec), arc.at(to, 0.5)), -3, floor);
  k.cap(turf, arc.strip(from, to, rec, 0.5, seg), floor);
  if (k.mid) k.cap(gravel, arc.strip(from, to, -0.05, 0.5, n), floor + 0.02);
  for (let i = 0; i <= n; i++) {
    const t = ts[i], wide = !paired || i % 2 === 0, w = wide ? 0.42 : 0.22;
    const [x, z] = arc.at(t + (i === 0 ? 0.008 : i === n ? -0.008 : 0), -0.5);
    if (k.mid || wide) k.at(x, 0, z, -t, () => {
      k.box(wide ? brick : frame, -0.45, floor, -w, 0.45, open, w, paired ? 'bt' : 'btw');
      if (wide && k.mid) {
        k.box(brick, 0.3, open, -w, 0.62, open + 0.7, w, 'bw');
        k.box(coping, 0.3, open + 0.7, -w - 0.04, 0.66, open + 0.82, w + 0.04, 'bw');
      }
      if (paired && wide && i > 0 && i < n && k.mid) k.box(block, rec + 0.5, floor, -0.15, -0.45, open, 0.15, 'bte');
    });
    if (i === n) break;
    const out = arc.wall(t, ts[i + 1]), backE = arc.wall(t, ts[i + 1], rec), rear = new Edge(arc.at(t, -depth), arc.at(ts[i + 1], -depth));
    k.wall(frame, out, open, open + 0.55, 0.05);
    laps(k, lapT, out, open + 0.45, top);
    if (k.hi) k.wall(tint(frame, 0.8), out, open + 0.26, open + 0.3, 0.065);
    if (paired) k.wall(k.lo ? dark : block, backE, floor, open, 0.05);
    if (paired && k.mid) k.on(backE, () => {
      const u = backE.len / 2, D = -rec;
      k.panel(frame, u + 0.3, floor, u + 1.4, floor + 2.2, 0.08);
      if (!k.hi) return;
      k.panel(glass, u + 0.75, floor + 1.2, u + 0.95, floor + 1.9, 0.1);
      k.cap(tee, [[u - 1, D - 3], [u + 1, D - 3], [u + 1, D - 1], [u - 1, D - 1]], floor + 0.03);
      k.box(steel, u - 0.3, open - 0.45, D - 3.4, u + 0.3, open - 0.2, D - 1.2, 't');
      for (const d of [-1.3, 1.3]) k.box(lampBar, u + d - 0.06, open - 0.3, D - 3.6, u + d + 0.06, open - 0.22, D - 1, 't');
      if (i % 2 === 0) for (const d of [-1.6, -1.1]) k.cyl(orange, u + d, floor, 0.4, 0.2, 0.55, 6, 0.22);
    });
    if (!paired) k.on(out, () => {
      const u = out.len / 2, y = floor + 0.45, H = open - floor - 0.9, c = H * 0.2, leaf = i === 1 ? frame : shutter;
      k.panel(leaf, 0, floor, out.len, open, -0.3);
      if (k.mid) {
        const S = 6, sh = (open - 0.18 - floor) / S, groove = tint(leaf, 0.74);
        for (let j = 1; j < S; j += k.hi ? 1 : 2) k.panel(groove, 0, floor + j * sh - 0.03, out.len, floor + j * sh + 0.03, -0.29);
        if (k.hi) for (let j = 0; j < S; j++) k.panel(tint(leaf, 0.92), 0, floor + (j + 0.5) * sh - 0.015, out.len, floor + (j + 0.5) * sh + 0.015, -0.29);
      }
      if (k.mid) k.panel(tint(leaf, 0.7), 0, open - 0.18, out.len, open, -0.28);
      if (i !== 1) return;
      k.panel(orange, u - H * 0.13, y + c, u + H * 0.13, y + H - c, -0.27);
      k.panel(orange, u - H * 0.26, y, u + H * 0.26, y + c, -0.27);
      k.panel(orange, u - H * 0.26, y + H - c, u + H * 0.26, y + H, -0.27);
      if (k.hi) for (let j = 1; j < 6; j++) {
        const yy = floor + (j * (open - 0.18 - floor)) / 6;
        if (yy < y || yy > y + H) continue;
        const hw = yy < y + c || yy > y + H - c ? H * 0.26 : H * 0.13;
        k.panel(tint(orange, 0.75), u - hw, yy - 0.025, u + hw, yy + 0.025, -0.26);
      }
    });
    if (k.mid) k.wall(brick, rear, -3, floor + 1.3, 0.05);
    if (paired && k.hi) k.light(v3(arc.at(t + (ts[i + 1] - t) / 2, -2.5), open - 0.5), 0xfff0d8, 0.6, 7);
  }
  for (const [t, dir] of [[from, -1], [to, 1]]) {
    const a = arc.at(t, rec), b = arc.at(t), e = dir > 0 ? new Edge(a, b) : new Edge(b, a);
    k.wall(taupe, e, floor, open);
    k.wall(brick, e, floor, floor + 1.3, 0.04);
    if (!paired && dir > 0) {
      k.wall(brick, new Edge(arc.at(t, -depth), a), -3, floor + 1.3, 0.04);
      laps(k, lapT, new Edge(arc.at(t, -depth), b), floor + 1.3, top);
    }
    if (k.mid) k.wall(block, new Edge(e.b, e.a), floor, open, 0.05);
  }
}

function range(k: Kit, s: Site) {
  const floor = ground(s, A.at((T1 + T2) / 2, 1)) + 0.3, start = START, top = 5.2;
  solid(k, GAP, top - 0.03, -3);
  k.wall(brick, A.wall(T1, start), -3, TERRACE + 0.25, 0.04);
  k.on(A.wall(T1, start), () => {
    square(k, 1.25, TERRACE + 0.9, 1.0, 1.25);
    if (k.hi) k.box(steel, 1.15, TERRACE + 2.75, 0, 1.35, TERRACE + 2.95, 0.14, 'n');
  });
  bays(k, A, 6, start, T2, DEPTH, top, floor, true);
}

function addition(k: Kit, s: Site) {
  const base = Math.max(-0.4, ground(s, rim(R2, R2R + 1, 0.2))), h = Math.max(5, base + 5.3);
  solid(k, LINK, h - 0.4, base + 1.3);

  const eave = Math.max(base + 5.6, h + 1);
  drum(k, R2, R2R, base, eave, [-2, 2], [-1, 1], 0);

  solid(k, ELBOW, h - 0.1, base + 1.3);
  bays(k, B, 3, U1, U2, DEEP2, h, Math.max(-0.5, ground(s, B.at((U1 + U2) / 2, 1)) + 0.4), false);
}

export default {
  key: 'demirjian_golf',
  name: 'Demirjian Indoor Golf Facility',
  ids: ['osm:way/821806003'],
  match: /(?!)/,
  ref: [-108.3, 1480.8, -58, 1583.4],
  ownCollision: true,
  height: 12.8,
  view: [1, 0.6],
  build(k, s) {
    hall(k, s);
    solid(k, WEST, 5.2);
    const vent = new Edge(WEST[1], WEST[0]);
    k.on(vent, () => {
      const u = vent.len - 2.1;
      k.box(frame, 0, 3.9, -0.2, vent.len, 4.35, 1.2, 'n');
      if (k.lo) return;
      k.panel(frame, u - 1.15, 1.45, u + 1.15, 3.8, 0.04);
      k.panel(tint(siding, 0.8), u - 1, 1.6, u + 1, 3.65, 0.06);
      if (k.hi) for (let y = 1.7; y < 3.6; y += 0.14) k.panel(tint(siding, 0.62), u - 1, y, u + 1, y + 0.05, 0.08);
    });
    lounge(k, s);
    entry(k, s);
    glazedWing(k, s);
    range(k, s);
    addition(k, s);
    if (s.surveyed) for (const d of s.doors) d.done = true;
  },
} satisfies Model;
