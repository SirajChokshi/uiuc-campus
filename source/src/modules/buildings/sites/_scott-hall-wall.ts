import { MODE, ROOM, type Win } from './_api.ts';
import { ALL, BAY, BOT, L, MAT, PITCH, R, TOP, WIN, hash, tone, type Draw } from './_scott-hall-kit.ts';

const PANE = 512, PAINTED = 1024;
const GLASS = 0x3a434a, DEPTH = 0.1, POST = 0.12, TRANSOM = 0.54;
const STRETCH = 1.6276 / 24 / (BAY / 20);

export interface Glazing { id: number; bay: number; w: number; h: number; sill: number }

export function glazing(d: Draw, key: string, o: { bay?: number; w?: number; h?: number; sill?: number; pitch?: number; room?: number; lit?: number; cols?: number; rows?: number; modelled?: boolean; recess?: number }): Glazing {
  const bay = o.bay ?? BAY, w = o.w ?? bay - POST, h = o.h ?? WIN, sill = o.sill ?? 0.85, near = d.q >= 2 && o.modelled !== false;
  const win: Win = {
    mode: MODE.punched, floorH: o.pitch ?? PITCH, w, h, sill, recess: o.recess ?? DEPTH, cols: o.cols ?? 4, rows: o.rows ?? 1,
    trim: MAT.frame.c, trimBits: d.q === 0 ? 0 : near ? PANE : PANE | PAINTED, frame: MAT.frame.c, frameW: 0.05,
    seed: 41, lit: o.lit ?? 0.55, room: o.room ?? ROOM.home, band: 0, glass: GLASS, group: 1, shutter: 0, accent: 0, base: d.y0,
  };
  return { id: d.id(`${key}|${win.trimBits}`, win), bay, w, h, sill };
}

export function sheet(d: Draw, g: Glazing, s0: number, n: number, y: number, row: number, o: number, shift = 0, ao = 1) {
  const inset = (g.bay - g.w) / 2;
  d.glass(g.id, g.bay, s0 + inset, s0 + n * g.bay - inset, y, y + g.h, o, s0 - shift * g.bay, y - g.sill - row * PITCH, ao);
}

export function spandrel(d: Draw, s0: number, s1: number, y0: number, y1: number) {
  const m = d.m, p = d.p, Y0 = d.y0 + y0, Y1 = d.y0 + y1;
  if (d.q < 3) {
    d.use(d.q ? MAT.ribs : MAT.spandrel);
    const u0 = s0 * STRETCH, u1 = s1 * STRETCH;
    m.q(p.v(s0, Y0, 0, 0, 0, 1, 1, u0, Y0), p.v(s1, Y0, 0, 0, 0, 1, 1, u1, Y0), p.v(s1, Y1, 0, 0, 0, 1, 0.9, u1, Y1), p.v(s0, Y1, 0, 0, 0, 1, 0.9, u0, Y1));
    return;
  }
  d.use(MAT.spandrel);
  const n = Math.round((s1 - s0) / (BAY / 20)), w = (s1 - s0) / n, deep = 0.02;
  p.front(s0, s1, Y0, Y1, 0, 0.85, 0.78);
  const strip = (a: number, oa: number, c: number, oc: number, lean: number, ao: number) => {
    const l = Math.hypot(lean, 1), ns = lean / l, no = 1 / l;
    m.q(p.v(a, Y0, oa, ns, 0, no, ao), p.v(c, Y0, oc, ns, 0, no, ao), p.v(c, Y1, oc, ns, 0, no, ao * 0.92), p.v(a, Y1, oa, ns, 0, no, ao * 0.92));
  };
  for (let i = 0; i < n; i++) {
    const a = s0 + (i + 0.5) * w;
    strip(a - 0.052, 0, a - 0.025, deep, -0.9, 0.9);
    strip(a - 0.025, deep, a + 0.025, deep, 0, 1);
    strip(a + 0.025, deep, a + 0.052, 0, 0.9, 0.9);
  }
}

function cooler(d: Draw, s: number, y: number, g: number) {
  const hw = 0.28, y0 = y + 0.05, y1 = y0 + 0.35, out = g + 0.42;
  if (d.q === 1) { d.use(MAT.ac).box(s - hw, s + hw, y0, y1, 0, out, L | R | BOT); return; }
  d.use(MAT.ac).box(s - hw, s + hw, y0, y1, g, out, ALL);
  d.use(MAT.grille).face(s - hw + 0.04, s + hw - 0.04, y0 + 0.04, y1 - 0.04, out + 0.006);
  if (d.q === 3) {
    d.quad([s - hw - 0.004, y0 + 0.06, g + 0.16, s - hw - 0.004, y1 - 0.06, g + 0.16, s - hw - 0.004, y1 - 0.06, out - 0.08, s - hw - 0.004, y0 + 0.06, out - 0.08], -1, 0, 0);
    d.quad([s + hw + 0.004, y0 + 0.06, g + 0.16, s + hw + 0.004, y1 - 0.06, g + 0.16, s + hw + 0.004, y1 - 0.06, out - 0.08, s + hw + 0.004, y0 + 0.06, out - 0.08], 1, 0, 0);
  }
}

