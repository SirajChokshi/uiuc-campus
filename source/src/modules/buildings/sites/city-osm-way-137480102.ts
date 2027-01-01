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

const STONE: Surf = { s: SURF.dressed, c: 0xd2cbb9 };
const WHITE: Surf = { s: SURF.plain, c: 0xebe8e0 };
const WW = 2.9, JAMB = 0.42, LO = 1.35, LOH = 2.75, HI = 5.3, HIH = 2.5, RISE = 0.32;

interface Bay { e: Edge; c: number; low: boolean; from: number; door?: Door }
interface Dormer { e: Edge; c: number; y: number }
interface Plan { bays: Bay[]; dormers: Dormer[]; brackets: [Edge, number][]; south?: Edge; attic: Win; atticId: number; brick: Surf }
const plans = new WeakMap<Model, Plan>();

function arrange(city: City, model: Model) {
  const mi = model.masses.findIndex((q) => q.part === 0), q = model.masses[mi], d = model.detail![mi], st = d.style, y0 = q.y0, like = st.win;
  const common = { cols: 3, rows: 2, frameW: 0.09, frame: WHITE.c, trim: STONE.c, trimBits: TRIM.transom, base: model.base };
  const low = glazing(like, WW, LOH, common, 0.1), high = glazing(like, WW, HIH, common, 0.1);
  const lowId = city.addStyle(low), highId = city.addStyle(high);
  const attic = glazing(like, 1.3, 1.15, { cols: 2, rows: 2, frameW: 0.08, frame: WHITE.c, trim: STONE.c, trimBits: TRIM.surround }, 0.25);
  const plan: Plan = { bays: [], dormers: [], brackets: [], attic, atticId: city.addStyle(attic), brick: st.wall };
  st.win = { ...like, mode: MODE.none };
  d.ids.set(st, [0, 0, 0]); d.winId = 0;

  const seen = new Set<string>();
  for (const w of d.walls) {
    const side = sideOf(w.e);
    if (seen.has(side)) continue;
    seen.add(side);
    const ws = d.walls.filter((x) => sideOf(x.e) === side).sort((a, b) => along(w.e, ...a.e.a) - along(w.e, ...b.e.a));
    const E = edgeAB(ws[0].e.a, ws[ws.length - 1].e.b), n = 7, pitch = (E.len - 1.6) / n;
    const doors = model.doors!.filter((o) => o.mass === mi && sideOf(o.wall.e) === side);
    for (let i = 0; i < n; i++) {
      const [x, z] = pt2(E, 0.8 + (i + 0.5) * pitch);
      const host = ws.find((h) => { const s = along(h.e, x, z); return s >= 0 && s <= h.e.len; }) ?? w;
      const c = Math.min(host.e.len - WW / 2 - 0.6, Math.max(WW / 2 + 0.6, along(host.e, x, z)));
      const run = host.runs.find((r) => c >= r.s0 && c <= r.s1) ?? host.runs[0];
      const from = Math.max(y0 + 1.1, run.hide);
      const door = doors.find((o) => o.wall === host && Math.abs(o.s - c) < o.w / 2 + WW / 2 + 0.5);
      const hasLow = !door && from <= y0 + LO;
      if (hasLow) inset(city, host, c, y0 + LO, low, 1, WW + 0.2, st.wall, lowId);
      inset(city, host, c, y0 + HI, high, 1, WW + 0.2, st.wall, highId);
      plan.bays.push({ e: host.e, c, low: hasLow, from: hasLow ? from : door ? Math.max(from, door.ground + door.rise + door.h + 0.54) : from, door });
      if (i === 1 || i === n - 2) plan.dormers.push({ e: E, c: 0.8 + (i + 0.5) * pitch + (i === 1 ? -0.6 : 0.6), y: d.roof.heightAt(...pt2(E, 0.8 + (i + 0.5) * pitch, -0.9)) });
    }
    for (let i = 0; i <= n; i++) plan.brackets.push([E, 0.8 + i * pitch]);
    if (side === 'S') plan.south = E;
  }
  plans.set(model, plan);
}

function portal(k: MassSite, o: Door) {
  const m = k.m, e = o.wall.e, hw = o.w / 2 + 0.14, y = o.ground + o.rise, top = y + o.h + 0.14;
  m.paint(STONE);
  block(k, e, o.s - hw - 0.35, o.s - hw, o.ground - 0.2, top, 0, 0.2);
  block(k, e, o.s + hw, o.s + hw + 0.35, o.ground - 0.2, top, 0, 0.2);
  block(k, e, o.s - hw - 0.42, o.s + hw + 0.42, top, top + 0.4, 0, 0.24);
}

