import { SURF, MODE, TRIM, at, edgeAB, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Win } from './_api.ts';
import type { Door, Model } from './_api.ts';
import * as K from './_city-0-kit.ts';

const plain = (c: number): Surf => ({ s: SURF.plain, c });
function quad(m: MeshBuf, e: Edge, p: [number, number, number][], ds: number, dy: number, dout: number) {
  m.faceTo(p.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
}
function flat(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  quad(m, e, [[s0, y0, o], [s1, y0, o], [s1, y1, o], [s0, y1, o]], 0, 0, 1);
}
function slab(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d);
  else flat(k.m, e, s0, s1, y0, y1, d);
}
function light(k: MassSite, e: Edge, s: number, y0: number, w: number, h: number, win: Win, casing: Surf, o = 0, cw = 0.12) {
  const s0 = s - w / 2, s1 = s + w / 2, y1 = y0 + h, pad = 0.04;
  const W: Win = { ...win, mode: MODE.punched, group: 1, w, h, sill: pad, floorH: h + 2 * pad, trimBits: win.trimBits & TRIM.rail, band: 0, lift: 0, uneven: 0, fit: 0,
    recess: 0.1, base: undefined, deep: undefined, splay: undefined, slab: undefined, seed: win.seed === k.detail.style.win.seed ? 5 : win.seed };
  const id = k.kit.id(`city|${w}|${h}|${W.frame}|${W.cols}|${W.rows}|${W.trimBits}|${W.glass}`, W);
  k.m.paint(casing);
  if (k.lod === 0) {
    k.m.ebox(e, s0 - cw, s1 + cw, y1, y1 + cw * 1.2, o, o + 0.09);
    k.m.ebox(e, s0 - cw - 0.04, s1 + cw + 0.04, y0 - 0.1, y0, o, o + 0.13);
    k.m.ebox(e, s0 - cw, s0, y0, y1, o, o + 0.07, 3);
    k.m.ebox(e, s1, s1 + cw, y0, y1, o, o + 0.07, 3);
  } else flat(k.m, e, s0 - cw, s1 + cw, y0 - cw, y1 + cw, o + 0.02);
  k.m.paint(casing, id, w + 2 * pad).wall(e, s0, s1, y0, y1, pad, pad, o + 0.04);
}

