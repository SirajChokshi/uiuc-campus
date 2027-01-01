import { handrail as rail } from '../realism/mf-craft-rails.ts';
import { MODE, SURF, edgeAB, mixc, pt2, type Surf, type Win } from './_api.ts';
import { ALL, B, CAPPED, L, R, T, glaze, hash, host, minus, paint, spans, type Pane, type Pen, type R4 } from './_food-service-building-kit.ts';

export const TAG = 'isrd';
export const CLAD_C = 0xf0ebe0, CLAD = paint(CLAD_C, SURF.dressed), JOINT = paint(0x6a655d);
export const ALU = paint(0xc4c9cc, SURF.metal), ALU_C = 0xc4c9cc, WHITE = paint(0xe6e5e0), SOFFIT = paint(0xece9e2);
export const SPANDREL = paint(0x55626a, SURF.glass), STONE = paint(0xc3c0b8), CONC = paint(0xb3afa6, SURF.concrete);
export const IRON = paint(0x232527, SURF.metal), LAMP = paint(0xffdcae, SURF.lamp), DARK = paint(0x2b2e30);
const GLOW = paint(0xfff0d8, SURF.lamp), LAMPCASE = paint(0x8d8c88, SURF.metal);
const GLASS = 0x4a5a60, FROST = paint(0x8f9896);

const STAGGER = [[0.46], [0.7], [0.3, 0.78], [0.58], [0.4], [0.76], [0.24, 0.62], [0.52], [0.68], [0.36], [0.8], [0.5, 0.86]];
const TALL = [[0.3], [0.72], [0.45], [0.84], [0.24], [0.62], [0.38, 0.88], [0.55], [0.78], [0.34]];
const LOW = [[0.8], [0.8], [0.55], [0.8], [0.3], [0.8], [0.66]];

export interface Curtain {
  s0: number; s1: number; y0: number; y1: number; o: number;
    band?: [number, number];
  pitch?: number; holes?: R4[]; seed?: number; depth?: number; frame?: Surf; plinth?: boolean; foot?: number;
    frost?: [number, number];
    lines?: number[];
    rows?: number[];
    tall?: boolean;
    lowRows?: number[];
}

function sheet(g: Pen, win: Win, c: Curtain, lo: number, hi: number, bay: number, k: number): Pane {
  const H = hi - lo, fh = H <= 3.4 ? 3.4 : H <= 6 ? 6 : 8.6, near = g.hi;
  const id = glaze(g.k, TAG, win, { mode: near ? MODE.ribbon : MODE.curtain, floorH: fh, w: 1.0, h: fh, sill: 0, recess: 0.02, cols: 1, rows: near ? 1 : H > 3.5 ? 3 : 1, frame: c.frame?.c ?? ALU_C, frameW: 0.06, trimBits: near ? CAPPED : 0, lit: 2, seed: 41, glass: GLASS });
  return { id, bay, u: -c.s0 + ((c.seed ?? 0) % 7) * bay * 5, v: -lo + (k % 4) * fh };
}

