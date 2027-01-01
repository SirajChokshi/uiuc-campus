
import * as Garage from '../realism/mf-craft-garage.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import * as P from '../realism/mf-parts.ts';
import { B, L, R, T, part, type Brush, type P2 } from '../realism/mf-parts-core.ts';
import type { KitWall, P3, SiteKit, Surf } from '../realism/mf-site-kit.ts';
import { SURF } from './_api.ts';
import { TERRACE, paving, wallPack, worn } from './_johnstowne-apartments-finish.ts';

const sf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const IRON = sf(0x26282a, SURF.metal), CONC = sf(0xa8a398, SURF.concrete), PALE = sf(0xe2dfd6, SURF.metal);
const CLOTH = sf(0x6c6e70), LINING = sf(0x4e5052), TRUSS = sf(0xe6e5de), GREEN = sf(0x4f9a26), WHITE = sf(0xf4f2ec);
const LAMP = sf(0xffd29a, SURF.lamp), PAINT = sf(0xb5a583), WOOD = sf(0xa88a62, SURF.wood), MULCH = sf(0x4a3a2c, SURF.gravel), PAVE = sf(0xbdb8ae, SURF.concrete);
const GRAVEL = sf(0xa89c86, SURF.gravel), STEEL = sf(0xc4c6c6, SURF.metal), TYRE = sf(0x1e1f20);
const RAMP = -336.7, BED = 0.16;
const BEDS = [[-338.3, -334.7, -198.7, -197.2], [-329.1, -322.3, -199.0, -197.2], [-324.1, -322.3, -208.8, -203.2], [-338.3, -337.0, -203.0, -198.7]];
const OVER = { over: true };

const grade = (k: SiteKit, w: KitWall, s: number, o: number) => { const p = w.at(s, 0, o); return k.groundAt(p[0], p[2]); };