type Q = [number, number, number];
function ownSteps(model: Model) {
  for (const o of model.doors ?? []) if (o.main) {
    const e = o.wall.e, p = at(e, o.s, 0, 1);
    (model.terraces ??= []).push({ at: [p[0], p[2]], tx: e.tx, tz: e.tz, hw: 1.5, hd: 1.5 });
  }
}
const along = (e: Edge, o: Door) => { const p = at(o.wall.e, o.s, 0); return (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz; };
const mainDoor = (k: MassSite) => k.model.doors?.find((o) => o.main);

function flight(k: MassSite, e: Edge, a: number, b: number, g: number, y: number, from: number, surf: Surf) {
  const n = Math.max(1, Math.ceil((y - g) / 0.18)), r = (y - g) / n, t = 0.3, out = from + (n - 1) * t;
  if (k.col) { quad(k.m, e, [[a, y, from], [b, y, from], [b, g, out + t], [a, g, out + t]], 0, 1, 0); return out; }
  k.m.paint(surf);
  if (k.lod) {
    quad(k.m, e, [[a, y, from], [b, y, from], [b, g + r * 0.5, out + t * 0.5], [a, g + r * 0.5, out + t * 0.5]], 0, 1, 0.5);
    for (const [s, d] of [[a, -1], [b, 1]]) quad(k.m, e, [[s, g - 0.5, from], [s, y, from], [s, g + r * 0.5, out + t * 0.5], [s, g - 0.5, out + t * 0.5]], d, 0, 0);
  } else for (let i = 1; i < n; i++) k.m.ebox(e, a, b, g - 0.6, y - i * r, from + (i - 1) * t, from + i * t, 1);
  return out + t;
}
function rail(k: MassSite, e: Edge, s0: number, o0: number, s1: number, o1: number, y: number, surf: Surf, y1 = y, h = 0.9) {
  const len = Math.hypot(s1 - s0, o1 - o0);
  if (len < 0.3 || k.lod === 2) return;
  const m = k.m.paint(surf), P = (f: number, dy: number): Q => [s0 + (s1 - s0) * f, y + (y1 - y) * f + dy, o0 + (o1 - o0) * f];
  const ds = -(o1 - o0) / len, dout = (s1 - s0) / len;
  const strip = (lo: number, hi: number) => { for (const d of [1, -1]) quad(m, e, [P(0, lo), P(1, lo), P(1, hi), P(0, hi)], ds * d, 0, dout * d); };
  if (k.lod) { strip(h - 0.12, h); return; }
  m.beam(at(e, ...P(0, h)), at(e, ...P(1, h)), 0.09);
  m.beam(at(e, ...P(0, 0.14)), at(e, ...P(1, 0.14)), 0.06);
  const n = Math.max(1, Math.round(len / 0.22));
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, w = 0.025 / len;
    for (const d of [1, -1]) quad(m, e, [P(f - w, 0.14), P(f + w, 0.14), P(f + w, h), P(f - w, h)], ds * d, 0, dout * d);
  }
}
function hipRoof(k: MassSite, e: Edge, a: number, b: number, y: number, d: number, rise: number, roof: Surf, hipL = true, hipR = true) {
  const m = k.m.paint(roof), i = Math.min(1.3, (b - a) / 3), l = hipL ? a + i : a, r = hipR ? b - i : b;
  quad(m, e, [[a, y, d], [b, y, d], [r, y + rise, 0], [l, y + rise, 0]], 0, 1, 0.3);
  if (hipL) quad(m, e, [[a, y, d], [l, y + rise, 0], [a, y, 0]], -0.3, 1, 0);
  if (hipR) quad(m, e, [[b, y, d], [r, y + rise, 0], [b, y, 0]], 0.3, 1, 0);
}
function cheeks(k: MassSite, e: Edge, a: number, b: number, y: number, d: number, rise: number, surf: Surf) {
  k.m.paint(surf);
  for (const [s, g] of [[a, -1], [b, 1]]) for (const f of [1, -1]) quad(k.m, e, [[s, y, d], [s, y + rise, 0], [s, y, 0]], g * f, 0, 0);
}
function pediment(k: MassSite, e: Edge, c: number, hw: number, y: number, d: number, rise: number, roof: Surf, face: Surf, trim: Surf) {
  const m = k.m;
  m.paint(face);
  quad(m, e, [[c - hw, y, d], [c + hw, y, d], [c, y + rise, d]], 0, 0, 1);
  m.paint(roof);
  for (const g of [-1, 1]) quad(m, e, [[c + g * (hw + 0.15), y - 0.1, d + 0.15], [c, y + rise + 0.05, d + 0.15], [c, y + rise + 0.05, 0], [c + g * (hw + 0.15), y - 0.1, 0]], g, 1, 0);
  if (k.lod === 0) { m.paint(trim); for (const g of [-1, 1]) m.beam(at(e, c + g * (hw + 0.1), y - 0.1, d + 0.12), at(e, c, y + rise, d + 0.12), 0.14); }
}
function post(k: MassSite, e: Edge, s: number, o: number, y0: number, y1: number, r: number, surf: Surf) {
  k.m.paint(surf).ebox(e, s - r, s + r, y0, y1, o - r, o + r, 3);
  if (k.lod === 0 && !k.col) { k.m.ebox(e, s - r - 0.04, s + r + 0.04, y0, y0 + 0.2, o - r - 0.04, o + r + 0.04, 1); k.m.ebox(e, s - r - 0.04, s + r + 0.04, y1 - 0.15, y1, o - r - 0.04, o + r + 0.04, 2); }
}
function block(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, surf: Surf) {
  const m = k.m.paint(surf);
  if (k.lod < 2 || k.col) { m.ebox(e, s0, s1, y0, y1, o0, o1, 1); return; }
  flat(m, e, s0, s1, y0, y1, o1);
  quad(m, e, [[s0, y1, o0], [s1, y1, o0], [s1, y1, o1], [s0, y1, o1]], 0, 1, 0);
  for (const [s, d] of [[s0, -1], [s1, 1]]) quad(m, e, [[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], d, 0, 0);
}
interface Porch {
  a: number; b: number; d: number; stepsAt?: number; h?: number; rise?: number; hw?: number;
  posts: number[]; r?: number; round?: boolean;
  trim: Surf; rails?: Surf; solid?: Surf; deck?: Surf; skirt: Surf; steps?: Surf; pier?: Surf; roof?: Surf;
  gable?: [number, number, Surf]; hipL?: boolean; hipR?: boolean; open?: boolean; stairRail?: Surf;
}
function veranda(k: MassSite, e: Edge, p: Porch) {
  const o = mainDoor(k);
  if (!o) return;
  const m = k.m, st = k.detail.style, g = o.ground, y = g + o.rise, c = p.stepsAt ?? along(e, o), cy = y + (p.h ?? 2.5), hw = p.hw ?? 0.85;
  const { a, b, d } = p, po = d - 0.2, r = p.r ?? 0.1, deck = p.deck ?? { s: SURF.wood, c: 0x8a8478 }, roof = p.roof ?? st.roof;
  const out = flight(k, e, c - hw, c + hw, g, y, d, p.steps ?? { s: SURF.concrete, c: 0xa8a49c });
  if (k.col) {
    m.ebox(e, a, b, g - 0.6, y, 0, d, 1);
    for (const s of p.posts) m.ebox(e, s - r, s + r, y, cy, po - r, po + r, 3);
    return;
  }
  block(k, e, a, b, g - 0.6, y + 0.01, 0, d, p.skirt);
  if (k.lod < 2) m.paint(deck).ebox(e, a - 0.03, b + 0.03, y - 0.12, y + 0.02, 0, d + 0.03, 0);
  if (k.lod === 2) { m.paint(p.trim); for (const s of p.posts) flat(m, e, s - r, s + r, y, cy, po); }
  else for (const s of p.posts) {
    let y0 = y;
    if (p.pier) { m.paint(p.pier).ebox(e, s - 0.25, s + 0.25, y, y + 0.9, po - 0.25, po + 0.25, 1); y0 = y + 0.9; }
    if (p.round) { const q = at(e, s, 0, po); m.paint(p.trim).cyl(q[0], y0, q[2], r, r * 0.85, cy - y0, k.lod ? 5 : 10, false); }
    else post(k, e, s, po, y0, cy, r, p.trim);
  }
  const runs: [number, number, number, number][] = [[a + 0.15, po, c - hw, po], [c + hw, po, b - 0.15, po], [a + 0.15, 0, a + 0.15, po], [b - 0.15, 0, b - 0.15, po]];
  if (!p.open) for (const [s0, o0, s1, o1] of runs) {
    if (s1 < s0) continue;
    if (p.solid) { if (Math.hypot(s1 - s0, o1 - o0) > 0.3) block(k, e, s0 - 0.08, s1 + 0.08, y, y + 0.9, o0 - 0.08, o1 + 0.08, p.solid); }
    else rail(k, e, s0, o0, s1, o1, y, p.rails ?? p.trim);
  }
  if (p.stairRail) for (const s of [c - hw, c + hw]) rail(k, e, s, d, s, out - 0.1, y, p.stairRail, g + 0.1);
  if (k.lod === 2) block(k, e, a - 0.1, b + 0.1, cy, cy + 0.25, 0, d + 0.1, p.trim);
  else m.paint(p.trim).ebox(e, a - 0.1, b + 0.1, cy, cy + 0.25, 0, d + 0.1, 0);
  hipRoof(k, e, a - 0.2, b + 0.2, cy + 0.25, d + 0.2, p.rise ?? 0.6, roof, p.hipL ?? true, p.hipR ?? true);
  if (p.hipL === false) cheeks(k, e, a - 0.1, b + 0.1, cy + 0.25, d + 0.1, (p.rise ?? 0.6) - 0.03, p.trim);
  if (p.gable) pediment(k, e, c, p.gable[0], cy + 0.27, d + 0.15, p.gable[1], roof, p.gable[2], p.trim);
}


const E = edgeAB([745.1, -145.5], [737.0, -145.5]);
const EAST = edgeAB([745.1, -133.1], [745.1, -145.5]);
const WEST = edgeAB([737.0, -143.8], [737.0, -133.1]);
const SOUTH = edgeAB([737.0, -133.1], [745.1, -133.1]);
const WHITE = plain(0xf3f1ea), SOFT = plain(0xd9d6cc), SHADE = plain(0xb4b0a6);
const GLASS: Surf = { s: SURF.glass, c: 0x2e3a40 };
const SHINGLE: Surf = { s: SURF.shingle_wood, c: 0xf4f2ec };
const DECK: Surf = { s: SURF.wood, c: 0x7d776c }, STEP: Surf = { s: SURF.concrete, c: 0xa39d90 };
const FW = 5.0, MW = 8.1, BACK = -1.7, LEN = 12.4, RISE = 4.7, FRISE = 3.15, OVER = 0.36, KICK = 0.12;
const BAY0 = 5.7, BAY1 = 9.3, BAYD = 0.7;
const PA = 0.05, PB = 5.9, PD = 2.5, STAIR = 3.35, HW = 0.72;
const PAIRS = [0.5, 2.3, 4.4, 5.5];

function ownRoof(model: Model) {
  for (const d of model.detail ?? []) {
    const y = model.base + 6.9;
    d.roof = { ...d.roof, faces: [], eaves: [], walls: [], ridges: [], flat: [], top: y + RISE,
      heightAt: (x: number, z: number) => {
        const s = 745.1 - x, o = -145.5 - z;
        const main = o <= BACK ? Math.max(0, Math.min(s, MW - s, o + LEN)) * (RISE / (MW / 2)) : 0;
        const front = s <= FW ? Math.max(0, Math.min(s, FW - s)) * (FRISE / (FW / 2)) : 0;
        return y + Math.max(main, front);
      } };
    d.gables = [];
    d.elements = [];
  }
}

function pane(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, cols = 1, rows = 2, seed = 5) {
  if (k.lod === 2) { k.m.paint(GLASS); flat(k.m, e, s0, s1, y0, y1, o); return; }
  const w = +(s1 - s0).toFixed(2), h = +(y1 - y0).toFixed(2), pad = 0.04;
  const W: Win = { ...k.detail.style.win, mode: MODE.punched, group: 1, w, h, sill: pad, floorH: h + 2 * pad, trimBits: rows === 2 ? TRIM.rail : 0, band: 0, lift: 0, uneven: 0, fit: 0,
    cols, rows, frame: 0xf2f0ea, trim: 0xf1efe9, recess: 0.1, base: undefined, deep: undefined, splay: undefined, slab: undefined, seed };
  const id = k.kit.id(`qw|${w}|${h}|${cols}|${rows}|${seed}`, W);
  k.m.paint(WHITE, id, w + 2 * pad).wall(e, s0, s1, y0, y1, pad, pad, o);
}

function bar(k: MassSite, e: Edge, a: [number, number], b: [number, number], o: number, t = 0.03) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = (-(b[1] - a[1]) / l) * t / 2, v = ((b[0] - a[0]) / l) * t / 2;
  quad(k.m, e, [[a[0] - u, a[1] - v, o], [b[0] - u, b[1] - v, o], [b[0] + u, b[1] + v, o], [a[0] + u, a[1] + v, o]], 0, 0, 1);
}