function bay(k: MassSite, b: Bay, brick: Surf) {
  const m = k.m, e = b.e, c = b.c, y0 = k.mass.y0, hw = WW / 2, head = y0 + HI + HIH, spring = head - 0.12;
  const a = c - hw, z = c + hw, lo = b.from, mid = y0 + HI;
  m.paint(STONE);
  if (k.lod) {
    rect(m, e, a - JAMB, a, lo, head, 0.04); rect(m, e, z, z + JAMB, lo, head, 0.04);
    rect(m, e, a - JAMB, z + JAMB, head, head + 0.35, 0.04);
    if (lo < mid) rect(m, e, a, z, mid - 0.15, mid, 0.04);
    return;
  }
  for (const sg of [-1, 1]) {
    const s = c + sg * hw;
    block(k, e, sg < 0 ? s - 0.3 : s, sg < 0 ? s : s + 0.3, lo, head, 0, 0.06);
    for (let y = lo + 0.3; y < head - 0.4; y += 0.9) block(k, e, sg < 0 ? s - 0.55 : s + 0.3, sg < 0 ? s - 0.3 : s + 0.55, y, y + 0.42, 0, 0.06);
  }
  const inner = arc(c, spring, hw, RISE, 8), outer = arc(c, spring, hw, RISE, 8, 0.32);
  for (let i = 0; i < 8; i++) face(m, e, [inner[i], inner[i + 1], outer[i + 1], outer[i]], 0.07);
  strip(k, e, outer, 0.01, 0, 0.07);
  rect(m, e, a - 0.3, a, head, head + 0.2, 0.065); rect(m, e, z, z + 0.3, head, head + 0.2, 0.065);
  if (lo < mid - 0.2) block(k, e, a, z, mid - 0.16, mid, 0, 0.1);
  if (b.low) {
    block(k, e, a, z, y0 + LO - 0.16, y0 + LO, 0, 0.1);
    block(k, e, a, z, y0 + LO + LOH, y0 + LO + LOH + 0.22, 0, 0.06);
    m.paint(dim(brick, 1.08));
    rect(m, e, a, z, y0 + LO + LOH + 0.22, mid - 0.16, 0.02);
  }
  m.paint(WHITE);
  for (const [y, h] of b.low ? [[y0 + LO, LOH], [mid, HIH - 0.12]] : [[mid, HIH - 0.12]]) for (const j of [1, 2]) {
    const s = a + (WW * j) / 3;
    block(k, e, s - 0.07, s + 0.07, y, y + h, 0, 0.03);
  }
}

function dormer(k: MassSite, D: Dormer, plan: Plan, i: number) {
  const m = k.m, e = D.e, c = D.c, hw = 1.3, f = -0.9, back = -6.2, foot = D.y - 0.8, head = D.y + 1.75, top = head + 0.95;
  const F = edgeAB(pt2(e, 0, f), pt2(e, e.len, f));
  m.paint(plan.brick);
  face(m, F, [[c - hw, foot], [c + hw, foot], [c + hw, head], [c, top], [c - hw, head]], 0);
  if (plan.atticId) lay(m, F, c, D.y + 0.35, k.lod ? 0.06 : 0.02, plan.attic, plan.atticId, plan.brick, 1, plan.attic.w + 0.5, i);
  for (const sg of [-1, 1]) {
    m.paint(plan.brick).faceTo([at(e, c + sg * hw, foot, f), at(e, c + sg * hw, foot, back), at(e, c + sg * hw, head, back), at(e, c + sg * hw, head, f)], e.tx * sg, 0, e.tz * sg);
    const ov = k.lod === 2 ? 0 : 0.2, A = at(e, c + sg * (hw + ov), head - ov * 0.7 + 0.05, f + ov), P = at(e, c, top + 0.05, f + ov);
    m.paint(k.detail.style.roof).faceTo([A, P, at(e, c, top + 0.05, back), at(e, c + sg * (hw + ov), A[1], back)], 0, 1, 0);
    if (k.lod === 0) {
      m.paint(STONE).faceTo([A, P, [P[0], P[1] - 0.16, P[2]], [A[0], A[1] - 0.16, A[2]]], e.nx, 0, e.nz);
      m.faceTo([A, P, at(e, c, top, f), at(e, c + sg * (hw + ov), A[1] - 0.05, f)], 0, -1, 0);
    }
  }
}

function atticBlock(k: MassSite, e: Edge, brick: Surf) {
  const m = k.m, s0 = along(e, 146, 631), s1 = along(e, 158, 631), y0 = k.mass.y1 - 0.1, y1 = k.detail.roof.flatY + 0.15, back = -6.5;
  m.paint(brick);
  rect(m, e, s0, s1, y0, y1, 0.02);
  for (const [s, sg] of [[s0, -1], [s1, 1]] as Q[]) m.faceTo([at(e, s, y0, 0.02), at(e, s, y0, back), at(e, s, y1, back), at(e, s, y1, 0.02)], e.tx * sg, 0, e.tz * sg);
  m.paint(k.detail.style.deck).faceTo([at(e, s0, y1, 0.02), at(e, s1, y1, 0.02), at(e, s1, y1, back), at(e, s0, y1, back)], 0, 1, 0);
  if (k.lod < 2) { m.paint(STONE); block(k, e, s0 - 0.05, s1 + 0.05, y1 - 0.2, y1 + 0.05, -0.3, 0.1); }
}

export default {
  id: 'osm:way/137480102',
  style(st) { st.cornice = 0; st.bands = false; st.feat.delete('brackets'); },
  arrange,
  draw(k) {
    const plan = plans.get(k.model);
    if (!plan) return;
    if (k.mass.part === 1) {
      const y = k.mass.y1 + 0.04;
      k.m.paint({ s: SURF.membrane, c: 0x767b7e }).faceTo([[135.1, y, 636], [166.5, y, 636], [166.5, y, 648.0], [135.2, y, 648.2]], 0, 1, 0);
      return;
    }
    if (k.mass.part !== 0) return;
    if (plan.south) atticBlock(k, plan.south, plan.brick);
    plan.dormers.forEach((D, i) => dormer(k, D, plan, i));
    const m = k.m, E = k.mass.y1;
    m.paint(plan.brick).box(166.6, E, 607.5, 0.9, 4.0, 1.2);
    if (k.lod === 2) return;
    for (const b of plan.bays) bay(k, b, plan.brick);
    for (const o of k.doors) portal(k, o);
    if (k.lod) return;
    m.paint(STONE);
    for (const [e, s] of plan.brackets) {
      if (e === plan.south) continue;
      for (const d of [-0.18, 0.18]) bracket(k, e, s + d, E - 0.68, 0.6, 0.75, 0.13);
    }
  },
} satisfies Site;
