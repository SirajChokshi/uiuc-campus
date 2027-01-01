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

const GLASS: Surf = { s: SURF.glass, c: 0x2e3a40 };
const moved = (e: Edge, o: number): Edge => { if (!o) return e; const p = at(e, 0, 0, o), q = at(e, e.len, 0, o); return edgeAB([p[0], p[2]], [q[0], q[2]]); };
function solid(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 0) {
  const p = at(e, (s0 + s1) / 2, y0, (o0 + o1) / 2);
  m.box(p[0], y0, p[2], s1 - s0, y1 - y0, o1 - o0, e.tx, e.tz, open);
}
function ownRoof(model: Model, h: (x: number, z: number) => number) {
  for (const d of model.detail ?? []) {
    const y = d.roof.eave;
    d.roof = { ...d.roof, faces: [], eaves: [], walls: [], ridges: [], heightAt: (x: number, z: number) => y + Math.max(0, h(x, z)) };
    d.gables = []; d.elements = [];
  }
}
function pane(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, seed: number, cols = 1, rows = 2, frame = FRAME) {
  if (k.lod === 2) { k.m.paint(GLASS); flat(k.m, e, a, b, y0, y1, 0.05); return; }
  const w = +(b - a).toFixed(2), h = +(y1 - y0).toFixed(2), pad = 0.04;
  const G: Win = { ...k.detail.style.win, mode: MODE.punched, group: 1, w, h, sill: pad, floorH: h + 2 * pad, trimBits: rows === 2 && cols === 1 ? TRIM.rail : 0, band: 0, lift: 0, uneven: 0, fit: 0,
    cols, rows, frame, trim: frame, recess: 0.1, base: undefined, deep: undefined, splay: undefined, slab: undefined, seed };
  k.m.paint(plain(frame), k.kit.id(`dp|${w}|${h}|${cols}|${rows}|${frame}|${seed}`, G), w + 2 * pad).wall(e, a, b, y0, y1, pad, pad, 0.04);
}
function sashes(k: MassSite, e: Edge, c: number, y: number, n: number, w: number, h: number, seed: number, casing: Surf = CASE, cw = 0.12, cols = 1, rows = 2): [number, number] {
  const m = k.m, gap = 0.14, tot = n * w + (n - 1) * gap, a = c - tot / 2, b = c + tot / 2;
  if (k.lod === 2) { pane(k, e, a, b, y, y + h, seed); return [a - cw, b + cw]; }
  for (let i = 0; i < n; i++) { const s = a + i * (w + gap); pane(k, e, s, s + w, y, y + h, seed + i, cols, rows); }
  m.paint(casing);
  if (k.lod) { flat(m, e, a - cw, b + cw, y - 0.08, y + h + 0.14, 0.02); return [a - cw, b + cw]; }
  for (let i = 0; i <= n; i++) { const s = a + i * (w + gap); m.relief(e, i ? s - gap : a - cw, i < n ? s : b + cw, y, y + h, 0.08); }
  m.ebox(e, a - cw - 0.02, b + cw + 0.02, y + h, y + h + 0.15, 0, 0.1);
  m.ebox(e, a - cw - 0.04, b + cw + 0.04, y - 0.08, y, 0, 0.12);
  return [a - cw, b + cw];
}
function slope(k: MassSite, e: Edge, p: Q[], ds: number, dout: number, fascia: Surf, soffit: Surf = fascia, t = 0.18, roof: Surf = k.detail.style.roof) {
  const m = k.m;
  m.paint(roof); quad(m, e, p, ds, 1, dout);
  if (k.lod === 2) return;
  const dn = (q: Q, d = t): Q => [q[0], q[1] - d, q[2]];
  m.paint(soffit); quad(m, e, p.map((q) => dn(q)), -ds, -1, -dout);
  m.paint(fascia); quad(m, e, [p[0], p[1], dn(p[1]), dn(p[0])], ds, 0, dout);
}
function hip(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number, y: number, rise: number, fascia: Surf, soffit: Surf = fascia, t = 0.18, inset?: number) {
  const w = s1 - s0, d = o1 - o0, i = inset ?? Math.min(w, d) / 2, is = Math.min(i, w / 2), io = Math.min(i, d / 2), T = y + rise;
  const A: Q = [s0 + is, T, o1 - io], B: Q = [s1 - is, T, o1 - io], C: Q = [s1 - is, T, o0 + io], D: Q = [s0 + is, T, o0 + io];
  const f = (a: Q, b: Q, c: Q, g: Q, ds: number, dout: number) => slope(k, e, c[0] === g[0] && c[2] === g[2] ? [a, b, c] : [a, b, c, g], ds, dout, fascia, soffit, t);
  f([s0, y, o1], [s1, y, o1], B, A, 0, 1); f([s1, y, o0], [s0, y, o0], D, C, 0, -1);
  f([s0, y, o0], [s0, y, o1], A, D, -1, 0); f([s1, y, o1], [s1, y, o0], C, B, 1, 0);
  if (w > 2 * is + 0.01 && d > 2 * io + 0.01) { k.m.paint(k.detail.style.roof); quad(k.m, e, [A, B, C, D], 0, 1, 0); }
}

const F = edgeAB([794.8, 477.5], [794.8, 466.3]);
const FRAME = 0xf0eee8, CASE = plain(0xf0eee8), SHUT = plain(0x45484d), BRICK: Surf = { s: SURF.brick, c: 0x94543f }, STEP: Surf = { s: SURF.brick, c: 0xa65a44 };