export function curtain(g: Pen, win: Win, c: Curtain) {
  const { s0, s1, y0, y1, o } = c, holes = c.holes ?? [], fr = c.frame ?? ALU, D = c.depth ?? 0.14;
  const n = Math.max(1, Math.round((s1 - s0) / (c.pitch ?? 1.05))), bay = (s1 - s0) / n;
  const lights: [number, number][] = c.band ? [[y0, c.band[0]], [c.band[1], y1]] : [[y0, y1]];
  lights.forEach(([lo, hi], k) => {
    const P = sheet(g, win, c, lo, hi, bay, k + (c.seed ?? 0));
    for (const q of minus([s0, s1, lo, hi], holes)) g.glass(P, q[0], q[1], q[2], q[3], o);
  });
  if (c.frost) { g.use(FROST); for (const q of minus([s0, s1, c.frost[0], c.frost[1]], holes)) g.front(q[0], q[1], q[2], q[3], o + 0.015); }
  if (c.band) { g.use(SPANDREL); for (const q of minus([s0, s1, c.band[0], c.band[1]], holes)) g.front(q[0], q[1], q[2], q[3], o); }
  if (c.plinth !== false) {
    g.use(STONE);
    for (const [a, b] of spans(s0, s1, holes.filter((h) => h[2] < y0 + 0.1).map((h): [number, number] => [h[0], h[1]]))) {
      if (g.lod > 1) g.front(a, b, c.foot ?? y0 - 2, y0, o + D * 0.6);
      else {
        g.blk(a, b, c.foot ?? y0 - 2, y0, o - 0.02, o + D * 0.6, L | R | T);
        if (g.close) g.use(fr).blk(a, b, y0 - 0.02, y0 + 0.01, o, o + D * 0.6 + 0.025, T | B);
      }
      if (g.close) { g.use(JOINT); for (let t = a + bay; t < b - 0.2; t += bay) g.front(t - 0.01, t + 0.01, y0 - 1.2, y0 - 0.02, o + D * 0.6 + 0.006); }
      g.use(STONE);
    }
  }
  if (g.lod > 1) return;
  g.use(fr);
  const vert = (s: number, w: number, d: number) => {
    const cut = holes.filter((h) => s > h[0] - w / 2 && s < h[1] + w / 2).map((h): [number, number] => [h[2], h[3]]);
    for (const [a, b] of spans(y0, y1, cut)) if (g.hi) g.post(s, w, a, b, o + d, o, 1, !g.close && w < 0.09); else g.front(s - w / 2, s + w / 2, a, b, o + d * 0.5);
  };
  const lev = (y: number, a: number, b: number, w: number, d: number) => {
    const cut = holes.filter((h) => y > h[2] - w && y < h[3] + w).map((h): [number, number] => [h[0], h[1]]);
    for (const [p, q] of spans(a, b, cut)) if (g.close) g.rail(y, w, p, q, o + d, o); else g.front(p, q, y - w / 2, y + w / 2, o + d * 0.5);
  };
  for (let i = 0; i <= n; i++) {
    const s = Math.min(s1 - 0.05, Math.max(s0 + 0.05, s0 + i * bay));
    if (!g.hi && i % 3 && i < n && n > 4) continue;
    vert(s, c.tall ? 0.06 : i === 0 || i === n ? 0.1 : 0.065, D);
  }
  if (g.hi) { lev(y0 + 0.05, s0, s1, 0.1, D * 0.7); lev(y1 - 0.05, s0, s1, 0.1, D * 0.7); }
  if (c.band) { lev(c.band[0], s0, s1, 0.09, D * 0.75); lev(c.band[1], s0, s1, 0.09, D * 0.75); }
  if (!g.hi) return;
  lights.forEach(([lo, hi], k) => {
    const H = hi - lo, pat = c.tall ? TALL : H > 3.2 ? STAGGER : LOW;
    if (c.rows) { for (const y of c.rows) lev(y, s0, s1, 0.08, D * 0.7); return; }
    if (c.lowRows && !k) { for (const y of c.lowRows) lev(y, s0, s1, 0.08, D * 0.7); return; }
    if (c.frost && !k) { lev(c.frost[0], s0, s1, 0.08, D * 0.7); return; }
    if (H < 1.8) return;
    const lines = (c.lines ?? []).filter((y) => y > lo + 0.2 && y < hi - 0.2);
    for (const y of lines) lev(y, s0, s1, 0.075, D * 0.7);
    const a = lines.find((y) => y < lo + 1) ?? lo, b = lines.find((y) => y > hi - 1) ?? hi;
    for (let i = 0; i < n; i++) for (const t of pat[(i + (c.seed ?? 0) + k) % pat.length]) lev(a + t * (b - a), s0 + i * bay + 0.035, s0 + (i + 1) * bay - 0.035, 0.06, D * 0.6);
  });
  for (const h of holes) if (h[3] < y1 - 0.1 && h[0] >= s0 - 0.01 && h[1] <= s1 + 0.01) {
    g.rail(h[3] + 0.05, 0.1, h[0] - 0.08, h[1] + 0.08, o + D * 0.8, o);
    for (const s of [h[0] - 0.04, h[1] + 0.04]) if (s > s0 && s < s1) g.post(s, 0.08, Math.max(y0, h[2]), h[3], o + D * 0.8, o);
  }
}

