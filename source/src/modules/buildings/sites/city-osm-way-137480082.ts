import type { Fit } from '../place.ts';
import { MODE, SURF, TRIM, at, edgeAB, pt2, shade, type City, type Detail, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

type Q = [number, number];
const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const sideOf = (e: Edge) => (Math.abs(e.nx) > Math.abs(e.nz) ? (e.nx > 0 ? 'E' : 'W') : e.nz > 0 ? 'S' : 'N');
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const dim = (s: Surf, k: number): Surf => ({ s: s.s, c: shade(s.c, k) });

function glazing(like: Win, w: number, h: number, o: Partial<Win> = {}, pad = 0.2): Win {
  return { ...like, mode: MODE.punched, w, h, sill: pad, floorH: h + 2 * pad, group: 1, cols: 1, rows: 1, trimBits: 0, band: 0, lift: 0, uneven: 0, fit: 0, recess: 0.12, deep: undefined, splay: undefined, slab: undefined, barred: true, base: undefined, ...o };
}

function inset(city: City, w: Wall, c: number, y: number, win: Win, n = 1, bw = win.w + 0.4, wall: Surf = w.style.wall, id = city.addStyle(win)) {
  const f = fitOf(w), a = c - (n * bw) / 2, base = y - win.sill, s1 = a + n * bw, y1 = base + win.floorH;
  f.cuts.push({ s0: a, s1, y0: base, y1 });
  f.panels.push({ src: {}, index: f.panels.length, s0: a, s1, y0: base, y1, wall, depth: 0, win, id, rows: 1, n, bw, a, base, pattern: 'punched', blank: false });
  return id;
}

function lay(m: MeshBuf, e: Edge, c: number, y: number, o: number, win: Win, id: number, wall: Surf, n = 1, bw = win.w + 0.4, seed = 0) {
  const a = c - (n * bw) / 2;
  m.paint(wall, id, bw).wall(e, a, a + n * bw, y - win.sill, y - win.sill + win.floorH, (seed % 17) * bw, 0, o);
}

function openEave(d: Detail, e: Edge, s0: number, s1: number) {
  const mix = (u: P3, w: P3, t: number): P3 => [u[0] + (w[0] - u[0]) * t, u[1] + (w[1] - u[1]) * t, u[2] + (w[2] - u[2]) * t];
  const O = (p: P3) => (p[0] - e.a[0]) * e.nx + (p[2] - e.a[1]) * e.nz;
  d.roof = { ...d.roof, eaves: d.roof.eaves.flatMap((p) => {
    const a = along(e, p.q[0][0], p.q[0][2]), b = along(e, p.q[1][0], p.q[1][2]);
    if (p.rake || Math.abs(O(p.q[0])) > 0.5 || Math.abs(O(p.q[1])) > 0.5 || Math.abs(b - a) < 0.1 || Math.max(a, b) <= s0 || Math.min(a, b) >= s1) return [p];
    const piece = (t0: number, t1: number) => ({ ...p, q: [mix(p.q[0], p.q[1], t0), mix(p.q[0], p.q[1], t1), mix(p.q[3], p.q[2], t1), mix(p.q[3], p.q[2], t0)] });
    const [t0, t1] = [(s0 - a) / (b - a), (s1 - a) / (b - a)].sort((x, y) => x - y);
    return [...(t0 > 0.005 ? [piece(0, t0)] : []), ...(t1 < 0.995 ? [piece(t1, 1)] : [])];
  }) };
}

const face = (m: MeshBuf, e: Edge, p: Q[], o: number, dir = 1) => m.faceTo(p.map(([s, y]) => at(e, s, y, o)), e.nx * dir, 0, e.nz * dir);
const rect = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);

function block(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  const m = k.m;
  rect(m, e, s0, s1, y0, y1, o1);
  if (k.lod > 0) return;
  m.faceTo([at(e, s0, y1, o0), at(e, s1, y1, o0), at(e, s1, y1, o1), at(e, s0, y1, o1)], 0, 1, 0);
  m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y0, o1), at(e, s0, y0, o1)], 0, -1, 0);
  m.faceTo([at(e, s0, y0, o0), at(e, s0, y0, o1), at(e, s0, y1, o1), at(e, s0, y1, o0)], -e.tx, 0, -e.tz);
  m.faceTo([at(e, s1, y0, o0), at(e, s1, y0, o1), at(e, s1, y1, o1), at(e, s1, y1, o0)], e.tx, 0, e.tz);
}