function canopy(k: SiteKit, w: KitWall, c: number, o0: number, o1: number, h: number, fl: number, foot?: number) {
  const y = fl + 2.55, v = y + 0.4, pk = v + h * 0.95, q = h / 1.4, ly = v + 0.58 * q, lr = 0.42 * q;
  const bays = Math.max(1, Math.round((o1 - o0) / 3.4)), posts: P3[] = [];
  for (let i = 0; i <= bays; i++) for (const s of [c - h + 0.12, c + h - 0.12]) {
    const o = o0 + 0.12 + ((o1 - o0 - 0.24) * i) / bays;
    posts.push([s, foot ?? grade(k, w, s, o), o]);
  }
  const A = c - h, Z = c + h, end: P2[] = [[A, y], [Z, y], [Z, v], [c, pk], [A, v]];
  part(w, [A, Z, fl - 1, pk, o0, o1], OVER, (g) => {
    for (const [s, d] of [[A, -1], [Z, 1]]) {
      g.use(CLOTH);
      g.quad([s, v, o0, s, v, o1, c, pk, o1, c, pk, o0], d, 1, 0);
      g.quad([s, y, o0, s, y, o1, s, v, o1, s, v, o0], d, 0, 0);
      if (!g.hi) { if (g.lod < 2) { g.use(LINING).quad([s, v - 0.02, o0, s, v - 0.02, o1, c, pk - 0.02, o1, c, pk - 0.02, o0], -d, -1, 0, 0.75); } continue; }
      const i = s - d * 0.03;
      g.use(LINING);
      g.quad([i, v, o0, i, v, o1, c, pk - 0.03, o1, c, pk - 0.03, o0], -d, -1, 0, 0.75);
      g.quad([i, y, o0, i, y, o1, i, v, o1, i, v, o0], -d, 0, 0, 0.75);
      g.quad([s, y, o0, i, y, o0, i, y, o1, s, y, o1], 0, -1, 0, 0.8);
    }
    g.use(CLOTH).sheet(end, o1);
    if (g.lod > 1) return;
    g.sheet(end, o0, -1);
    g.use(LINING).sheet(end, o1 - 0.03, -1, 0.7);
    g.sheet(end, o0 + 0.03, 1, 0.7);
    g.use(IRON);
    for (const [s, gy, o] of posts) {
      if (!g.hi) { g.strip(s, gy - 0.4, v, o, 0.12, 0, 1); continue; }
      g.cube(s - 0.05, s + 0.05, gy - 0.4, v, o - 0.05, o + 0.05, 0, L | R);
      if (g.close) g.cube(s - 0.1, s + 0.1, gy - 0.1, gy + 0.04, o - 0.1, o + 0.1, 0, L | R | T);
    }
    g.use(GREEN);
    const n = g.close ? 24 : g.hi ? 14 : 8;
    g.face(Array.from({ length: n }, (_, i): P3 => [c + Math.cos((i / n) * 6.2832) * lr, ly + Math.sin((i / n) * 6.2832) * lr, o1 + 0.015]), [0, 0, 1]);
    if (!g.hi) return;
    const ink = { style: 'flat', color: WHITE.c, o: o1 + 0.015, on: GREEN } as const;
    Signs.lettering(g, 'JSM', c, ly + 0.06 * q, { ...ink, face: 'serifBold', h: 0.3 * q, w: 0.66 * q, stretch: 0.85 });
    if (g.close) Signs.lettering(g, 'LIVING', c, ly - 0.2 * q, { ...ink, face: 'italic', h: 0.08 * q, w: 0.4 * q });
    const small = g.close && bays < 3;
    const lines = [{ text: 'JOHNSTOWNE', face: 'bold' as const }, ...(small ? [{ text: '4 Bedroom Apartments', size: 0.62, face: 'sans' as const }, { text: 'www.jsmliving.com | 217-359-6108', size: 0.45, face: 'sans' as const }] : [])];
    Signs.lettering(g, lines, c, small ? (y + ly - lr) / 2 : y + 0.3, { style: 'flat', color: WHITE.c, o: o1, on: CLOTH, h: 0.11 * q, w: 1.25 * q, box: ly - lr - y - 0.12 });
    g.use(TRUSS);
    const m = g.close && bays < 3 ? bays * 2 : bays, a = A + 0.12, b = Z - 0.12, t = y - 0.06, u = pk - 0.14, O = (i: number) => o0 + 0.12 + ((o1 - o0 - 0.24) * i) / m;
    for (let i = 0; i <= m; i++) {
      const o = O(i);
      g.bar([a, t, o], [b, t, o], 0.05);
      if ((g.close && (bays < 3 || i >= m - 1)) || i === m) for (const [s, d] of [[a, 1], [b, -1]]) {
        g.bar([s, v - 0.05, o], [c, u, o], 0.04);
        g.bar([c, t, o], [c - d * h * 0.5, (v + pk) / 2 - 0.1, o], 0.035);
      }
      if (g.close && i === m - 1) for (const s of [a, b]) g.bar([s, t, o], [s, y + 0.2, O(i + 1)], 0.03);
    }
    for (const s of [a, b]) g.bar([s, t, o0 + 0.1], [s, t, o1 - 0.1], 0.06);
    g.use(LAMP);
    for (let i = 1; i < Math.max(2, m); i += bays < 3 ? 2 : 1) { const o = O(i); g.cube(c - 0.1, c + 0.1, t - 0.1, t - 0.03, o - 0.25, o + 0.25, 0); }
  }, (g) => { for (const [s, gy, o] of posts) g.solid(s - 0.06, s + 0.06, gy - 0.3, y, o - 0.06, o + 0.06); });
}

function parapet(g: Brush, s: number, o: number, len: number, side: (d: number) => number) {
  const end = len - 0.8, y0 = side(0) + 0.55, y1 = side(end) + 0.4, lo = Math.min(side(0), side(end)) - 0.6, t = 0.13;
  if (g.col) { for (let i = 0; i < 3; i++) g.solid(s - t, s + t, lo, y0 + ((y1 - y0) * (i + 0.5)) / 3, o + (end * i) / 3, o + (end * (i + 1)) / 3); return; }
  g.use(CONC).cheek([[o, lo], [o + end, lo], [o + end, y1 - 0.25], [o + end - 0.5, y1], [o, y0]], s - t, s + t);
  if (!g.close) return;
  g.use(CONC, 0.78);
  for (let d = 2.4; d < end - 0.6; d += 2.4) for (const e of [-1, 1]) {
    const x = s + e * (t + 0.005), y = y0 + ((y1 - y0) * d) / (end - 0.5);
    g.quad([x, lo, o + d, x, lo, o + d + 0.02, x, y, o + d + 0.02, x, y, o + d], e, 0, 0);
  }
  g.use(CONC, 0.9);
  for (const e of [-1, 1]) { const x = s + e * (t + 0.004); g.quad([x, y0 - 0.3, o, x, y1 - 0.3, o + end - 0.5, x, y1, o + end - 0.5, x, y0, o], e, 0, 0, 1, 0.8); }
}

interface Ramp { to: P2; len: number; half: number; depth: number; land: number }