function tone(g: Pen, s: Surf, a: number, b: number) {
  const h = hash(a, b), w = hash(b + 11, a + 3);
  return g.use({ c: mixc(s.c, w < 0.5 ? 0xc4b8a4 : 0xc0c4c6, Math.abs(w - 0.5) * 0.5), s: s.s }, 0.975 + h * 0.045);
}

export function cladding(g: Pen, win: Win, s0: number, s1: number, y0: number, y1: number, o: number, slots: R4[] = [], holes: R4[] = [], opt: { surf?: Surf; col?: number; len?: number; seed?: number; ends?: number; grid?: boolean; deep?: number; plain?: boolean; joint?: number } = {}) {
  const surf = opt.surf ?? CLAD, all = [...slots, ...holes], back = o - (opt.deep ?? 0.22);
  const ends = opt.ends ?? 0;
  if (!g.hi) {
    g.use(surf);
    for (const q of minus([s0, s1, y0, y1], g.lod > 1 ? [] : all)) g.front(q[0], q[1], q[2], q[3], o);
    for (const q of slots) slot(g, win, q, g.lod > 1 ? o + 0.03 : back, o);
    if (ends) g.use(surf).ring(s0, s1, y0, y1, o, 0, 0, false, 0.9, 0.8, ends);
    return;
  }
  const len = opt.len ?? 2.6, seed = opt.seed ?? 0;
  const J = (opt.joint ?? 0.014) * (g.close ? 1 : 1.5), face = o + 0.012;
  const foot = y0 < 0 ? Math.max(y0, Math.min(g.ground(s0, o + 0.5), g.ground(s1, o + 0.5)) - 0.4) : y0, origin = opt.grid ? y0 : 0.4;
  const marks = [s0, s1];
  for (const q of all) for (const x of [q[0], q[1]]) if (marks.every((v) => Math.abs(v - x) > 0.35) && x > s0 && x < s1) marks.push(x);
  marks.sort((p, q) => p - q);
  const xs = [s0];
  for (let j = 1; j < marks.length; j++) { const W = marks[j] - marks[j - 1], n = Math.max(1, Math.round(W / (opt.col ?? 1.0))); for (let i = 1; i <= n; i++) xs.push(marks[j - 1] + (W * i) / n); }
  const each = (f: (a: number, b: number, lo: number, hi: number, i: number, across: R4[]) => void) => {
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i], b = xs[i + 1];
      const across = all.filter((h) => h[0] < b - 0.05 && h[1] > a + 0.05);
      const stops = across.flatMap((h) => [h[2], h[3]]).filter((v) => v > foot + 0.3 && v < y1 - 0.3);
      const shift = opt.grid ? 0 : [0, 0.5, 0.25][(i + seed) % 3] * len;
      let y = y0;
      for (let k = Math.floor((foot - origin - shift) / len) + 1; ; k++) {
        let t = origin + shift + k * len;
        if (t > y1 - 0.5) t = y1;
        for (const v of stops) if (v > y + 0.05 && v < t + 0.5) t = Math.min(t, v);
        f(a, b, y, t, i, across);
        if (t >= y1) break;
        y = t;
      }
    }
  };
  if (!g.close && opt.plain) {
    g.use(surf);
    for (const q of minus([s0, s1, y0, y1], all)) g.front(q[0], q[1], q[2], q[3], o);
    g.use(JOINT);
    for (let i = 1; i + 1 < xs.length; i++) {
      const a = xs[i];
      for (const [p, q] of spans(foot, y1, all.filter((h) => h[0] < a + 0.03 && h[1] > a - 0.03).map((h): [number, number] => [h[2], h[3]]))) g.front(a - J, a + J, p, q, face);
    }
  } else {
    g.use(JOINT);
    for (const q of minus([s0, s1, y0, y1], all)) g.front(q[0], q[1], q[2], q[3], o);
    each((a, b, lo, hi, i, across) => {
      const l = i ? a + J : a, r = i + 2 < xs.length ? b - J : b, d = lo > y0 ? lo + J : lo, u = hi < y1 ? hi - J : hi;
      tone(g, surf, a + seed, lo);
      for (const q of minus([l, r, d, u], across)) {
        if (lo === y0 && y0 < 0 && q[3] > foot + 1.2) { g.front(q[0], q[1], q[2], foot + 1.0, face, 0.8, 1); g.front(q[0], q[1], foot + 1.0, q[3], face); }
        else g.front(q[0], q[1], q[2], q[3], face);
        if (g.close && !opt.plain) g.ring(q[0], q[1], q[2], q[3], face, 0, o, false, 0.85, 0.6, (lo > y0 ? B : 0) | (hi < y1 ? T : 0) | (i ? L : 0) | (r < s1 ? R : 0));
      }
    });
  }
  g.use(surf);
  if (ends) g.ring(s0, s1, y0, y1, o, 0, 0, false, 0.92, 0.8, ends);
  for (const h of holes) if (h[0] >= s0 - 0.01 && h[1] <= s1 + 0.01) g.reveal(h[0], h[1], Math.max(y0, h[2]), Math.min(y1, h[3]), o, Math.min(0, o - 0.03), L | R | T);
  for (const q of slots) slot(g, win, q, back, o);
}