function strip(k: MassSite, e: Edge, p: Q[], t: number, o0: number, o1: number, back = false) {
  const m = k.m;
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, ya] = p[i], [b, yb] = p[i + 1], L = Math.hypot(b - a, yb - ya);
    if (L < 1e-4) continue;
    const ds = (b - a) / L, dy = (yb - ya) / L, ns = -dy, ny = ds;
    const A: Q = [a - ns * t, ya - ny * t], B: Q = [b - ns * t, yb - ny * t];
    face(m, e, [A, B, p[i + 1], p[i]], o1);
    if (k.lod > 1) continue;
    m.faceTo([at(e, a, ya, o0), at(e, b, yb, o0), at(e, b, yb, o1), at(e, a, ya, o1)], e.tx * ns, ny, e.tz * ns);
    if (k.lod === 0) m.faceTo([at(e, A[0], A[1], o0), at(e, B[0], B[1], o0), at(e, B[0], B[1], o1), at(e, A[0], A[1], o1)], -e.tx * ns, -ny, -e.tz * ns);
    if (back) face(m, e, [A, B, p[i + 1], p[i]], o0, -1);
  }
}

function arc(c: number, y: number, hw: number, rise: number, n: number, grow = 0): Q[] {
  const R = (hw * hw + rise * rise) / (2 * rise), cy = y + rise - R, A = Math.asin(Math.min(1, hw / R));
  return Array.from({ length: n + 1 }, (_, i): Q => { const t = -A + (2 * A * i) / n; return [c + (R + grow) * Math.sin(t), cy + (R + grow) * Math.cos(t)]; });
}

function quoins(k: MassSite, e: Edge, s: number, dir: number, y0: number, y1: number, o: number, course = 0.3, long = 0.42, short = 0.24) {
  const n = Math.max(1, Math.round((y1 - y0) / course)), h = (y1 - y0) / n;
  for (let i = 0; i < n; i += k.lod ? 2 : 1) {
    if (i % 2) continue;
    const w = i % 4 === 0 || k.lod ? long : short + 0.08, a = dir > 0 ? s : s - w, b = dir > 0 ? s + w : s;
    block(k, e, a, b, y0 + i * h, y0 + (i + 1) * h, o, o + 0.03);
  }
}

function bracket(k: MassSite, e: Edge, s: number, top: number, drop: number, reach: number, w = 0.16) {
  const m = k.m, a = s - w / 2, b = s + w / 2, low = top - drop, lip = top - 0.18;
  const prof: Q[] = [[0, low], [0.14, low], [reach, lip], [reach, top], [0, top]];
  for (const [x, sg] of [[a, -1], [b, 1]] as Q[]) m.faceTo(prof.map(([o, y]) => at(e, x, y, o)), e.tx * sg, 0, e.tz * sg);
  m.faceTo([at(e, a, low, 0.14), at(e, b, low, 0.14), at(e, b, lip, reach), at(e, a, lip, reach)], e.nx, -1, e.nz);
  rect(m, e, a, b, lip, top, reach);
}

const STONE: Surf = { s: SURF.dressed, c: 0xb3ac9c };
const QUOIN: Surf = { s: SURF.dressed, c: 0xa39d90 };
const BRACKET: Surf = { s: SURF.plain, c: 0x9c9482 };
const WHITE: Surf = { s: SURF.plain, c: 0xe9e7e0 };
const HW = 3.3, SHOULDER = 1.75, NECK = 1.1, SPRING = 3.45, CROWN = 0.95, OUT = 0.12, THICK = 0.5;

interface Gable { w: Wall; c: number; back: number }
interface Opening { w: Wall; c: number; y: number; hw: number; h: number; door?: Door; wide?: boolean }
interface Plan { gables: Gable[]; openings: Opening[]; brackets: [Wall, number][]; trio: Win; trioId: number; west?: Gable }
const plans = new WeakMap<Model, Plan>();