function rel(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, d: number) {
  if (!o) { m.relief(e, s0, s1, y0, y1, d); return; }
  const p = at(e, 0, 0, o), q = at(e, e.len, 0, o);
  m.relief(edgeAB([p[0], p[2]], [q[0], q[2]]), s0, s1, y0, y1, d);
}

function sash(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, tr = 0, o = 0, seed = 5) {
  const m = k.m, a = c - w / 2, b = c + w / 2, top = y + h, cw = 0.11;
  if (k.lod) { pane(k, e, a, b, y, top, o + 0.04, 1, 2, seed); return; }
  m.paint(WHITE);
  rel(m, e, a - cw, a, y, top, o, 0.07); rel(m, e, b, b + cw, y, top, o, 0.07);
  m.ebox(e, a - cw - 0.03, b + cw + 0.03, top, top + 0.16, o, o + 0.09);
  m.ebox(e, a - cw - 0.06, b + cw + 0.06, top + 0.16, top + 0.21, o, o + 0.13);
  m.ebox(e, a - cw - 0.05, b + cw + 0.05, y - 0.08, y, o, o + 0.13);
  rel(m, e, a - cw, b + cw, y - 0.2, y - 0.08, o, 0.05);
  if (!tr) { pane(k, e, a, b, y, top, o + 0.03, 1, 2, seed); return; }
  const t0 = top - tr;
  m.ebox(e, a, b, t0 - 0.09, t0, o, o + 0.07);
  pane(k, e, a, b, y, t0 - 0.09, o + 0.03, 1, 2, seed);
  pane(k, e, a, b, t0, top, o + 0.03, 1, 1, seed + 1);
  m.paint(WHITE);
  const n = Math.round(w / 0.17), p = w / n, sh = top - 0.13;
  for (let i = 0; i < n; i++) {
    const l = a + i * p;
    if (i) flat(m, e, l - 0.012, l + 0.012, t0, sh, o + 0.045);
    bar(k, e, [l, sh], [l + p / 2, top - 0.02], o + 0.045, 0.024); bar(k, e, [l + p / 2, top - 0.02], [l + p, sh], o + 0.045, 0.024);
  }
}