function garage(k: SiteKit, w: KitWall, r: Ramp, door: Surf, text: string, inward: boolean) {
  if (k.lod > 1) return;
  const { s: c, o } = w.locate(r.to[0], r.to[1]);
  const side = (d: number) => (grade(k, w, c - r.half - 0.8, o + d) + grade(k, w, c + r.half + 0.8, o + d)) / 2;
  const top = side(0), inside = grade(k, w, c, o + 0.6), fl = inside < top - 1 ? inside : top - r.depth, head = side(r.len);
  const F = (d: number) => (d <= r.land ? fl : fl + ((head - fl) * (d - r.land)) / (r.len - r.land));
  const hw = r.half - 0.3, hd = Math.min(fl + 2.1, top - 0.4), at = 3.4, bar = o + at, e = r.half + 0.13;
  const rim = side(0) + 0.55 + ((side(r.len - 0.8) + 0.4 - side(0) - 0.55) * at) / (r.len - 1.3), by = rim + 0.05, gantry = by + 0.55;
  part(w, [c - e, c + e, fl, Math.max(top + 1.5, gantry + 0.2), o, o + r.len], OVER, (g) => {
    if (!g.hi) g.use(door).front(c - hw, c + hw, fl - 0.1, hd, o + 0.03);
    g.use(CONC, 0.92).block(c - r.half, c + r.half, hd, hd + 0.22, o, o + 0.16, 0, 0.95, T | B);
    if (!inward) g.use(WHITE).front(c - 0.55, c + 0.55, hd + 0.02, hd + 0.2, o + 0.17);
    if (g.hi) {
      if (inward) {
        g.use(PAINT);
        const A = (x: number, t: number): P3 => { const d = r.len - 3.2 - t; return [c + x, F(d) + 0.04, o + d]; };
        g.face([A(-0.18, -0.9), A(0.18, -0.9), A(0.18, 0.1), A(-0.18, 0.1)], [0, 1, 0]);
        g.face([A(-0.6, 0.1), A(0.6, 0.1), A(0, 0.9)], [0, 1, 0]);
      }
    }
    if (!inward) return;
    for (const d of [-1, 1]) parapet(g, c + d * (r.half + 0.13), o, r.len, side);
    g.use(PALE);
    g.cube(c - e - 0.05, c + e + 0.05, gantry, gantry + 0.1, bar - 0.05, bar + 0.05, 0);
    for (const s of [c - e, c + e]) g.cube(s - 0.05, s + 0.05, rim - 0.2, gantry, bar - 0.05, bar + 0.05, 0, L | R);
    g.cube(c - r.half + 0.12, c + r.half - 0.12, by - 0.1, by + 0.1, bar - 0.08, bar + 0.08, 0.03);
    g.use(IRON);
    for (const s of [c - 1.1, c + 1.1]) g.bar([s, by + 0.1, bar], [s, gantry, bar], 0.025);
    if (g.hi) {
      const x = c + r.half - 0.02, d = r.len - 3.4, y = side(d) - 0.3;
      g.use(WHITE).cube(x - 0.01, x + 0.03, y, y + 0.6, o + d - 0.23, o + d + 0.23, 0, L | T | B);
      g.use(sf(0x2a3f8f));
      for (const [h0, h1, w] of [[0.44, 0.54, 0.18], [0.32, 0.41, 0.18], [0.2, 0.24, 0.14], [0.08, 0.13, 0.16]]) g.quad([x - 0.015, y + h0, o + d - w, x - 0.015, y + h0, o + d + w, x - 0.015, y + h1, o + d + w, x - 0.015, y + h1, o + d - w], -1, 0, 0);
      wallPack(g, c, Math.min(top - 0.2, hd + 0.42), o);
    }
  }, inward ? (g) => { for (const d of [-1, 1]) parapet(g, c + d * (r.half + 0.13), o, r.len, side); for (const s of [c - e, c + e]) g.solid(s - 0.06, s + 0.06, rim - 0.2, gantry, bar - 0.06, bar + 0.06); } : undefined);
  if (k.lod === 0) Garage.garageDoor(w, c, { kind: 'ribbed', width: 2 * hw, h: hd - fl, y: fl, o: o + 0.01, surf: door, frame: IRON, windows: false, over: true });
  if (!k.close) return;
  if (inward) Signs.lettering(w, text, c, by, { style: 'flat', face: 'sans', color: 0x1f6b4a, on: PALE, h: 0.12, w: 2 * r.half - 0.5, track: 0.08, o: bar + 0.08 });
  else Signs.lettering(w, text, c, hd + 0.11, { style: 'flat', face: 'bold', color: 0xb3261e, on: WHITE, h: 0.11, w: 1.0, o: o + 0.17 });
}