function outline(n: number): Q[] {
  const left: Q[] = [[-HW, 0], [-HW, SHOULDER + 0.12], [-HW + 0.7, SHOULDER + 0.12], [-HW + 0.7, SHOULDER], [-NECK - 0.3, SPRING - 0.2], [-NECK - 0.3, SPRING], [-NECK, SPRING]];
  const head = arc(0, SPRING, NECK, CROWN, n).slice(1, -1);
  return [...left, ...head, ...left.map(([s, y]): Q => [-s, y]).reverse()];
}

function arrange(city: City, model: Model) {
  const q = model.masses[0], d = model.detail![0], st = d.style, y0 = q.y0, like = st.win;
  const plan: Plan = { gables: [], openings: [], brackets: [], trio: glazing(like, 0.78, 1.95, { mode: MODE.arched, cols: 2, rows: 5, frameW: 0.07, trim: STONE.c, trimBits: TRIM.sill }), trioId: 0 };
  plan.trioId = city.addStyle(plan.trio);
  const pair = glazing(like, 2.0, 2.35, { cols: 6, rows: 5, frameW: 0.08, trim: QUOIN.c, trimBits: TRIM.sill | TRIM.rail, base: model.base });
  const broad = glazing(like, 3.0, 2.35, { cols: 9, rows: 5, frameW: 0.08, trim: QUOIN.c, trimBits: TRIM.sill | TRIM.rail, base: model.base });
  const pairId = city.addStyle(pair), broadId = city.addStyle(broad);
  st.win = { ...like, mode: MODE.none };
  d.ids.set(st, [0, 0, 0]); d.winId = 0;

  for (const w of d.walls) {
    const e = w.e, side = sideOf(e), L = e.len, long = L > 20;
    const cs = long ? [along(e, 197.8, 603), along(e, 207.8, 603)].sort((a, b) => a - b) : [L / 2];
    const f = fitOf(w), doors = model.doors!.filter((o) => o.wall === w);
    for (const c of cs) {
      let back = 1;
      while (back < 9 && d.roof.heightAt(...pt2(e, c, -back)) < q.y1 + 3.8) back += 0.25;
      const g = { w, c, back: Math.min(back + 0.5, long ? 7.8 : 9) };
      plan.gables.push(g);
      if (side === 'W') plan.west = g;
      openEave(d, e, c - HW, c + HW);
      f.crossings.push([c - HW, c + HW]);
      plan.brackets.push([w, c - HW - 0.55], [w, c + HW + 0.55]);
    }
    plan.brackets.push([w, 1.1], [w, L - 1.1]);
    const put = (c: number, win: Win, id: number, wide = false) => {
      if (doors.some((o) => Math.abs(o.s - c) < (o.w + win.w) / 2 + 0.5)) return;
      inset(city, w, c, y0 + 1.5, win, 1, win.w + 0.4, st.wall, id);
      plan.openings.push({ w, c, y: y0 + 1.5, hw: win.w / 2, h: win.h, wide });
    };
    put(long ? 5.0 : 3.3, pair, pairId);
    put(L - (long ? 5.0 : 3.3), pair, pairId);
    if (long) { put(L / 2, pair, pairId); for (const c of cs) put(c, broad, broadId, true); }
    for (const o of doors) plan.openings.push({ w, c: o.s, y: o.ground + o.rise, hw: o.w / 2 + 0.12, h: o.h + 0.12, door: o });
  }
  plans.set(model, plan);
}