function bx(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 0) {
  if (k.lod === 0) k.m.ebox(e, s0, s1, y0, y1, o0, o1, open);
  else flat(k.m, e, s0, s1, y0, y1, o1);
}

interface Hole { c: number; w: number; y: number; h: number; n: number }

function gableFace(k: MassSite, e: Edge, a: number, w: number, y: number, rise: number, o: number, hole?: Hole, flareL = true, flareR = true) {
  const m = k.m, c = a + w / 2, p = rise / (w / 2), top = (s: number) => y + (w / 2 - Math.abs(s - c)) * p;
  const F = (pts: [number, number][]) => quad(m, e, pts.map(([s, h]): Q => [s, h, o]), 0, 0, 1);
  m.paint(SHINGLE);
  if (flareL) F([[a - OVER, y - KICK], [a + 0.5, top(a + 0.5)], [a + 0.5, y - KICK]]);
  if (flareR) F([[a + w + OVER, y - KICK], [a + w - 0.5, top(a + w - 0.5)], [a + w - 0.5, y - KICK]]);
  if (!hole || k.lod === 2) {
    F([[a, y], [a + w, y], [c, y + rise]]);
    if (hole) { m.paint(GLASS); flat(m, e, hole.c - hole.w / 2, hole.c + hole.w / 2, y + hole.y, y + hole.y + hole.h, o + 0.04); }
    return;
  }
  const l = hole.c - hole.w / 2, r = hole.c + hole.w / 2, b = y + hole.y, t = b + hole.h, d = o - 0.4;
  F([[a, y], [l, y], [l, top(l)]]); F([[r, y], [a + w, y], [r, top(r)]]);
  F([[l, y], [r, y], [r, b], [l, b]]);
  F([[l, t], [r, t], [r, top(r)], [c, y + rise], [l, top(l)]]);
  m.paint(SOFT);
  quad(m, e, [[l, b, o], [l, b, d], [l, t, d], [l, t, o]], 1, 0, 0);
  quad(m, e, [[r, b, o], [r, b, d], [r, t, d], [r, t, o]], -1, 0, 0);
  quad(m, e, [[l, b, o], [r, b, o], [r, b, d], [l, b, d]], 0, 1, 0);
  m.paint(SHADE); quad(m, e, [[l, t, o], [r, t, o], [r, t, d], [l, t, d]], 0, -1, 0);
  m.paint(WHITE); flat(m, e, l, r, b, t, d);
  const gap = 0.1, lw = (hole.w - gap * (hole.n + 1)) / hole.n;
  if (k.lod) pane(k, e, l + 0.08, r - 0.08, b + 0.06, t - 0.14, d + 0.02, hole.n, hole.n > 1 ? 1 : 2, 9);
  else for (let i = 0; i < hole.n; i++) { const s = l + gap + i * (lw + gap); pane(k, e, s, s + lw, b + 0.07, t - (hole.n > 1 ? 0.1 : 0.22), d + 0.02, 1, hole.n > 1 ? 1 : 2, 7 + i); }
}

function slope(k: MassSite, e: Edge, a: number, dir: number, half: number, y: number, rise: number, o0: number, end: (d: number) => number, flare = true) {
  const p = rise / half, P = (d: number, h: number, o: number): Q => [a + dir * d, y + h, o];
  const rows: [number, number][] = !flare ? [[0, 0], [half, rise]] : k.lod === 2 ? [[-OVER, -KICK], [half, rise]] : [[-OVER, -KICK], [0.5, 0.5 * p], [half, rise]];
  k.m.paint(k.detail.style.roof);
  for (let i = 0; i < rows.length - 1; i++) {
    const [d0, h0] = rows[i], [d1, h1] = rows[i + 1];
    quad(k.m, e, [P(d0, h0, o0), P(d0, h0, end(d0)), P(d1, h1, end(d1)), P(d1, h1, o0)], -dir, 1, 0);
  }
  if (k.lod < 2) {
    k.m.paint(WHITE);
    for (let i = 0; i < rows.length - 1; i++) {
      const [d0, h0] = rows[i], [d1, h1] = rows[i + 1];
      quad(k.m, e, [P(d0, h0 + 0.02, o0 + 0.01), P(d1, h1 + 0.02, o0 + 0.01), P(d1, h1 - 0.09, o0 + 0.01), P(d0, h0 - 0.09, o0 + 0.01)], 0, 0, 1);
    }
  }
}