function rail(w: KitWall, a: P2, b: P2, y: number, H = 1.15) {
  if (w.kit.lod === 0) { craft.guard(w, [[a[0], y, a[1]], [b[0], y, b[1]]], { kind: 'picket', h: H, pitch: 2.6, gap: 0.18, rise: 0.06, surf: IRON, over: true }); return; }
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ts = (b[0] - a[0]) / len, to = (b[1] - a[1]) / len, ns = -to, no = ts;
  const A = (t: number, h: number): P3 => [a[0] + ts * t, y + h, a[1] + to * t];
  const both = (g: Brush, h0: number, h1: number) => { const p = [A(0, h0), A(len, h0), A(len, h1), A(0, h1)]; g.face(p, [ns, 0, no]); g.face(p, [-ns, 0, -no]); };
  const post = (g: Brush, t: number, h0: number, wd: number) => { const p = A(t, 0); g.strip(p[0], y + h0, y + H, p[2], wd, ns, no); };
  part(w, [Math.min(a[0], b[0]), Math.max(a[0], b[0]), y, y + H, Math.min(a[1], b[1]), Math.max(a[1], b[1])], OVER, (g) => {
    g.use(IRON);
    const bays = Math.max(1, Math.round(len / 9));
    both(g, H - 0.08, H);
    for (let j = 0; j <= bays; j++) post(g, (j * len) / bays, 0, 0.08);
  }, (g) => both(g, 0, H));
}

function deck(g: Brush, a: number, b: number, o0: number, o1: number, top: number, foot: number, back = false) {
  if (g.col) {
    g.ramp(a, b, top, top, o0, o1);
    g.face([[a, foot, o1], [b, foot, o1], [b, top, o1], [a, top, o1]], [0, 0, 1]);
    for (const [s, d] of [[a, -1], [b, 1]]) g.face([[s, foot, o0], [s, foot, o1], [s, top, o1], [s, top, o0]], [d, 0, 0]);
    return;
  }
  g.use(CONC).block(a, b, foot, top, o0, o1, 0, 1, L | R, 0.92);
  if (back) g.quad([a, foot, o0, b, foot, o0, b, top, o0, a, top, o0], 0, 0, -1, 0.8);
  if (g.close) worn(g, CONC, [a, o1 + 0.004], [b, o1 + 0.004], top - 1.4, top, 0, 1, { top: 0.14, foot: 0.14, rise: 0.5, step: 1 });
  paving(g, PAVE, a, b, o0, o1, top, 2);
}

function cuts(g: Brush, a: number, b: number, o0: number, o1: number, y: number, step: number) {
  if (!g.close) return;
  g.use(CONC, 0.9);
  const n = Math.round((o1 - o0) / step), m = Math.round((b - a) / step);
  for (let i = 1; i < n; i++) { const o = o0 + ((o1 - o0) * i) / n; g.quad([a, y + 0.006, o, b, y + 0.006, o, b, y + 0.006, o + 0.015, a, y + 0.006, o + 0.015], 0, 1, 0); }
  for (let i = 1; i < m; i++) { const s = a + ((b - a) * i) / m; g.quad([s, y + 0.008, o0, s + 0.015, y + 0.008, o0, s + 0.015, y + 0.008, o1, s, y + 0.008, o1], 0, 1, 0); }
}

function bed(g: Brush, a: number, b: number, o0: number, o1: number, y: number, h = BED) {
  if (g.col) { g.solid(a, b, y - 0.4, y + h, o0, o1); return; }
  if (g.lod > 1) return;
  g.use(CONC).cube(a, b, y - 0.4, y + h, o0, o1, 0.015, L | R | T);
  g.use(MULCH).face([[a + 0.1, y + h + 0.006, o0 + 0.1], [b - 0.1, y + h + 0.006, o0 + 0.1], [b - 0.1, y + h + 0.006, o1 - 0.1], [a + 0.1, y + h + 0.006, o1 - 0.1]], [0, 1, 0]);
}

function cheek(g: Brush, a: number, b: number, o0: number, o1: number, y0: number, y1: number, foot: number) {
  if (g.col) { g.solid(a, b, foot, Math.max(y0, y1), o0, o1); return; }
  g.use(CONC);
  g.quad([a, y0, o0, b, y0, o0, b, y1, o1, a, y1, o1], 0, 1, 0);
  g.front(a, b, foot, y1, o1, 0.92);
  for (const [x, e] of [[a, -1], [b, 1]]) g.quad([x, foot, o0, x, foot, o1, x, y1, o1, x, y0, o0], e, 0, 0, 0.92);
  if (!g.close) return;
  g.use(CONC, 0.93);
  for (const [x, e] of [[a - 0.004, -1], [b + 0.004, 1]]) g.quad([x, y0 - 0.35, o0, x, y1 - 0.35, o1, x, y1, o1, x, y0, o0], e, 0, 0, 1, 0.85);
}