function gable(k: MassSite, g: Gable, plan: Plan, i: number) {
  const m = k.m, e = g.w.e, c = g.c, E = k.mass.y1, st = g.w.style, brick = st.wall, lod = k.lod;
  const o = lod ? 0.16 : OUT, rear = o - THICK, sill = E - 1.35, foot = sill - 0.2;
  if (lod === 2) { farGable(k, g, plan); return; }
  const P = outline(lod === 0 ? 10 : lod === 1 ? 6 : 4).map(([s, y]): Q => [c + s, E + y]);
  const bw = 1.18, rowL = 1.5 * bw, rowB = sill - plan.trio.sill, rowT = rowB + plan.trio.floorH;

  m.paint(brick);
  if (lod < 2) {
    rect(m, e, c - HW, c - rowL, foot, rowT, o); rect(m, e, c + rowL, c + HW, foot, rowT, o);
    rect(m, e, c - HW, c + HW, rowT, E + SHOULDER, o);
  } else rect(m, e, c - HW, c + HW, foot, E + SHOULDER, o);
  const body: Q[] = [[c - HW + 0.7, E + SHOULDER], [c + HW - 0.7, E + SHOULDER], [c + NECK + 0.3, E + SPRING - 0.2], [c - NECK - 0.3, E + SPRING - 0.2]];
  const head = arc(c, E + SPRING, NECK, CROWN, lod === 0 ? 10 : lod === 1 ? 6 : 4);
  const upper = () => [body, head];
  for (const dir of [1, -1]) {
    const z = dir > 0 ? o : rear;
    for (const u of upper()) face(m, e, u, z, dir);
    const r = (a: number, b: number, lo: number, hi: number) => face(m, e, [[c + a, E + lo], [c + b, E + lo], [c + b, E + hi], [c + a, E + hi]], z, dir);
    r(-NECK - 0.3, NECK + 0.3, SPRING - 0.2, SPRING);
    r(-HW, -HW + 0.7, SHOULDER, SHOULDER + 0.12); r(HW - 0.7, HW, SHOULDER, SHOULDER + 0.12);
    if (dir < 0) r(-HW, HW, 0, SHOULDER);
  }
  for (const sg of [-1, 1]) m.faceTo([at(e, c + sg * HW, foot, 0), at(e, c + sg * HW, foot, o), at(e, c + sg * HW, E, o), at(e, c + sg * HW, E, 0)], e.tx * sg, 0, e.tz * sg);
  if (lod < 2) m.faceTo([at(e, c - HW, foot, 0), at(e, c + HW, foot, 0), at(e, c + HW, foot, o), at(e, c - HW, foot, o)], 0, -1, 0);

  const rw = HW - 0.15, ry = E + 0.75, top = E + 3.75;
  m.paint(k.detail.style.roof);
  for (const sg of [-1, 1]) m.faceTo([at(e, c + sg * rw, ry, rear), at(e, c, top, rear), at(e, c, top, -g.back), at(e, c + sg * rw, ry, -g.back)], 0, 1, 0);
  m.paint(brick);
  for (const sg of [-1, 1]) m.faceTo([at(e, c + sg * rw, E - 0.1, rear), at(e, c + sg * rw, E - 0.1, -2.5), at(e, c + sg * rw, ry, -2.5), at(e, c + sg * rw, ry, rear)], e.tx * sg, 0, e.tz * sg);
  m.faceTo([at(e, c - rw, ry, -g.back), at(e, c + rw, ry, -g.back), at(e, c, top, -g.back)], -e.nx, 0, -e.nz);

  if (plan.trioId) lay(m, e, c, sill, lod < 2 ? o : o + 0.06, plan.trio, plan.trioId, brick, 3, bw, i * 3);

  m.paint(STONE);
  if (lod === 2) { for (let j = 0; j + 1 < P.length; j++) { const [a, ya] = P[j], [b, yb] = P[j + 1]; if (b - a > 0.01) m.faceTo([at(e, a, ya, rear), at(e, b, yb, rear), at(e, b, yb, o), at(e, a, ya, o)], 0, 1, 0); } return; }
  const cop = P.map(([s, y]): Q => [s, y + 0.05]);
  strip(k, e, cop, 0.2, rear - 0.04, o + 0.06, lod === 0);
  for (const sg of [-1, 1]) block(k, e, c + sg * (HW - 0.35) - 0.41, c + sg * (HW - 0.35) + 0.41, E + SHOULDER - 0.3, E + SHOULDER + 0.18, rear - 0.05, o + 0.08);

  block(k, e, c - 1.95, c + 1.95, sill - 0.16, sill, o, o + 0.12);
  const dy = E + 2.85;
  face(m, e, [[c, dy - 0.3], [c + 0.26, dy], [c, dy + 0.3], [c - 0.26, dy]], o + 0.03);
  block(k, e, c - 0.13, c + 0.13, E + 1.72, E + 2.2, o, o + 0.38);

  const R = 1.95, sp = E - 0.2, deep = o + 0.34, n = lod ? 6 : 14;
  const inner = arc(c, sp, R, R, n);
  m.paint(dim(brick, 0.72));
  face(m, e, inner.map(([s, y]): Q => [s, Math.max(y, rowT)]), o + 0.012);
  m.paint(dim(brick, 0.5));
  for (let j = 0; j < n; j++) { const [a, ya] = inner[j], [b, yb] = inner[j + 1]; m.faceTo([at(e, a, ya, o), at(e, b, yb, o), at(e, b, yb, deep), at(e, a, ya, deep)], -e.tx * ((a + b) / 2 - c), sp - (ya + yb) / 2, -e.tz * ((a + b) / 2 - c)); }
  m.paint(dim(brick, 0.92));
  strip(k, e, arc(c, sp, R, R, n, 0.4), 0.4, o, deep);
  for (const sg of [-1, 1]) {
    m.paint(dim(brick, 0.92));
    block(k, e, sg < 0 ? c - R - 0.4 : c + R, sg < 0 ? c - R : c + R + 0.4, sill - 0.16, sp, o, deep);
    m.paint(dim(brick, 0.5));
    m.faceTo([at(e, c + sg * (R - 0.005), sill - 0.16, o), at(e, c + sg * (R - 0.005), sill - 0.16, deep), at(e, c + sg * (R - 0.005), sp, deep), at(e, c + sg * (R - 0.005), sp, o)], -e.tx * sg, 0, -e.tz * sg);
  }
  if (lod) return;
  m.paint(dim(brick, 0.48));
  for (const [x, y] of [[-0.55, 0.9], [0, 0.9], [0.55, 0.9], [-0.275, 1.22], [0.275, 1.22]] as Q[]) {
    const D: Q[] = [[c + x - 0.275, E + y], [c + x, E + y + 0.16], [c + x + 0.275, E + y], [c + x, E + y - 0.16]];
    for (let j = 0; j < 4; j++) { const [a, ya] = D[j], [b, yb] = D[(j + 1) % 4]; face(m, e, [[a, ya - 0.035], [b, yb - 0.035], [b, yb + 0.035], [a, ya + 0.035]], o + 0.03); }
  }
}