function eave(k: MassSite, e: Edge, a: number, b: number, y: number, o: number, extA = OVER, extB = OVER, tails = true) {
  const m = k.m, f = y - KICK, lo = f - 0.1, l = a - extA, r = b + extB, out = o + OVER;
  if (k.lod === 2) return;
  m.paint(WHITE); flat(m, e, l, r, lo, f, out);
  m.paint(SOFT); quad(m, e, [[a, lo, o], [b, lo, o], [r, lo, out], [l, lo, out]], 0, -1, 0);
  if (k.lod) return;
  m.paint(WHITE); flat(m, e, a, b, lo - 0.24, lo, o + 0.025);
  if (tails) {
    m.paint(SHADE);
    const n = Math.round((b - a) / 0.42);
    for (let i = 0; i < n; i++) { const s = a + ((i + 0.5) * (b - a)) / n; quad(m, e, [[s - 0.04, lo - 0.015, o], [s + 0.04, lo - 0.015, o], [s + 0.04, lo - 0.015, out - 0.03], [s - 0.04, lo - 0.015, out - 0.03]], 0, -1, 0); }
  }
}

function pent(k: MassSite, e: Edge, a: number, b: number, y: number, o: number, extA = OVER, extB = OVER) {
  const m = k.m, f = y - KICK, out = o + OVER;
  m.paint(k.detail.style.roof);
  quad(m, e, [[a - extA, f, out], [b + extB, f, out], [b, y + 0.04, o], [a, y + 0.04, o]], 0, 1, 0.5);
  eave(k, e, a, b, y, o, extA, extB);
  if (k.lod < 2) {
    m.paint(WHITE);
    for (const [s, g, x] of [[a, -1, extA], [b, 1, extB]]) if (!x) quad(m, e, [[s, f - 0.1, o], [s, f - 0.1, out], [s, f, out], [s, y + 0.04, o]], g, 0, 0);
  }
}

function roof(k: MassSite, y: number) {
  const m = k.m, st = k.detail.style, half = MW / 2, p = RISE / half, rk = 0.12;
  const hip = (d: number) => -LEN + d;
  slope(k, E, 0, 1, half, y, RISE, BACK + rk, hip);
  slope(k, E, MW, -1, half, y, RISE, BACK + rk, hip);
  m.paint(st.roof);
  const rows: [number, number][] = k.lod === 2 ? [[-OVER, -KICK], [half, RISE]] : [[-OVER, -KICK], [0.5, 0.5 * p], [half, RISE]];
  for (let i = 0; i < rows.length - 1; i++) {
    const [d0, h0] = rows[i], [d1, h1] = rows[i + 1];
    const q: Q[] = [[d0, y + h0, hip(d0)], [MW - d0, y + h0, hip(d0)], [MW - d1, y + h1, hip(d1)], [d1, y + h1, hip(d1)]];
    quad(m, E, d1 === half ? q.slice(0, 3) : q, 0, 1, -1);
  }
  gableFace(k, E, 0, MW, y, RISE, BACK, { c: half, w: 1.15, y: 2.0, h: 1.35, n: 1 });
  slope(k, E, 0, 1, FW / 2, y, FRISE, rk, () => -6.5);
  slope(k, E, FW, -1, FW / 2, y, FRISE, rk, () => -6.5, false);
  m.paint(st.roof); quad(m, E, [[FW + 0.3, y - KICK, rk], [FW - 0.4, y + 0.52, rk], [FW - 0.4, y + 0.52, BACK], [FW + 0.3, y - KICK, BACK]], 1, 1, 0);
  gableFace(k, E, 0, FW, y, FRISE, 0, { c: FW / 2, w: 1.5, y: 0.6, h: 1.05, n: 3 }, true, false);
  m.paint(SHINGLE); quad(m, E, [[FW + 0.3, y - KICK, 0], [FW - 0.4, y + 0.5, 0], [FW - 0.4, y - KICK, 0]], 0, 0, 1);
  pent(k, E, 0, FW, y, 0, OVER, 0.3);
  pent(k, E, FW, MW, y, BACK, 0, OVER);
  eave(k, EAST, 0, LEN, y, 0);
  eave(k, WEST, 0, WEST.len, y, 0);
  eave(k, SOUTH, 0, MW, y, 0);
  const bw = BAY1 - BAY0, br = 2.3, bo = BAYD + 0.05;
  for (const [a, dir] of [[BAY0, 1], [BAY1, -1]]) slope(k, EAST, a, dir, bw / 2, y, br, bo + rk, () => -3.2);
  gableFace(k, EAST, BAY0, bw, y, br, bo, { c: (BAY0 + BAY1) / 2, w: 0.75, y: 0.45, h: 0.85, n: 1 });
  pent(k, EAST, BAY0, BAY1, y, bo);
  if (k.lod < 2) for (const [s, g] of [[BAY0, -1], [BAY1, 1]]) {
    const side = sideEdge(EAST, s, g, -0.4, BAYD);
    eave(k, side, 0, side.len, y, 0, g < 0 ? 0 : OVER, g < 0 ? OVER : 0, false);
  }
  for (const c of [3.3, 7.8]) dormer(k, WEST, c, y + 1.0 * p - 0.3, -1.0);
  m.paint(st.plinth);
  const ch = -7.2;
  if (k.lod === 2) m.ebox(E, half - 0.35, half + 0.35, y + RISE - 0.6, y + RISE + 1.1, ch - 0.45, ch + 0.45, 1);
  else {
    m.ebox(E, half - 0.35, half + 0.35, y + RISE - 0.6, y + RISE + 1.0, ch - 0.45, ch + 0.45, 1);
    m.ebox(E, half - 0.42, half + 0.42, y + RISE + 0.85, y + RISE + 1.1, ch - 0.52, ch + 0.52, 0);
  }
}