function planter(g: Brush, a: number, b: number, o0: number, o1: number, top: number, low: number, foot: number) {
  const t = 0.24, hi = top + 0.5, end = top + 0.3, soil = low + 0.45, c = (a + b) / 2, o = o0 + 1.1;
  if (g.col) { g.solid(a, b, foot, hi, o0, o1); return; }
  if (g.lod > 1) { g.use(CONC).block(a, b, foot, end, o0, o1, 0, 1, L | R | T); return; }
  cheek(g, a, a + t, o0, o1, hi, end, foot);
  cheek(g, b - t, b, o0, o1, hi, end, foot);
  g.use(CONC);
  g.cube(a + t, b - t, foot, hi, o0, o0 + t, 0, T);
  g.cube(a + t, b - t, foot, soil + 0.12, o1 - t, o1, 0.015, T);
  g.use(GRAVEL).face([[a + t, soil, o0 + t], [b - t, soil, o0 + t], [b - t, soil, o1 - t], [a + t, soil, o1 - t]], [0, 1, 0], 0.9);
  const y = top + 3.2;
  g.use(IRON).cube(c - 0.065, c + 0.065, soil - 0.1, y, o - 0.065, o + 0.065, 0, L | R | T);
  g.cube(c - 0.08, c + 0.08, y, y + 0.28, o - 0.08, o + 0.08, 0, L | R | T);
  for (const d of [-1, 1]) g.bar([c + d * 0.06, y + 0.2, o], [c + d * 0.3, y + 0.72, o], 0.035);
  g.lathe(c, o, g.hi ? [[0.3, y + 0.7], [0.36, y + 0.74], [0.4, y + 0.98], [0.36, y + 1.03], [0, y + 1.05]] : [[0.32, y + 0.7], [0.4, y + 1.0], [0, y + 1.05]], 16);
  g.use(LAMP).lathe(c, o, [[0, y + 0.68], [0.31, y + 0.71]], 16);
  if (!g.hi) return;
  for (const d of [-1, 1]) {
    const x = c + d * 0.3, q = o + 0.25;
    g.use(IRON).cube(x - 0.09, x + 0.09, soil, soil + 0.16, q - 0.09, q + 0.09, 0.01, L | R | T);
    g.use(LAMP).face([[x - 0.06, soil + 0.165, q - 0.06], [x + 0.06, soil + 0.165, q - 0.06], [x + 0.06, soil + 0.165, q + 0.06], [x - 0.06, soil + 0.165, q + 0.06]], [0, 1, 0]);
  }
  if (g.close) { g.use(STEEL); for (const v of [0.7, 1.0]) g.front(c - 0.025, c + 0.025, soil + v, soil + v + 0.05, o + 0.07); }
}

function gate(g: Brush, a: number, b: number, o: number, y: number) {
  const H = 2.05, p = a + 0.3, q = b - 0.3;
  if (g.col) { g.solid(a, p, y, y + H, o - 0.05, o + 0.05); g.solid(q, b, y, y + H, o - 0.05, o + 0.05); return; }
  g.use(IRON);
  const post = (s: number, y0: number, y1: number, w: number) => { if (g.hi) g.cube(s - w, s + w, y0, y1, o - w, o + w, 0, L | R); else g.strip(s, y0, y1, o, w * 2, 0, 1); };
  const bar = (s0: number, s1: number, v: number, w: number) => {
    if (g.hi) g.cube(s0, s1, v - w, v + w, o - w, o + w, 0, T | B);
    else { g.front(s0, s1, v - w, v + w, o); g.quad([s0, v - w, o, s1, v - w, o, s1, v + w, o, s0, v + w, o], 0, 0, -1); }
  };
  if (g.lod > 1) return;
  for (const s of g.hi ? [a, p, q, b] : [p, q]) post(s, y, y + H + 0.2, 0.04);
  bar(a, b, y + H + 0.16, 0.045);
  bar(p, q, y + 0.12, 0.025); bar(p, q, y + H, 0.025); bar(p, q, y + H - 0.3, 0.02);
  if (g.hi) for (const [s0, s1] of [[a, p], [q, b]]) { bar(s0, s1, y + 0.12, 0.02); bar(s0, s1, y + H, 0.02); g.strip((s0 + s1) / 2, y + 0.12, y + H, o, 0.025, 0, 1); }
  const n = g.hi ? 9 : 5;
  for (let i = 1; i < n; i++) g.strip(p + ((q - p) * i) / n, y + 0.12, y + H, o, g.hi ? 0.024 : 0.04, 0, 1);
  if (g.hi) { g.use(STEEL).cube(q - 0.14, q - 0.04, y + 0.98, y + 1.1, o - 0.05, o + 0.05, 0); g.use(IRON).cube(b - 0.2, b - 0.08, y + 1.05, y + 1.25, o, o + 0.08, 0); }
}