function slot(g: Pen, win: Win, [a, b, lo, hi]: R4, back: number, o: number) {
  const w = Math.round((b - a) * 100) / 100, h = Math.round((hi - lo) * 100) / 100;
  const id = glaze(g.k, TAG, win, { w, h, floorH: Math.max(3.2, h + 0.6), sill: 0.3, lit: 1.0, seed: 17, frame: ALU_C, frameW: 0.07, trimBits: g.hi ? CAPPED : 0, glass: GLASS });
  g.glass({ id, bay: b - a, u: -a + Math.round(a) * (b - a), v: -lo + 0.3 }, a, b, lo, hi, back);
  if (!g.hi) return;
  g.use(CLAD, 0.95).ring(a, b, lo, hi, o + 0.005, 0, back, true, 0.95, 0.8, ALL, 0.85);
  g.use(ALU).frame(a, b, lo, hi, 0.08, back + 0.06, back, 1, ALL, 0.08, g.close);
  if (b - a > 1.5) g.post((a + b) / 2, 0.07, lo + 0.08, hi - 0.08, back + 0.06, back, 1, !g.close);
  g.blk(a - 0.03, b + 0.03, lo - 0.04, lo + 0.01, back, o + 0.03, g.close ? L | R | T | B : T);
}

export function pier(g: Pen, s: number, o0: number, o1: number, hw: number, y0: number, y1: number, lamp = true) {
  const a = s - hw, b = s + hw, top = y1 - 0.16;
  g.use(CLAD);
  if (!g.hi) { g.free(a, b, y0, y1, o0, o1, L | R); return; }
  const gr = g.ground(s, o1 + 0.3), e = g.e, J = g.close ? 0.014 : 0.02, E = 0.12, inset = 0.012;
  g.use(JOINT).free(a + inset, b - inset, y0, top, o0 + inset, o1 - inset, L | R);
  g.use(JOINT, 0.8).free(a + 0.07, b - 0.07, top, y1, o0 + 0.07, o1 - 0.07, L | R);
  g.use(CLAD, 0.9).flat(a, b, top, o0, o1);
  g.use(CLAD).free(a - 0.03, b + 0.03, y1 - 0.05, y1, o0 - 0.03, o1 + 0.03, L | R | B);
  const rows = [y0];
  for (let y = 2.2; y < top - 0.6; y += 1.95) rows.push(y);
  rows.push(top);
  const corners = [pt2(e, a, o1), pt2(e, b, o1), pt2(e, b, o0), pt2(e, a, o0)];
  for (let f = 0; f < 4; f++) {
    const side = edgeAB(corners[f], corners[(f + 1) % 4]), w = side.len;
    g.at(side);
    for (let r = 0; r + 1 < rows.length; r++) {
      const lo = r ? rows[r] + J : rows[r], hi = r + 2 < rows.length ? rows[r + 1] - J : rows[r + 1];
      tone(g, CLAD, s + f, lo);
      if (r) g.front(E + J, w - E - J, lo, hi, 0);
      else { g.front(E + J, w - E - J, lo, gr + 0.8, 0, 0.82, 1); g.front(E + J, w - E - J, gr + 0.8, hi, 0); }
      g.front(0, E - J, lo, hi, 0); g.front(w - E + J, w, lo, hi, 0);
      if (g.close && r) g.ring(E + J, w - E - J, lo, hi, 0, 0, -inset, false, 0.8, 0.6, ALL);
    }
  }
  g.at(e);
  if (lamp) slit(g, s, gr + 0.5, gr + 1.7, o1);
}