function sideEdge(e: Edge, s: number, g: number, o0: number, o1: number): Edge {
  const A = at(e, s, 0, g > 0 ? o1 : o0), B = at(e, s, 0, g > 0 ? o0 : o1);
  return edgeAB([A[0], A[2]], [B[0], B[2]]);
}

function dormer(k: MassSite, e: Edge, c: number, y: number, o: number) {
  const m = k.m, hw = 0.85, h = 1.5, rise = 1.0, back = o - 2.6, st = k.detail.style;
  m.paint(SHINGLE);
  quad(m, e, [[c - hw, y, o], [c + hw, y, o], [c + hw, y + h, o], [c, y + h + rise, o], [c - hw, y + h, o]], 0, 0, 1);
  for (const g of [-1, 1]) {
    m.paint(st.wall); quad(m, e, [[c + g * hw, y, o], [c + g * hw, y + h, o], [c + g * hw, y + h, back], [c + g * hw, y, back]], g, 0, 0);
    m.paint(st.roof); quad(m, e, [[c + g * (hw + 0.15), y + h - 0.15, o + 0.15], [c, y + h + rise + 0.05, o + 0.15], [c, y + h + rise + 0.05, back], [c + g * (hw + 0.15), y + h - 0.15, back]], g, 1, 0);
  }
  pane(k, e, c - 0.4, c + 0.4, y + 0.5, y + h + 0.1, o + 0.03, 1, 2, 11);
}

function bay(k: MassSite, y0: number, y1: number) {
  const m = k.m, st = k.detail.style, a = BAY0, b = BAY1, d = BAYD;
  if (k.col) { m.ebox(EAST, a, b, y0, y1, 0, d); return; }
  m.paint(st.wall);
  flat(m, EAST, a, b, y0, y1, d);
  for (const [s, g] of [[a, -1], [b, 1]]) quad(m, EAST, [[s, y0 - 0.9, 0], [s, y0, d], [s, y1, d], [s, y1, 0]], g, 0, 0);
  m.paint({ s: st.wall.s, c: shade(st.wall.c, 0.85) });
  quad(m, EAST, [[a, y0 - 0.9, 0], [b, y0 - 0.9, 0], [b, y0, d], [a, y0, d]], 0, -1, 1);
  const c = (a + b) / 2;
  for (const [i, g] of [-1, 1].entries()) {
    sash(k, EAST, c + g * 0.8, y0 + 0.35, 0.85, 1.6, 0, d, 20 + i);
    sash(k, EAST, c + g * 0.8, y1 - 2.55, 0.85, 1.75, 0, d, 22 + i);
  }
  if (k.lod) return;
  m.paint(WHITE);
  for (const s of [a + 0.25, c, b - 0.25]) m.beam(at(EAST, s, y0 - 1.15, 0), at(EAST, s, y0 - 0.05, d), 0.14);
  m.ebox(EAST, a - 0.03, b + 0.03, y0 - 0.06, y0 + 0.12, 0, d + 0.03);
}

function spandrel(k: MassSite, e: Edge, s: number, g: number, top: number, o: number, r: number) {
  const n = 4;
  for (let i = 0; i < n; i++) {
    const A = (i / n) * Math.PI / 2, B = ((i + 1) / n) * Math.PI / 2;
    const P = (t: number, f: number): Q => [s + g * (r - r * Math.cos(t)), top - r + r * Math.sin(t), o + f];
    for (const f of [0.04, -0.04]) quad(k.m, e, [[s, top, o + f], P(A, f), P(B, f)], 0, 0, f);
  }
}

function column(k: MassSite, s: number, o: number, y: number, top: number) {
  const m = k.m.paint(WHITE), r = 0.1;
  m.ebox(E, s - r, s + r, y, top, o - r, o + r, 3);
  if (k.lod) return;
  m.ebox(E, s - 0.14, s + 0.14, y, y + 0.22, o - 0.14, o + 0.14, 1);
  m.ebox(E, s - 0.135, s + 0.135, top - 0.42, top - 0.36, o - 0.135, o + 0.135, 0);
  m.paint(SHADE);
  for (const f of [-0.035, 0.035]) flat(m, E, s + f - 0.012, s + f + 0.012, y + 0.4, top - 0.6, o + r + 0.008);
  m.paint(WHITE);
}