export function ribbon(d: Draw, g: Glazing, s0: number, n: number, y: number, row: number, shift: number, ac: (i: number) => number, o = 0, pier: [number, number] = [0, 0]) {
  const s1 = s0 + n * BAY, y1 = y + g.h, back = o - DEPTH, f = back + 0.05;
  if (d.q === 0) { d.glass(g.id, g.bay, s0, s1, y, y1, o + 0.02, s0 - shift * BAY, y - g.sill - row * PITCH); return; }
  if (d.q === 1) {
    d.glass(g.id, g.bay, s0, s1, y, y1, o, s0 - shift * BAY, y - g.sill - row * PITCH);
    d.use(MAT.frame).rail(y + TRANSOM, 0.07, s0, s1, o + 0.03, o);
    for (let i = 0; i < n; i++) { const k = ac(i); if (k) cooler(d, s0 + i * BAY + POST / 2 + g.w * (k > 0 ? 0.61 : 0.39), y, back); }
    return;
  }
  sheet(d, g, s0, n, y, row, back, shift);
  d.use(MAT.frame);
  const l = s0 + pier[0], r = s1 - pier[1];
  d.reveal(l, r, y, y1, o, f, TOP | BOT | L | R);
  d.frame(l, r, y, y1, 0.05, f, back, TOP | BOT);
  d.rail(y + TRANSOM, 0.056, l, r, f - 0.008, back);
  for (let i = 0; i <= n; i++) d.post(Math.min(r - POST / 2, Math.max(l + POST / 2, s0 + i * BAY)), POST, y, y1, o - 0.01, back);
  for (let i = 0; i < n; i++) {
    const a = s0 + i * BAY + POST / 2, X = (t: number) => a + g.w * t, t = y + TRANSOM;
    d.post(X(0.28), 0.055, y, y1, f, back); d.post(X(0.72), 0.055, y, y1, f, back);
    d.post(X(0.14), 0.04, t, y1, f - 0.015, back); d.post(X(0.86), 0.04, t, y1, f - 0.015, back);
    d.post(X(0.5), 0.04, y, t, f - 0.015, back);
    const k = ac(i);
    if (d.q === 3) {
      const sash = (u: number, v: number, lo: number, hi: number) => p.frame(X(u) + 0.022, X(v) - 0.022, d.y0 + lo, d.y0 + hi, 0.03, back + 0.02, back, 0.92, ALL, 0.03, false), p = d.p;
      sash(0.14, 0.28, t + 0.028, y1 - 0.05); sash(0.72, 0.86, t + 0.028, y1 - 0.05);
      if (k) sash(k > 0 ? 0.28 : 0.5, k > 0 ? 0.5 : 0.72, y + 0.05, t - 0.028);
    }
    if (k) {
      const [u, v] = k > 0 ? [0.5, 0.72] : [0.28, 0.5];
      d.use(tone(0xc9c8c2)).face(X(u), X(v), y, t, back + 0.01, 0.9);
      cooler(d, (X(u) + X(v)) / 2, y, back);
      d.use(MAT.frame);
    }
  }
}

export function lounge(d: Draw, g: Glazing, s0: number, n: number, y: number, shift: number) {
  const s1 = s0 + n * BAY, y1 = y + g.h, back = -DEPTH, f = back + 0.05;
  if (d.q < 2) { d.glass(g.id, g.bay, s0, s1, y, y1, d.q ? 0 : 0.02, s0 - shift * BAY, y - g.sill); return; }
  sheet(d, g, s0, n, y, 0, back, shift, 0.9);
  d.use(MAT.frame);
  d.reveal(s0, s1, y, y1, 0, f);
  d.frame(s0, s1, y, y1, 0.06, f, back, TOP | BOT, 0.08, 0.9);
  d.rail(y + 0.62, 0.06, s0, s1, f - 0.008, back, 0.9);
  for (let i = 0; i <= n; i++) d.post(s0 + Math.min(n * BAY - POST / 2, Math.max(POST / 2, i * BAY)), POST, y, y1, -0.01, back, 0.9);
  for (let i = 0; i < n; i++) for (const t of [1 / 3, 2 / 3]) d.post(s0 + i * BAY + POST / 2 + g.w * t, 0.05, y, y1, f, back, 0.9);
}

export const acSide = (seed: number, i: number) => (hash(seed, i, 7) < 0.18 ? -1 : 1);