function flight(g: Brush, a: number, b: number, o0: number, top: number, low: number, n: number, t: number) {
  const r = (top - low) / n;
  if (g.col) { g.ramp(a, b, top, top, o0, o0 + t / 2); g.ramp(a, b, top, low, o0 + t / 2, o0 + (n + 0.5) * t); return; }
  g.use(CONC, 1.04);
  if (!g.hi) { g.ramp(a, b, top, low, o0, o0 + n * t); return; }
  for (let i = 0; i < n; i++) {
    const y = top - i * r, p = o0 + i * t, q = p + t;
    g.use(CONC, 1.06).quad([a, y, p, b, y, p, b, y, q + 0.02, a, y, q + 0.02], 0, 1, 0);
    g.use(CONC, 0.95).front(a, b, i === n - 1 ? low - 0.3 : y - r, y, q, 0.7, 0.95);
    if (g.close) g.use(CONC, 1.08).block(a, b, y - 0.035, y, q, q + 0.025, 0, 1, B);
  }
}

function bike(g: Brush, s: number, y: number, o: number, paint: Surf, dir: number) {
  const R = 0.33, P = (u: number, v: number, d = 0): P3 => [s + dir * u, y + v, o + d];
  const ring = (u: number, r: number, t: number, n: number) => {
    const path: P3[] = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2832; path.push(P(u + Math.cos(a) * r, R + Math.sin(a) * r)); }
    g.tube(path, t, 3, false);
  };
  const rear = -0.52, front = 0.52;
  for (const u of [rear, front]) {
    g.use(TYRE); ring(u, R - 0.02, 0.022, 14);
    g.use(STEEL); ring(u, R - 0.05, 0.01, 10);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 3.1416, du = Math.cos(a) * (R - 0.05), dv = Math.sin(a) * (R - 0.05);
      for (const e of [-1, 1]) g.face([P(u - du - dv * 0.012, R - dv + du * 0.012), P(u + du - dv * 0.012, R + dv + du * 0.012), P(u + du + dv * 0.012, R + dv - du * 0.012), P(u - du + dv * 0.012, R - dv - du * 0.012)], [0, 0, e]);
    }
  }
  const bb = P(-0.06, 0.29), seat = P(-0.22, 0.82), h0 = P(0.36, 0.7), h1 = P(0.32, 0.86);
  g.use(paint);
  for (const [p, q, r] of [[bb, seat, 0.02], [seat, h1, 0.019], [bb, h0, 0.024], [h0, h1, 0.026]] as [P3, P3, number][]) g.tube([p, q], r, 6, false);
  for (const d of [-0.05, 0.05]) {
    g.tube([bb, P(rear, R, d)], 0.012, 4, false);
    g.tube([P(-0.21, 0.78), P(rear, R, d)], 0.011, 4, false);
    g.tube([P(0.36, 0.7, d * 0.6), P(front, R, d)], 0.014, 4, false);
  }
  g.use(STEEL);
  g.tube([seat, P(-0.26, 0.95)], 0.014, 5, false);
  g.tube([h1, P(0.3, 0.95), P(0.38, 0.98)], 0.016, 5, false);
  g.tube([P(0.38, 0.98, -0.28), P(0.38, 0.98, 0.28)], 0.013, 5);
  g.use(TYRE);
  g.bar(P(-0.4, 0.97), P(-0.14, 0.97), 0.13, 0.05, 1, true);
  for (const d of [-1, 1]) g.tube([P(0.38, 0.98, d * 0.18), P(0.38, 0.98, d * 0.29)], 0.019, 5);
  g.bar(P(-0.06, 0.29, 0.07), P(0.06, 0.18, 0.07), 0.02, 0.03);
  g.bar(P(0.06, 0.18, 0.07), P(0.06, 0.18, 0.17), 0.08, 0.02, 1, true);
  g.bar(P(-0.06, 0.29, -0.07), P(-0.18, 0.4, -0.07), 0.02, 0.03);
  g.bar(P(-0.18, 0.4, -0.07), P(-0.18, 0.4, -0.17), 0.08, 0.02, 1, true);
}