function lattice(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) {
  const m = k.m, h = y1 - y0, w = b - a;
  m.paint(plain(0x3a3631)); flat(m, e, a, b, y0 - 0.4, y1, o);
  m.paint(WHITE);
  if (k.lod) { m.paint({ s: SURF.louver, c: 0xcfcbc0 }); flat(m, e, a, b, y0, y1, o + 0.02); return; }
  for (let t = -h; t < w; t += 0.2) for (const g of [1, -1]) {
    const u0 = Math.max(0, -t), u1 = Math.min(h, w - t);
    if (u1 - u0 < 0.03) continue;
    const X = (u: number) => (g > 0 ? a + t + u : b - t - u);
    bar(k, e, [X(u0), y0 + u0], [X(u1), y0 + u1], o + (g > 0 ? 0.02 : 0.03), 0.05);
  }
}

function porch(k: MassSite) {
  const dr = mainDoor(k);
  if (!dr) return;
  const m = k.m, st = k.detail.style, g = dr.ground, y = g + dr.rise, cy = y + 2.4, po = PD - 0.22, beam = cy + 0.3, lip = beam + 0.14;
  const out = flight(k, E, STAIR - HW, STAIR + HW, g, y, PD, STEP);
  if (k.col) {
    m.ebox(E, PA, FW, g - 0.6, y, 0, PD, 1); m.ebox(E, FW, PB, g - 0.6, y, BACK, PD, 1);
    for (const s of PAIRS) m.ebox(E, s - 0.33, s + 0.33, y, cy, po - 0.1, po + 0.1, 3);
    return;
  }
  const far = k.lod === 2, l = PA - 0.3, r = PB + 0.3, fo = PD + 0.3, rise = 0.5, ins = 1.4;
  block(k, E, PA, PB, y - 0.14, y + 0.01, 0, PD, DECK);
  block(k, E, FW, PB, y - 0.14, y + 0.01, BACK, 0, DECK);
  if (far) { block(k, E, PA + 0.1, PB - 0.1, g - 0.6, y - 0.14, 0, PD - 0.1, { s: SURF.louver, c: 0xcfcbc0 }); }
  else {
    lattice(k, E, PAIRS[0] + 0.3, STAIR - HW, g, y - 0.14, PD - 0.12);
    lattice(k, E, STAIR + HW, PAIRS[3] - 0.3, g, y - 0.14, PD - 0.12);
    const L = sideEdge(E, PA + 0.12, -1, 0, PD - 0.12), R = sideEdge(E, PB - 0.12, 1, BACK, PD - 0.12);
    lattice(k, L, 0, L.len, g, y - 0.14, 0); lattice(k, R, 0, R.len, g, y - 0.14, 0);
    m.paint(st.plinth);
    for (const s of PAIRS) m.ebox(E, s - 0.32, s + 0.32, g - 0.6, y - 0.14, PD - 0.5, PD - 0.04, 3);
  }
  for (const c of PAIRS) {
    if (far) { m.paint(WHITE); flat(m, E, c - 0.3, c + 0.3, y, cy, po); continue; }
    for (const d of [-0.23, 0.23]) column(k, c + d, po, y, cy);
    if (k.lod === 0) { m.paint(WHITE); spandrel(k, E, c - 0.13, 1, cy, po, 0.13); spandrel(k, E, c + 0.13, -1, cy, po, 0.13); }
  }
  if (k.lod === 0) for (let i = 0; i < 3; i++) { m.paint(WHITE); spandrel(k, E, PAIRS[i] + 0.33, 1, cy, po, 0.2); spandrel(k, E, PAIRS[i + 1] - 0.33, -1, cy, po, 0.2); }
  if (!far) for (const s of [STAIR - HW, STAIR + HW]) {
    rail(k, E, s, po + 0.1, s, out - 0.1, y, WHITE, g + 0.12);
    post(k, E, s, out - 0.1, g - 0.3, g + 1.15, 0.09, WHITE);
  }
  m.paint(WHITE);
  if (far) block(k, E, PA - 0.1, PB + 0.1, cy, lip, 0, PD + 0.1, WHITE);
  else {
    m.ebox(E, PA, PB, cy, beam, po - 0.12, po + 0.12, 2);
    for (const s of [PAIRS[0] - 0.23, PAIRS[3] + 0.23]) m.ebox(E, s - 0.12, s + 0.12, cy, beam, s < FW ? 0 : BACK, po - 0.12, 2);
    m.paint(SOFT); quad(m, E, [[l, beam, BACK], [r, beam, BACK], [r, beam, fo], [l, beam, fo]], 0, -1, 0);
    m.paint(WHITE); flat(m, E, l, r, beam, lip, fo);
    for (const [s, d] of [[l, -1], [r, 1]]) quad(m, E, [[s, beam, BACK], [s, beam, fo], [s, lip, fo], [s, lip, BACK]], d, 0, 0);
    quad(m, E, [[l, beam, BACK], [0, beam, BACK], [0, lip, BACK], [l, lip, BACK]], 0, 0, -1);
  }
  m.paint(st.roof);
  const ry = lip + rise, ro = fo - ins;
  quad(m, E, [[l, lip, fo], [r, lip, fo], [r - ins, ry, ro], [l + ins, ry, ro]], 0, 1, 0.5);
  quad(m, E, [[l, lip, fo], [l + ins, ry, ro], [l + ins, ry, BACK], [l, lip, BACK]], -0.5, 1, 0);
  quad(m, E, [[r, lip, fo], [r - ins, ry, ro], [r - ins, ry, BACK], [r, lip, BACK]], 0.5, 1, 0);
  quad(m, E, [[l + ins, ry, ro], [r - ins, ry, ro], [r - ins, ry, BACK], [l + ins, ry, BACK]], 0, 1, 0);
  const pw = 1.8, pr = 1.35, pf = fo - 0.06;
  m.paint(SHINGLE); quad(m, E, [[STAIR - pw, lip, pf], [STAIR + pw, lip, pf], [STAIR, lip + pr, pf]], 0, 0, 1);
  m.paint(st.roof);
  for (const d of [-1, 1]) quad(m, E, [[STAIR + d * (pw + 0.1), lip - 0.06, fo + 0.06], [STAIR, lip + pr + 0.05, fo + 0.06], [STAIR, lip + pr - 0.45, BACK], [STAIR + d * (pw + 0.1), lip - 0.06, BACK]], d, 1, 0);
  if (far) return;
  m.paint(WHITE);
  for (const d of [-1, 1]) quad(m, E, [[STAIR + d * (pw + 0.1), lip - 0.04, fo + 0.07], [STAIR, lip + pr + 0.07, fo + 0.07], [STAIR, lip + pr - 0.06, fo + 0.07], [STAIR + d * (pw + 0.02), lip - 0.14, fo + 0.07]], 0, 0, 1);
  m.paint(plain(0x8f8b82));
  const n0 = lip + 0.25, n1 = lip + 0.75;
  quad(m, E, [[STAIR - 0.09, n0, pf + 0.02], [STAIR + 0.09, n0, pf + 0.02], [STAIR + 0.09, n1, pf + 0.02], [STAIR, n1 + 0.16, pf + 0.02], [STAIR - 0.09, n1, pf + 0.02]], 0, 0, 1);
}

