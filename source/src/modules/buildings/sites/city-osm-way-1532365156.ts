
import { SURF, at, material, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const CREAM = material('stucco', '#d6cdbb', paint(0xd6cdbb, SURF.stucco));
const CREAM_IN = paint(shade(CREAM.c, 0.72), CREAM.s);
const STONE = material('cast_stone', '#cfc6b4', paint(0xcfc6b4, SURF.dressed));
const STONE_CAP = paint(0xd9d1c0);
const TRIM = [paint(0x8a857d), paint(0x98938a), paint(0xa6a197), paint(0xb3aea4)];
const CLOTH = paint(0x7a2632), CLOTH_LIP = paint(0x6c212c), CLOTH_UNDER = paint(0x4e1820);

const LOW = 5.8, PIER = 6.8, END = 7.0, TALL = 7.5, ARCH = 8.5, SHOP = 4.2;
const D = 0.36, T = 0.3;

const PIERS: [number, number][] = [[4.71, 5.5], [11.22, 12.1], [16.6, 17.5], [20.35, 21.26], [29.3, 30.2], [33.1, 34.0], [49.85, 50.64]];
const BAYS: [number, number, number][] = [[12.1, 16.6, LOW], [17.5, 20.35, LOW], [30.2, 33.1, PIER - 0.3], [34.0, 37.43, LOW], [46.93, 49.85, LOW]];
const UPPER: [number, number][] = [[38.93, 39.78], [44.68, 45.53]];
const OVER: [number, number, number][] = [[0, 4.71, LOW + 0.3], [5.5, 11.22, TALL], [37.43, 38.93, LOW], [39.78, 44.68, TALL], [45.53, 46.93, LOW]];
const FRONT = 0.56;

interface F { k: MassSite; e: Edge; y: number; brick: Surf }

const flat = (f: F, c: Surf, s0: number, s1: number, y0: number, y1: number, o: number) => f.k.m.paint(c).wall(f.e, s0, s1, f.y + y0, f.y + y1, s0, y0, o);
const P = (f: F, s: number, y: number, o: number): P3 => at(f.e, s, f.y + y, o);
const lid = (f: F, s0: number, s1: number, y: number, o0: number, o1: number, up: number) => f.k.m.faceTo([P(f, s0, y, o0), P(f, s1, y, o0), P(f, s1, y, o1), P(f, s0, y, o1)], 0, up, 0);
const cheek = (f: F, s: number, y0: number, y1: number, o0: number, o1: number, d: number) => f.k.m.faceTo([P(f, s, y0, o0), P(f, s, y0, o1), P(f, s, y1, o1), P(f, s, y1, o0)], f.e.tx * d, 0, f.e.tz * d);
const rear = (f: F, s0: number, s1: number, y0: number, y1: number, o: number) => f.k.m.faceTo([P(f, s0, y0, o), P(f, s1, y0, o), P(f, s1, y1, o), P(f, s0, y1, o)], -f.e.nx, 0, -f.e.nz);

function block(f: F, c: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = '') {
  flat(f, c, s0, s1, y0, y1, o1);
  if (f.k.lod === 2) return;
  if (!skip.includes('t')) lid(f, s0, s1, y1, o0, o1, 1);
  if (!skip.includes('b') && !f.k.lod) lid(f, s0, s1, y0, o0, o1, -1);
  if (!skip.includes('l')) cheek(f, s0, y0, y1, o0, o1, -1);
  if (!skip.includes('r')) cheek(f, s1, y0, y1, o0, o1, 1);
}

const MOULD: [number, number][][] = [
  [[0, 0], [0.1, 0.1], [0.1, 0.2], [0.2, 0.31], [0.2, 0.4], [0.3, 0.5], [0.3, 0.62]],
  [[0.04, 0], [0.28, 0.4], [0.3, 0.62]],
];
const MH = 0.62;
const tone = (sec: [number, number][], i: number) => {
  const up = (sec[i][1] + sec[i + 1][1]) / 2 / MH, k = Math.min(3, Math.floor(up * 4));
  return sec[i + 1][0] > sec[i][0] ? TRIM[Math.max(0, k - 1)] : TRIM[Math.min(3, k + 1)];
};

function cornice(f: F, s0: number, s1: number, top: number, o: number, over: number, back = -T) {
  const lod = f.k.lod, m = f.k.m, e = f.e;
  if (lod === 2) { flat(f, TRIM[2], s0, s1, top - 0.5, top, o + 0.1); return; }
  const sec = MOULD[lod], y = top - MH, X = (d: number) => (over * d) / 0.3, last = sec[sec.length - 1][0];
  for (let i = 0; i < sec.length - 1; i++) {
    const [d0, h0] = sec[i], [d1, h1] = sec[i + 1], a = X(d0), b = X(d1);
    m.paint(tone(sec, i)).faceTo([P(f, s0 - a, y + h0, o + d0), P(f, s1 + a, y + h0, o + d0), P(f, s1 + b, y + h1, o + d1), P(f, s0 - b, y + h1, o + d1)], e.nx * (h1 - h0), d0 - d1, e.nz * (h1 - h0));
    if (over) for (const [s, k] of [[s0, -1], [s1, 1]]) m.faceTo([P(f, s + k * a, y + h0, back), P(f, s + k * a, y + h0, o + d0), P(f, s + k * b, y + h1, o + d1), P(f, s + k * b, y + h1, back)], e.tx * k, 0, e.tz * k);
  }
  m.paint(TRIM[3]); lid(f, s0 - over, s1 + over, top, back, o + last, 1);
}

function course(f: F, c: Surf, s0: number, s1: number, y0: number, y1: number, o: number, d: number, ends: boolean) {
  const m = f.k.m.paint(c), e = f.e, x = ends ? d : 0, lo = y0 - d;
  m.wall(e, s0 - x, s1 + x, f.y + y0, f.y + y1, s0, y0, o + d);
  lid(f, s0 - x, s1 + x, y1, ends ? 0 : o, o + d, 1);
  if (f.k.lod) return;
  m.faceTo([P(f, s0, lo, o), P(f, s1, lo, o), P(f, s1 + x, y0, o + d), P(f, s0 - x, y0, o + d)], e.nx, -1, e.nz);
  if (ends) for (const [s, k] of [[s0, -1], [s1, 1]]) {
    m.faceTo([P(f, s + k * x, y0, 0), P(f, s + k * x, y0, o + d), P(f, s + k * x, y1, o + d), P(f, s + k * x, y1, 0)], e.tx * k, 0, e.tz * k);
    m.faceTo([P(f, s, lo, 0), P(f, s, lo, o), P(f, s + k * x, y0, o + d), P(f, s + k * x, y0, 0)], e.tx * k, -1, e.tz * k);
  }
}

function shaft(f: F, s0: number, s1: number, from: number, top: number, d: number) {
  block(f, f.brick, s0, s1, from, top - MH + 0.02, 0, d, 'tb');
  f.k.m.paint(f.brick);
  const y0 = f.k.top - f.y;
  cheek(f, s0, y0 - 0.2, top - MH + 0.02, -T, 0, -1); cheek(f, s1, y0 - 0.2, top - MH + 0.02, -T, 0, 1);
  rear(f, s0, s1, 5, top, -T);
  cornice(f, s0, s1, top, d, 0.16);
  if (!f.k.lod) flat(f, paint(shade(f.brick.c, 0.86), f.brick.s), s0, s1, top - 0.92, top - 0.68, d + 0.008);
}

function pier(f: F, s0: number, s1: number, top: number, d = D) {
  if (f.k.lod === 2) { flat(f, f.brick, s0, s1, 0.6, top, 0.12); flat(f, STONE, s0, s1, -0.3, 0.6, 0.12); return; }
  block(f, STONE, s0 - 0.03, s1 + 0.03, -0.6, 0.62, 0, d + 0.04, 'b');
  block(f, STONE_CAP, s0 - 0.05, s1 + 0.05, 0.62, 0.7, 0, d + 0.06);
  course(f, STONE_CAP, s0, s1, 1.26, 1.35, d, 0.04, true);
  shaft(f, s0, s1, 0.7, top, d);
}

function upperPier(f: F, s0: number, s1: number) {
  if (f.k.lod === 2) { flat(f, f.brick, s0, s1, SHOP, PIER, 0.12); return; }
  shaft(f, s0, s1, SHOP - 0.02, PIER, FRONT - 0.02);
  course(f, STONE_CAP, s0, s1, SHOP, SHOP + 0.16, FRONT - 0.02, 0.04, true);
}

function ledge(f: F, s0: number, s1: number, top: number, c: Surf) {
  if (f.k.lod === 2) return;
  const m = f.k.m.paint(c), e = f.e, o = FRONT + 0.06;
  m.wall(e, s0, s1, f.y + top - 0.1, f.y + top + 0.02, s0, top, o);
  lid(f, s0, s1, top + 0.02, 0, o, 1);
  m.faceTo([P(f, s0, top - 0.24, 0.46), P(f, s1, top - 0.24, 0.46), P(f, s1, top - 0.1, o), P(f, s0, top - 0.1, o)], e.nx, -1, e.nz);
}

function awning(f: F, s0: number, s1: number) {
  const m = f.k.m, e = f.e, d = 1.15, y = 2.95, lip = 3.2, top = 4.25;
  const q = [P(f, s0, top, 0), P(f, s1, top, 0), P(f, s1, lip, d), P(f, s0, lip, d)];
  m.paint(CLOTH).faceTo(q, e.nx, 1, e.nz);
  flat(f, CLOTH_LIP, s0, s1, y, lip, d);
  if (f.k.lod === 2) return;
  m.paint(CLOTH_LIP);
  for (const [s, k] of [[s0, -1], [s1, 1]]) m.faceTo([P(f, s, y, 0), P(f, s, y, d), P(f, s, lip, d), P(f, s, top, 0)], e.tx * k, 0, e.tz * k);
  m.paint(CLOTH_UNDER); lid(f, s0, s1, y, 0, d, -1);
}

function sills(f: F, w: Wall) {
  if (f.k.lod) return;
  for (const p of w.fit?.panels ?? []) {
    if (!p.win) continue;
    for (let i = 0; i < p.n; i++) {
      const c = p.a + (i + 0.5) * p.bw, h = p.win.w / 2 + 0.06;
      course(f, STONE_CAP, c - h, c + h, 0.57, 0.65, 0, 0.07, false);
    }
  }
}

function arch(f: F, s0: number, s1: number) {
  const m = f.k.m, e = f.e, lod = f.k.lod, n = [16, 8, 6][lod];
  const c = (s0 + s1) / 2, hw = (s1 - s0) / 2, spring = 6.9, up = ARCH - spring, R = (hw * hw + up * up) / (2 * up), cy = ARCH - R;
  const Y = (s: number) => cy + Math.sqrt(Math.max(0, R * R - (s - c) ** 2));
  const xs = Array.from({ length: n + 1 }, (_, i) => s0 + ((s1 - s0) * i) / n);
  const face = 0.06, foot = SHOP - 0.02;
  const strip = (u: number, v: number, lo0: number, lo1: number, hi0: number, hi1: number, o: number) => m.wall(e, u, v, f.y + lo0, f.y + hi0, u, lo0, o, f.y + hi1, f.y + lo1);
  m.paint(CREAM);
  if (lod === 2) m.faceTo([P(f, s1, foot, face), ...xs.slice().reverse().map((s) => P(f, s, Y(s) - 0.2, face)), P(f, s0, foot, face)], e.nx, 0, e.nz);
  else for (let i = 0; i < n; i++) { const u = xs[i], v = xs[i + 1]; strip(u, v, foot, foot, Y(u) - 0.2, Y(v) - 0.2, face); }
  m.faceTo(xs.map((s) => P(f, s, Y(s), -T)), -e.nx, 0, -e.nz);
  if (lod === 2) {
    m.paint(TRIM[2]);
    for (let i = 0; i < n; i++) { const u = xs[i], v = xs[i + 1]; m.wall(e, u, v, f.y + Y(u) - 0.5, f.y + Y(u), u, 0, 0.12, f.y + Y(v), f.y + Y(v) - 0.5); }
    return;
  }
  const sec = MOULD[lod], Q = (i: number, [d, h]: [number, number]): P3 => {
    const s = c + (xs[i] - c) * (1 + d / hw);
    return P(f, s, Y(s) - MH + h, face + d * 1.1);
  };
  for (let j = 0; j < sec.length - 1; j++) {
    const a = sec[j], b = sec[j + 1];
    m.paint(tone(sec, j));
    for (let i = 0; i < n; i++) m.faceTo([Q(i, a), Q(i + 1, a), Q(i + 1, b), Q(i, b)], e.nx * (b[1] - a[1]), a[0] - b[0], e.nz * (b[1] - a[1]));
    for (const [i, k] of [[0, -1], [n, 1]]) {
      const p = Q(i, a), q = Q(i, b), sa = c + (xs[i] - c) * (1 + a[0] / hw), sb = c + (xs[i] - c) * (1 + b[0] / hw);
      m.faceTo([P(f, sa, p[1] - f.y, 0), p, q, P(f, sb, q[1] - f.y, 0)], e.tx * k, 0, e.tz * k);
    }
  }
  m.paint(TRIM[3]);
  const g = 1 + 0.3 / hw, top = sec[sec.length - 1];
  for (let i = 0; i < n; i++) {
    const u = c + (xs[i] - c) * g, v = c + (xs[i + 1] - c) * g;
    m.faceTo([Q(i, top), Q(i + 1, top), P(f, v, Y(v), -T), P(f, u, Y(u), -T)], 0, 1, 0);
  }
  const a = s0 + 0.75, b = s1 - 0.75, gap = MH + 0.45, rim = face + 0.12, k = n;
  const inner = Array.from({ length: k + 1 }, (_, i) => a + ((b - a) * i) / k);
  m.paint(CREAM);
  strip(s0, a, foot, foot, Y(s0) - 0.3, Y(a) - 0.3, rim); strip(b, s1, foot, foot, Y(b) - 0.3, Y(s1) - 0.3, rim);
  for (let i = 0; i < k; i++) { const u = inner[i], v = inner[i + 1]; strip(u, v, Y(u) - gap, Y(v) - gap, Y(u) - 0.3, Y(v) - 0.3, rim); }
  m.paint(CREAM_IN);
  cheek(f, a, foot, Y(a) - gap, face, rim, 1); cheek(f, b, foot, Y(b) - gap, face, rim, -1);
  for (let i = 0; i < k; i++) {
    const u = inner[i], v = inner[i + 1], yu = Y(u) - gap, yv = Y(v) - gap;
    m.faceTo([P(f, u, yu + 0.1, face), P(f, v, yv + 0.1, face), P(f, v, yv, rim), P(f, u, yu, rim)], e.nx, -1, e.nz);
  }
  if (lod) return;
  m.paint(paint(shade(CREAM.c, 0.84), CREAM.s));
  for (let i = 0; i < k; i++) { const u = inner[i], v = inner[i + 1], yu = Y(u) - gap + 0.1, yv = Y(v) - gap + 0.1; strip(u, v, yu - 0.09, yv - 0.09, yu, yv, face + 0.012); }
  strip(a, a + 0.08, foot, foot, Y(a) - gap + 0.02, Y(a + 0.08) - gap + 0.02, face + 0.012);
  strip(b - 0.08, b, foot, foot, Y(b - 0.08) - gap + 0.02, Y(b) - gap + 0.02, face + 0.012);
}

function front(f: F, w: Wall) {
  PIERS.forEach(([a, b], i) => pier(f, a, b, PIER, i ? D : FRONT + 0.08));
  for (const [a, b] of UPPER) upperPier(f, a, b);
  for (const [a, b, top] of BAYS) { cornice(f, a, b, top, 0, 0); awning(f, a + 0.02, b - 0.02); }
  for (const [a, b, top] of OVER) cornice(f, a, b, top, 0, 0);
  ledge(f, 0.2, 4.71, 4.21, f.brick); ledge(f, 5.5, 11.2, 4.21, f.brick);
  ledge(f, 37.43, 46.93, 4.19, STONE_CAP);
  arch(f, 21.28, 29.28);
  sills(f, w);
}

function endBay(f: F, w: Wall, outer: 0 | 1) {
  const L = f.e.len, a = outer ? 0 : 0.9, b = outer ? L - 0.9 : L;
  if (outer) pier(f, b, L, END); else pier(f, 0, a, END);
  cornice(f, a, b, END, 0, 0);
  if (!f.k.lod) {
    flat(f, paint(shade(f.brick.c, 0.86), f.brick.s), a, b, 4.3, 4.52, 0.01);
    flat(f, paint(shade(f.brick.c, 0.86), f.brick.s), a, b, END - 0.92, END - 0.68, 0.01);
  }
  awning(f, a + 0.02, b - 0.02);
  sills(f, w);
}

function walk(f: F, w: Wall) {
  const d = f.k.doors.find((q) => q.wall === w);
  if (!d || f.k.lod === 2) return;
  const m = f.k.m.paint(paint(0xa9a59c, SURF.concrete)), a = d.s - 0.9, b = d.s + 0.9;
  const G = (s: number, o: number): P3 => { const p = at(f.e, s, 0, o); return [p[0], f.k.groundY(p[0], p[2]) + 0.05, p[2]]; };
  for (let o = 0; o < 5; o++) m.faceTo([G(a, o), G(b, o), G(b, o + 1), G(a, o + 1)], 0, 1, 0);
}

const west = (w: Wall) => !w.ring && w.e.nx < -0.9;

export default {
  id: 'osm:way/1532365156',
  keepCorrections: true,
  draw(k) {
    for (const w of k.detail.walls) {
      if (!west(w)) continue;
      const f: F = { k, e: w.e, y: k.model.base, brick: k.detail.style.wall };
      if (w.e.len > 40) front(f, w);
      else if (w.e.a[1] < 2150) { endBay(f, w, 0); walk(f, w); }
      else endBay(f, w, 1);
    }
  },
  collide(k) {
    const w = k.detail.walls.find((q) => west(q) && q.e.len > 40);
    if (w) PIERS.forEach(([a, b], i) => k.m.ebox(w.e, a, b, k.model.base - 0.6, k.model.base + 3, 0, i ? D : FRONT + 0.08, 1));
  },
} satisfies Site;