export function southGrounds(k: SiteKit, w: KitWall) {
  const S = (x: number) => w.locate(x, -209.4).s, O = (z: number) => z + 209.4;
  const c = S(-330.75), door = S(-331), a = S(-338.6), b = S(-322.0), edge = O(-196.9), land = O(-193.4);
  const top = TERRACE, foot = -1, hw = 1.2;
  const e0 = c - 0.75, e1 = c + 0.75, p0 = e0 - 1.5, w0 = p0 - 1.25, t = 0.25;
  const low = grade(k, w, c, land + 2.6), rise = top - low, tread = 0.34, n = Math.max(1, Math.ceil(rise / 0.17 - 1e-6)), run = n * tread, end = land + run + 0.35;
  const wall = top + 0.5;
  const body = (g: Brush) => {
    deck(g, a, b, 0, edge, top, foot);
    deck(g, w0, c + hw, edge, land, top, foot);
    const ap = S(-341.2), ay = (o: number) => Math.min(top, grade(k, w, ap, o)) - 0.08;
    if (!g.col) g.use(PAVE);
    for (const [p, q] of [[0, 3], [3, 6]]) g.face([[a, top, p], [a, top, q], [ap, ay(q), q], [ap, ay(p), p]], [0, 1, 0]);
    if (!g.col) g.use(CONC);
    g.face([[a, foot, 6], [ap, foot, 6], [ap, ay(6), 6], [a, top, 6]], [0, 0, 1], 0.9);
    if (!g.col) cuts(g, a, b, 0, edge, top, 3);
    for (const [x0, x1, z0, z1] of BEDS) bed(g, S(x0), S(x1), O(z0), O(z1), top);
    flight(g, w0, p0, land, top, low, n, tread);
    flight(g, e0, e1, land, top, low, n, tread);
    planter(g, p0, e0, land, end, top, low, foot);
    if (g.col || g.lod < 2) { cheek(g, w0 - t, w0, edge, land, wall, wall, foot); cheek(g, c + hw, c + hw + t, edge, land, wall, wall, foot); }
    if (g.col) g.solid(e1, c + hw + t, foot, wall, land, land + t); else g.use(CONC).cube(e1, c + hw + t, foot, wall, land, land + t, 0, g.lod > 1 ? T : L | R | T);
    for (const [p, q] of [[w0 - t, w0], [e1, e1 + t]]) cheek(g, p, q, land, end, wall, top + 0.25, foot);
    gate(g, c - hw + 0.12, c + hw - 0.12, land - 0.5, top);
    if (!g.col && g.close) {
      bike(g, S(-324.3), top, O(-201.75), sf(0x8a2f2a, SURF.metal), 1);
      bike(g, S(-324.2), top, O(-200.85), sf(0x2f5d7a, SURF.metal), -1);
    }
  };
  part(w, [S(-341.2), b, foot, top + 5, 0, end], OVER, body, body);
  w.castLight(door, top + 2.1, 3.6, { color: 0xffd29a, intensity: 3, range: 14 });
  w.castLight((p0 + e0) / 2, top + 3.0, land + 3.6, { color: 0xffd29a, intensity: 4, range: 18 });
  garage(k, w, { to: [RAMP, -196.6], len: 11.6, half: 1.55, depth: 2.7, land: 1.5 }, sf(0xdcdcd6), 'ENTRANCE ONLY  CLEARANCE 6\'-8"', true);
  canopy(k, w, c, O(-199.4), land, hw, top, top);
  if (k.lod > 1) return;
  if (k.lod === 0) for (const [s, d] of [[w0 + 0.08, 1], [e1 - 0.08, -1]]) craft.handrail(w, [[s, top, land + 0.1], [s, low + 0.15, land + run - 0.2]], { h: 0.85, r: 0.03, wall: d * 0.08, surf: STEEL, over: true });
  const H = 1.5, f = edge - 0.12, cl = c - hw + 0.12, cr = c + hw - 0.12;
  rail(w, [a + 0.12, f], [w0 - t / 2, f], top, H);
  rail(w, [w0 - t / 2, f], [w0 - t / 2, land], wall, H - 0.5);
  rail(w, [p0 + 0.1, land + 0.12], [cl, land - 0.12], wall, H - 0.5);
  rail(w, [cr, f], [b - 0.12, f], top, H);
  rail(w, [a + 0.12, O(-203.4)], [a + 0.12, f], top, H);
  rail(w, [b - 0.12, O(-209.2)], [b - 0.12, f], top, H);
  rail(w, [cr, f], [cr, land - 0.12], top, H);
}