function diamond(k: MassSite, e: Edge, c: number, y: number, w: number, h: number) {
  const D = (f: number, o: number): Q[] => [[c, y - h * f, o], [c + w * f, y, o], [c, y + h * f, o], [c - w * f, y, o]];
  if (k.lod === 2) return;
  k.m.paint(WHITE); quad(k.m, e, D(1.25, 0.03), 0, 0, 1);
  k.m.paint(GLASS); quad(k.m, e, D(1, 0.05), 0, 0, 1);
}

function front(k: MassSite) {
  const dr = mainDoor(k);
  if (!dr) return;
  const m = k.m, y = dr.ground + dr.rise, up = k.mass.y1 - 2.45, R = BACK;
  sash(k, E, FW / 2, up, 1.4, 1.9, 0.42, 0, 3);
  sash(k, E, 6.75, up, 1.0, 1.95, 0, R, 4);
  sash(k, E, 6.75, y + 0.75, 0.95, 1.6, 0, R, 6);
  sash(k, E, 0.95, y + 0.75, 0.8, 1.5, 0, 0, 8);
  const c = 2.05, a = c - 0.45, b = c + 0.45, t = y + 2.1;
  m.paint(SOFT); flat(m, E, a, b, y, t, 0.03);
  pane(k, E, a + 0.17, b - 0.17, y + 1.05, t - 0.2, 0.05, 1, 1, 12);
  diamond(k, E, 3.15, y + 1.45, 0.24, 0.55);
  if (k.lod) return;
  m.paint(WHITE);
  bx(k, E, a - 0.12, a, y, t, 0, 0.08); bx(k, E, b, b + 0.12, y, t, 0, 0.08); bx(k, E, a - 0.15, b + 0.15, t, t + 0.16, 0, 0.1);
  bx(k, E, a + 0.17, b - 0.17, y + 0.25, y + 0.85, 0, 0.06);
  m.paint(plain(0x6b5a3a)); bx(k, E, b - 0.12, b - 0.06, y + 0.95, y + 1.02, 0, 0.12);
}

function sides(k: MassSite) {
  const b = k.model.base, lo = b + 1.45, up = k.mass.y1 - 2.55;
  const both = (e: Edge, c: number, i: number) => { sash(k, e, c, lo, 0.9, 1.7, 0, 0, i); sash(k, e, c, up, 0.9, 1.75, 0, 0, i + 1); };
  both(EAST, 10.85, 30); both(EAST, 2.6, 32);
  diamond(k, EAST, 4.6, b + 3.6, 0.22, 0.5);
  both(WEST, 2.4, 34); both(WEST, 7.6, 36);
  both(SOUTH, 2.2, 38); both(SOUTH, 5.9, 40);
  if (k.lod) return;
  k.m.paint(WHITE);
  const y0 = b + 0.6, y1 = k.mass.y1 - 0.3;
  for (const e of [E, EAST, WEST, SOUTH]) {
    const ends = e === E ? [[0, 0], [FW, 0], [MW, BACK]] : [[0, 0], [e.len, 0]];
    for (const [s, o] of ends) k.m.ebox(e, s - 0.1, s + 0.1, y0, y1, o - 0.1, o + 0.03, 3);
  }
}

export default {
  id: 'osm:way/406516976',
  keepCorrections: true,
  arrange(city, model, reg) { K.prepare(city, model, reg, { doors: 'main', noSign: true, noSteps: true }); ownRoof(model); },
  draw(k) {
    if (k.mass.part !== 0) return;
    roof(k, k.mass.y1);
    bay(k, k.model.base + 1.9, k.mass.y1);
    porch(k); front(k); sides(k);
    if (k.lod === 0) K.entrance(k, K.mainDoor(k), { kind: 'casing', head: 'cornice', color: 0xf1efe9 });
  },
  collide(k) { if (k.mass.part === 0) { porch(k); bay(k, k.model.base + 1.9, k.mass.y1); } },
} satisfies Site;