function farGable(k: MassSite, g: Gable, plan: Plan) {
  const m = k.m, e = g.w.e, c = g.c, E = k.mass.y1, o = 0.16, rear = o - THICK, brick = g.w.style.wall;
  const shape: Q[] = [[c - HW, E - 1.55], [c + HW, E - 1.55], [c + HW, E + SHOULDER], [c + NECK, E + SPRING + 0.5], [c, E + SPRING + CROWN], [c - NECK, E + SPRING + 0.5], [c - HW, E + SHOULDER]];
  m.paint(brick); face(m, e, shape, o); face(m, e, shape, rear, -1);
  m.paint(k.detail.style.roof);
  for (const sg of [-1, 1]) m.faceTo([at(e, c + sg * 3.15, E + 0.75, rear), at(e, c, E + 3.75, rear), at(e, c, E + 3.75, -g.back), at(e, c + sg * 3.15, E + 0.75, -g.back)], 0, 1, 0);
  if (plan.trioId) lay(m, e, c, E - 1.35, o + 0.08, plan.trio, plan.trioId, brick, 3, 1.18);
}

function surround(k: MassSite, p: Opening) {
  const m = k.m, e = p.w.e, brick = p.w.style.wall, head = p.y + p.h, rise = p.hw * 0.24, t = 0.34, n = k.lod ? 4 : 8;
  const z = p.door ? 0.19 : 0.03;
  m.paint(WHITE);
  face(m, e, arc(p.c, head, p.hw, rise, n), p.door ? 0.1 : 0.02);
  m.paint(dim(brick, 0.8));
  strip(k, e, arc(p.c, head, p.hw, rise, n, t), t, 0, z);
  m.paint(QUOIN);
  const keys = arc(p.c, head, p.hw, rise, 4), outer = arc(p.c, head, p.hw, rise, 4, t + 0.03);
  for (const j of k.lod ? [2] : [1, 2, 3]) {
    const [a, ya] = keys[j], [b, yb] = outer[j], w = j === 2 ? 0.12 : 0.085;
    face(m, e, [[a - w * 0.8, ya], [a + w * 0.8, ya], [b + w, yb], [b - w, yb]], z + 0.02);
  }
  if (k.lod) return;
  const lo = p.door ? Math.max(p.y, k.mass.y0 + 1.15) : p.y;
  for (const sg of [-1, 1]) {
    quoins(k, e, p.c + sg * p.hw, sg, lo, head - 0.22, 0, 0.28, 0.3, 0.12);
    block(k, e, sg < 0 ? p.c - p.hw - 0.32 : p.c + p.hw, sg < 0 ? p.c - p.hw : p.c + p.hw + 0.32, head - 0.22, head + 0.03, 0, z + 0.015);
  }
  if (!p.door) {
    block(k, e, p.c - p.hw - 0.15, p.c + p.hw + 0.15, p.y - 0.14, p.y, 0, 0.08);
    m.paint(WHITE);
    const parts = p.wide ? 3 : 2;
    for (let j = 1; j < parts; j++) { const s = p.c - p.hw + (2 * p.hw * j) / parts; block(k, e, s - 0.08, s + 0.08, p.y, head, 0, 0.03); }
    m.paint({ s: SURF.plain, c: 0x2b2a28 });
    rect(m, e, p.c - 0.4, p.c + 0.4, k.mass.y0 + 0.5, k.mass.y0 + 0.95, 0.09);
  }
}