export function westGrounds(k: SiteKit, w: KitWall) {
  const S = (z: number) => w.locate(-378.3, z).s, O = (x: number) => -378.3 - x;
  const c = S(-220.6), h = 1.8, a = c - h, b = c + h, o0 = O(-381.5), o1 = O(-396.5);
  const edge = O(-391.3), n = S(-223.8), sth = S(-208.6);
  let top = -9;
  for (const s of [n, c, sth]) for (const o of [0.5, 6, edge]) top = Math.max(top, grade(k, w, s, o));
  top += 0.04;
  const low = grade(k, w, c, o1 + 3), foot = low - 1.5;
  const q = S(-204.6), Z = { q, y: Math.min(top, Math.min(grade(k, w, q, 0.5), grade(k, w, q, edge)) - 0.05) };
  const slabs: [number, number, number, number][] = [[n, sth, 0, edge], [a, b, edge, o1]];
  const blend = (g: Brush, s: number, m: { q: number; y: number }) => g.face([[s, top, 0], [s, top, edge], [m.q, m.y, edge], [m.q, m.y, 0]], [0, 1, 0]);
  part(w, [n, Z.q, foot, top, 0, o1], OVER, (g) => {
    for (const [p, r, u, v] of slabs) { g.use(CONC).cube(p, r, foot, top, u, v, 0, L | R); paving(g, PAVE, p, r, u, v, top, 3.5); }
    g.use(PAVE);
    blend(g, sth, Z);
    g.use(CONC).face([[sth, foot, edge], [Z.q, foot, edge], [Z.q, Z.y, edge], [sth, top, edge]], [0, 0, 1], 0.9);
    cuts(g, n, sth, 0, edge, top, 3.5);
  }, (g) => {
    for (const [p, r, u, v] of slabs) {
      g.ramp(p, r, top, top, u, v);
      g.face([[p, foot, v], [r, foot, v], [r, top, v], [p, top, v]], [0, 0, 1]);
      for (const [s, d] of [[p, -1], [r, 1]]) g.face([[s, foot, u], [s, foot, v], [s, top, v], [s, top, u]], [d, 0, 0]);
    }
    blend(g, sth, Z);
    g.face([[sth, foot, edge], [Z.q, foot, edge], [Z.q, Z.y, edge], [sth, top, edge]], [0, 0, 1]);
  });
  garage(k, w, { to: [-391.5, -214.4], len: 11.5, half: 1.9, depth: 2.6, land: 1.5 }, sf(0x74777a), 'EXIT ONLY', false);
  canopy(k, w, c, o0, o1, h, top, top);
  if (k.lod > 1) return;
  P.steps(w, a + 0.3, b - 0.3, top, low, { landing: 0, tread: 0.34, o: o1, rails: 'both', railSurf: IRON, surf: CONC });
  for (const s of [a + 0.12, b - 0.12]) P.railing(w, [[s, top, edge], [s, top, o1 - 0.12]], { kind: 'wood', h: 1.0, pitch: 1.9, surf: WOOD, over: true });
  rail(w, [b, edge - 0.12], [sth, edge - 0.12], top);
  rail(w, [n + 0.12, 0.3], [n + 0.12, edge - 0.12], top);
  rail(w, [n + 0.12, edge - 0.12], [a, edge - 0.12], top);
  part(w, [b, sth, foot, top, edge, edge + 0.2], OVER, (g) => {
    for (const d of [-1.3, 1.3]) {
      const s = S(-214.4) + d, y = top - 0.28;
      wallPack(g, s, y, edge);
    }
  });
}

export function northWalk(w: KitWall) {
  const top = -0.02, foot = -3.5, mid = w.locate(-343.6, -240.2).s;
  const slabs = [[0, mid, 2.1], [mid, w.length, 3.6]];
  const body = (g: Brush) => {
    for (const [a, b, d] of slabs) {
      if (g.col) { g.ramp(a, b, top, top, 0, d); g.front(a, b, foot, top, d); continue; }
      g.use(CONC).block(a, b, foot, top, 0, d, 0, 1, L | R, 0.92);
      paving(g, PAVE, a, b, 0, d, top, 4);
      cuts(g, a, b, 0, d, top, 3.6);
    }
    if (g.col) for (const [s, d, e] of [[0, 2.1, -1], [mid, 3.6, -1], [w.length, 3.6, 1]]) g.face([[s, foot, 0], [s, foot, d], [s, top, d], [s, top, 0]], [e, 0, 0]);
  };
  part(w, [0, w.length, foot, top, 0, 3.6], OVER, body, body);
}