function portico(k: MassSite) {
  const o = mainDoor(k);
  if (!o) return;
  const m = k.m, g = o.ground, y = g + o.rise, c = along(F, o), a = c - 2.1, b = c + 2.1, d = 2.4, po = d - 0.25, cy = y + 2.7, hw = 1.15;
  const out = flight(k, F, c - hw, c + hw, g, y, d, STEP);
  block(k, F, a, b, g - 0.6, y, 0, d, BRICK);
  if (k.lod < 2) for (const s of [c - hw - 0.2, c + hw + 0.2]) { block(k, F, s - 0.2, s + 0.2, g - 0.6, y - 0.15, d, d + 0.6, BRICK); block(k, F, s - 0.2, s + 0.2, g - 0.6, g + (y - g) * 0.5, d + 0.6, out - 0.2, BRICK); }
  const cols: [number, number][] = [[a + 0.25, po], [b - 0.25, po], [a + 0.25, 0.2], [b - 0.25, 0.2]];
  for (const [s, q] of cols) {
    if (k.col) { m.ebox(F, s - 0.14, s + 0.14, y, cy, q - 0.14, q + 0.14, 3); continue; }
    if (k.lod === 2) { if (q < 1) continue; m.paint(CASE); flat(m, F, s - 0.14, s + 0.14, y, cy, q); continue; }
    const p = at(F, s, 0, q);
    m.paint(CASE).cyl(p[0], y, p[2], 0.14, 0.12, cy - y, k.lod ? 6 : 10, false);
    if (!k.lod) { solid(m, F, s - 0.18, s + 0.18, y, y + 0.12, q - 0.18, q + 0.18, 1); solid(m, F, s - 0.17, s + 0.17, cy - 0.1, cy, q - 0.17, q + 0.17, 2); }
  }
  if (k.col) return;
  const t = cy + 0.4;
  if (k.lod === 2) block(k, F, a, b, cy, t, 0, d, CASE);
  else {
    m.paint(CASE).ebox(F, a + 0.05, b - 0.05, cy, t - 0.1, 0, d - 0.05, 0);
    m.ebox(F, a - 0.08, b + 0.08, t - 0.1, t, 0, d + 0.08, 0);
  }
  for (const [s0, o0, s1, o1] of [[a + 0.25, po, c - hw, po], [c + hw, po, b - 0.25, po], [a + 0.25, 0.2, a + 0.25, po], [b - 0.25, 0.2, b - 0.25, po]]) {
    rail(k, F, s0, o0, s1, o1, y, CASE, y, 0.85);
    if (!k.lod) rail(k, F, s0 + (s1 - s0) * 0.08, o0 + (o1 - o0) * 0.04, s1, o1, y, CASE, y, 0.85);
  }
  const l = a + 0.1, r = b - 0.1, f = d - 0.1;
  rail(k, F, l, f, r, f, t, CASE, t, 1.0); rail(k, F, l, 0, l, f, t, CASE, t, 1.0); rail(k, F, r, 0, r, f, t, CASE, t, 1.0);
  if (k.lod === 2) { m.paint(CASE); flat(m, F, l, r, t + 0.85, t + 1.0, f); return; }
  if (!k.lod) { m.paint(CASE); for (const s of [l, c, r]) solid(m, F, s - 0.07, s + 0.07, t, t + 1.12, f - 0.07, f + 0.07, 1); }
  for (const s of [-1, 1]) {
    const x = c + s * 0.8;
    m.paint(CASE); slab(k, F, x - 0.24, x + 0.24, y, y + o.h + 0.08, 0.03);
    pane(k, F, x - 0.16, x + 0.16, y + 0.7, y + o.h, 40 + s, 1, 4);
  }
}

function shuttered(k: MassSite, c: number, y: number, w: number, h: number, seed: number) {
  const [a, b] = sashes(k, F, c, y, 1, w, h, seed, CASE, 0.08);
  if (k.lod === 2) return;
  k.m.paint(SHUT);
  for (const s of [a - 0.42, b]) slab(k, F, s, s + 0.42, y - 0.02, y + h + 0.05, 0.06);
}

export default {
  id: 'osm:way/897350629',
  keepCorrections: true,
  arrange(city, model, reg) { K.prepare(city, model, reg, { doors: 'main', noSign: true, noSteps: true, bands: true }); },
  collide(k) { if (k.mass.part === 0) portico(k); },
  draw(k) {
    if (k.mass.part !== 0) return;
    portico(k);
    const m = k.m, b = k.model.base, top = k.mass.y1;
    shuttered(k, 2.0, b + 1.6, 1.15, 1.6, 3); shuttered(k, 9.2, b + 1.6, 1.15, 1.6, 5);
    shuttered(k, 2.0, b + 4.75, 1.05, 1.55, 7); shuttered(k, 9.2, b + 4.75, 1.05, 1.55, 9);
    sashes(k, F, 5.6, b + 4.2, 1, 0.9, 2.1, 11, CASE, 0.08, 2, 4);
    m.paint(BRICK);
    solid(m, F, 0.5, 1.2, top, top + 3.0, -4.4, -3.7, 1);
    if (k.lod < 2) solid(m, F, 10.0, 10.7, top, top + 2.4, -8.6, -7.9, 1);
    if (k.lod < 2) for (const w of k.detail.walls) { m.paint(CASE); slab(k, w.e, 0, w.e.len, top - 0.3, top, 0.08); }
  },
} satisfies Site;