function knee(k: MassSite, e: Edge, s: number, top: number, w: number) {
  const m = k.m, a = s - w / 2, b = s + w / 2, reach = 1.0, tip = top - 0.63, low = top - 1.7;
  const prof: Q[] = [[0, low], [0.22, low], [reach, tip - 0.22], [reach, tip], [0, top]];
  for (const [x, sg] of [[a, -1], [b, 1]] as Q[]) m.faceTo(prof.map(([o, y]) => at(e, x, y, o)), e.tx * sg, 0, e.tz * sg);
  m.faceTo([at(e, a, low, 0.22), at(e, b, low, 0.22), at(e, b, tip - 0.22, reach), at(e, a, tip - 0.22, reach)], e.nx, -1, e.nz);
  rect(m, e, a, b, tip - 0.22, tip, reach);
}

export default {
  id: 'osm:way/137480082',
  style(st) { st.cornice = 0; st.bands = false; st.feat.delete('brackets'); st.feat.delete('chimney'); },
  arrange,
  draw(k) {
    const plan = plans.get(k.model);
    if (!plan) return;
    plan.gables.forEach((g, i) => gable(k, g, plan, i));
    const m = k.m, E = k.mass.y1;
    if (plan.west) {
      const e = plan.west.w.e, s = plan.west.c - 2.9;
      m.paint(plan.west.w.style.wall).ebox(e, s - 0.38, s + 0.38, E - 0.2, E + 5.6, -1.2, -0.4, 1);
      if (k.lod < 2) m.paint(STONE).ebox(e, s - 0.46, s + 0.46, E + 5.45, E + 5.65, -1.28, -0.32);
    }
    if (k.lod === 2) return;
    for (const p of plan.openings) surround(k, p);
    m.paint(QUOIN);
    for (const w of k.detail.walls) {
      let s = -0.05;
      for (const p of [...plan.openings.filter((o) => o.w === w && o.door).sort((a, b) => a.c - b.c), null]) {
        const end = p ? p.c - p.hw : w.e.len + 0.05;
        if (end > s) block(k, w.e, s, end, k.mass.y0 + 1.12, k.mass.y0 + 1.3, 0, 0.1);
        if (p) s = p.c + p.hw;
      }
    }
    if (!k.lod) {
      m.paint({ s: SURF.wood, c: 0x4d4036 });
      for (const { q } of k.detail.roof.eaves) m.faceTo(q.map(([x, y, z]): P3 => [x, y - 0.19, z]), 0, -1, 0);
    }
    m.paint(BRACKET);
    if (!k.lod) for (const [w, s] of plan.brackets) for (const d of [-0.24, 0.24]) knee(k, w.e, s + d, E - 0.17, 0.2);
  },
} satisfies Site;