export function slit(g: Pen, s: number, lo: number, hi: number, o: number) {
  if (!g.hi) return;
  g.use(LAMPCASE).front(s - 0.065, s + 0.065, lo - 0.025, hi + 0.025, o + 0.01);
  g.use(GLOW).front(s - 0.045, s + 0.045, lo, hi, o + 0.016);
}

export function lantern(g: Pen, s: number, y: number, o: number) {
  if (!g.hi) return;
  const C = paint(0x4a4c4e, SURF.metal);
  g.use(C).blk(s - 0.07, s + 0.07, y - 0.2, y + 0.2, o, o + 0.03);
  g.blk(s - 0.08, s + 0.08, y + 0.16, y + 0.21, o, o + 0.15); g.blk(s - 0.08, s + 0.08, y - 0.21, y - 0.16, o, o + 0.15);
  g.use(GLOW).blk(s - 0.065, s + 0.065, y - 0.16, y + 0.16, o + 0.03, o + 0.135, L | R);
}

export function downlight(g: Pen, s: number, y: number, o: number) {
  if (!g.hi) return;
  if (!g.close) { g.use(LAMP).flat(s - 0.12, s + 0.12, y - 0.016, o - 0.12, o + 0.12, -1); return; }
  g.use(LAMPCASE).spot(s, y - 0.008, o, 0.16, 10);
  g.use(LAMP).spot(s, y - 0.016, o, 0.13, 10);
}

type Pt = [number, number, number];

export function bars(g: Pen, pts: Pt[], h = 0.95, pitch = 1.8) {
  if (g.lod > 1) return;
  g.use(IRON);
  const w = 0.045;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [s0, y0, o0] = pts[i], [s1, y1, o1] = pts[i + 1];
    if (!g.hi) {
      const q = [s0, y0 + h - 0.05, o0, s1, y1 + h - 0.05, o1, s1, y1 + h + 0.05, o1, s0, y0 + h + 0.05, o0];
      g.quad(q, o0 - o1, 0, s1 - s0); g.quad(q, o1 - o0, 0, s0 - s1);
      continue;
    }
    g.bar([s0, y0 + h, o0], [s1, y1 + h, o1], w);
    g.bar([s0, y0 + h / 2, o0], [s1, y1 + h / 2, o1], w * 0.7);
    const n = Math.max(1, Math.round(Math.hypot(s1 - s0, o1 - o0) / pitch));
    for (let k = i ? 1 : 0; k <= n; k++) {
      const t = k / n, s = s0 + (s1 - s0) * t, y = y0 + (y1 - y0) * t, o = o0 + (o1 - o0) * t;
      g.bar([s, y - 0.1, o], [s, y + h, o], w);
    }
  }
}

export function handrail(g: Pen, pts: Pt[], h = 0.95) {
  if (!g.close) { bars(g, pts, h); return; }
  rail(host(g), pts, { h, fill: 'mid', ends: 'loop', ext: 0.15, pitch: 1.8, surf: IRON });
}
