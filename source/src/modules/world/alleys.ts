
import type { Bounds, Building, Entrance, XZ } from '../../core/data.ts';
import type { AlleyFurniture } from './api.ts';
import type { Edge } from './graph.ts';
import { hwAt, type Street } from './layout.ts';
import type { Model } from './model.ts';
import type { Barrier, Item } from './props.ts';
import { Grid, area, bbox, chunkId, clamp, dist, edgeDist, hashStr, inPoly, lerp, push, rng, segDist } from './util.ts';
import { edgeKey, placeSeed } from './place-seed.ts';

export const PEN_W = 1.6, PEN_D = 1.15;
const WING = -0.3;
export const MOUTH = 0.5;
export const LIP = 0.15;
const SERVED = 26;
const APART = 28;

const HOMES = /^(residential|house|greek_house)$/;
const CAMPUS = /^(academic|dorm|library|dining|research|hospital|medical|arena|stadium)$/;
const DRESSED = [-1050, -380, -110, -240];

export const ofAlley = (q: { id: string }) => q.id.startsWith('alley:');

export interface Carts { x: number; z: number; yaw: number }
export interface Pen { it: Item; fence: Barrier; st: Street; s: number; side: number; x: number; z: number; yaw: number; carts?: Carts }
export interface Run { fence: Barrier; line: [XZ, XZ]; st: Street; carts?: Carts }
export interface Alleys { streets: Set<Street>; pens: Pen[]; runs: Run[]; byStreet: Map<Street, Pen[]>; carts: Map<Barrier, Carts> }

interface Home { b: Building; box: Bounds; size: number; doors: Entrance[] }
interface Disc { x: number; z: number; r: number }

const isAlley = (e: Edge) => e.cls === 'drive' && e.rank < 3 && e.tags.service === 'alley';

export function beforeDoor(e: Entrance, x: number, z: number, pad = 0) {
  const dx = x - e.at[0], dz = z - e.at[1];
  if (Math.abs(dx) > 16 || Math.abs(dz) > 16) return false;
  if (!Number.isFinite(e.yaw)) return Math.hypot(dx, dz) < 4 + pad;
  const fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw), f = dx * fx + dz * fz;
  const wide = /garage|gate|loading|storefront/.test(e.kind ?? '') || e.door === 'overhead';
  const half = Math.max((e.width ?? 1.2) / 2 + 1, wide ? 2.8 : e.main ? 2.6 : 1.8);
  return f > -1 && f < (wide ? 12 : e.main ? 10 : 7) + pad && Math.abs(dz * fx - dx * fz) < half + pad;
}

export function inPen(p: { x: number; z: number; yaw: number }, u: number, v: number): XZ {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return [p.x + u * c + v * s, p.z - u * s + v * c];
}

export const stands = (p: Pen) => !p.it.off && !p.fence.off && Math.hypot(p.it.x - p.x, p.it.z - p.z) < 0.3;

const gapTo = (q: Bounds, x: number, z: number) => Math.hypot(Math.max(q.minX - x, 0, x - q.maxX), Math.max(q.minZ - z, 0, z - q.maxZ));

export function lawnAt(M: Model, x: number, z: number) {
  const q = M.zones.at(x, z);
  if (q && (q.a.kind !== 'grass' || q.patch || q.front || q.a.landmark || q.s.key !== 'grass')) return false;
  return !M.L.band(x, z) && M.fronts.lift(x, z) < 0;
}

export function dressAlleys(M: Model) {
  const list = M.L.streets.filter((st) => isAlley(st.e) && !st.e.hidden && !st.e.bridge && !st.prof && !st.inLot && st.e.line.len - st.end[0].trim - st.end[1].trim >= 6);
  if (!list.length || !M.input.buildings.some((b) => HOMES.test(b.kind))) return;
  const F = M.F, L = M.L, W = M.input.bounds, plan: Alleys = { streets: new Set(), pens: [], runs: [], byStreet: new Map(), carts: new Map() };
  const homes = new Grid<Home>(32), discs = new Grid<Disc>(16), lines = new Grid<[XZ, XZ]>(16), bins = new Grid<XZ>(32);
  const disc = (x: number, z: number, r: number) => discs.add({ x, z, r }, x - r, z - r, x + r, z + r);
  const line = (p: XZ[]) => { for (let i = 1; i < p.length; i++) lines.add([p[i - 1], p[i]], p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]); };
  for (const b of M.input.buildings) {
    const r = b.polygon?.[0];
    if (!(r?.length >= 3)) continue;
    const box = bbox(r);
    homes.addB({ b, box, size: Math.abs(area(r)), doors: (b.entrances ?? []).filter((e) => e?.at) }, box);
  }

  const runs: Street[] = [];
  for (const st of list) {
    const e = st.e, [mx, mz] = e.line.pt(e.line.len / 2);
    if (mx > DRESSED[0] && mx < DRESSED[2] && mz > DRESSED[1] && mz < DRESSED[3]) continue;
    let lived = 0, campus = 0, other = 0;
    for (const h of homes.near(mx, mz, 40)) {
      if (gapTo(h.box, mx, mz) > 40) continue;
      if (HOMES.test(h.b.kind)) lived++; else if (CAMPUS.test(h.b.kind)) campus++; else if (h.b.kind !== 'utility' && h.b.kind !== 'canopy') other++;
    }
    if (!lived || campus > 1 || other > lived) continue;
    plan.streets.add(st);
    if (e.line.len - st.end[0].trim - st.end[1].trim >= 14 && !st.side[0].curb && !st.side[1].curb) runs.push(st);
  }
  if (!plan.streets.size) return;
  M.alleys = plan;

  const mapped = new Map<string, XZ>();
  for (const it of F.items) {
    if (it.kind === 'manhole') continue;
    disc(it.x, it.z, it.fixed || it.kind === 'fountain' ? (it.size ?? 3) + 1 : /shelter/.test(it.kind) ? 5 : /rack/.test(it.kind) ? 3.5 : /bench|picnic|cabinet|dumpster|statue|sculpture|cafe|kiosk|board/.test(it.kind) ? 1.8 : 0.6);
    if (it.kind === 'dumpster') bins.add([it.x, it.z], it.x, it.z);
  }
  for (const p of M.input.props) {
    if (!p?.at) continue;
    if (p.points?.length) { if (p.points.length > 1 && !/power|minor_line|cable/.test(p.kind)) line(p.points); continue; }
    mapped.set(p.id, p.at);
    if (p.kind === 'tree') disc(p.at[0], p.at[1], 0.9);
    else if (p.landmark) disc(p.at[0], p.at[1], (p.radius ?? 3) + 4);
    else if (!/lamp|meter|signal|sign|crossing|manhole/.test(p.kind)) disc(p.at[0], p.at[1], /gate|entrance|shelter|bus_stop|mural|billboard|tower|pylon|share|motorcycle/.test(p.kind) ? 5 : 1.5);
  }
  for (const s of M.input.sites ?? []) { const at = s.at ?? (s.prop_id ? mapped.get(s.prop_id) : undefined); if (at) disc(at[0], at[1], (s.r || 3) + 2); }
  for (const s of M.input.stops) if (s?.at) disc(s.at[0], s.at[1], 6);
  for (const b of F.barriers) line(b.pts);

  const open = (own: Edge, x: number, z: number, r: number, wall: number) => {
    if (x < W.minX + 10 || x > W.maxX - 10 || z < W.minZ + 10 || z > W.maxZ - 10) return false;
    if (discs.some(x, z, r, (d) => Math.hypot(d.x - x, d.z - z) < d.r + r)) return false;
    if (lines.some(x, z, r + 1.2, ([a, b]) => segDist(x, z, a, b) < r + 1.2)) return false;
    if (!lawnAt(M, x, z) || M.cuts?.clears(x, z, r + 2)) return false;
    for (const h of M.g.near(x, z, 18 + r, (e) => e !== own && (!e.hidden || e.layer >= 0))) {
      const e = h.e, gap = h.d - e.hw;
      if (e.cls === 'rail' ? gap < 8 + r : e.cls !== 'drive' ? gap < 0.8 + r : e.rank >= 3 ? gap < 8 + r : isAlley(e) ? gap < 0.4 + r : gap < 1 + r) return false;
    }
    if (L.onRoad(x, z, 0.3)) return false;
    for (const h of homes.near(x, z, 16 + r)) {
      const g = gapTo(h.box, x, z), need = wall + (h.b.landmark ? 8 : 0);
      if (g > Math.max(need, 14 + r)) continue;
      if (g < need && (inPoly(h.b.polygon, x, z) || edgeDist(h.b.polygon, x, z) < need)) return false;
      for (const e of h.doors) if (beforeDoor(e, x, z, r)) return false;
    }
    return true;
  };
  const behind = (st: Street, s: number, side: number): [Home, number] | null => {
    for (let o = 0.5; o <= SERVED; o += o < 10 ? 0.75 : 2) {
      const [x, z] = st.e.line.pt(s, side * (st.e.hw + o));
      for (const h of homes.at(x, z)) if (gapTo(h.box, x, z) === 0 && inPoly(h.b.polygon, x, z)) return [h, o];
    }
    return null;
  };
  const serves = (h: Home) => !h.b.landmark && (HOMES.test(h.b.kind) || (h.b.kind === 'utility' && h.size < 90));
  const fence = (id: string, pts: XZ[], h: number) => {
    const b: Barrier = { id, kind: 'wood', pts, h, tags: { barrier: 'fence', fence_type: 'wood', inferred: 'height,position' } };
    F.barriers.push(b); push(F.barByChunk, chunkId(pts[0][0], pts[0][1]), b);
    line(pts);
    return b;
  };
  const span = (st: Street) => {
    const m = (k: 0 | 1) => st.end[k].trim + (st.end[k].next && isAlley(st.end[k].next!.st.e) ? 2 : 6);
    return [m(0), st.e.line.len - m(1)];
  };

  for (const st of runs) {
    const e = st.e, [lo, hi] = span(st), R = rng(hashStr(`pen:${e.road.id}:${edgeKey(e)}`) ^ M.input.seed);
    if (hi - lo < 2) continue;
    const n = Math.max(1, Math.round((hi - lo) / 50)), reach = Math.max(12, (hi - lo) / n / 2);
    let side = R() < 0.5 ? 1 : -1;
    for (let i = 0; i < n; i++, side = -side) {
      const want = lerp(lo, hi, (i + 0.25 + R() * 0.5) / n);
      search: for (let k = 0; k * 1.5 <= reach; k++) for (const sd of [side, -side]) {
        const s = want + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 3;
        if (s < lo || s > hi) continue;
        const [cx, cz, dx, dz] = e.line.at(s), nx = -dz * sd, nz = dx * sd, o = hwAt(st, s) + MOUTH + PEN_D;
        const c: XZ = [cx + nx * o, cz + nz * o], frame = { x: c[0], z: c[1], yaw: Math.atan2(nx, nz) };
        if (bins.some(c[0], c[1], APART, (b) => dist(b, c) < APART)) continue;
        const a = e.line.at(Math.max(0, s - 3)), b = e.line.at(Math.min(e.line.len, s + 3));
        if (a[2] * b[2] + a[3] * b[3] < 0.995) continue;
        const ring = [inPen(frame, -PEN_W, -PEN_D), inPen(frame, -PEN_W, PEN_D), inPen(frame, PEN_W, PEN_D), inPen(frame, PEN_W, -PEN_D)];
        const walls = [inPen(frame, -PEN_W, WING), ring[1], ring[2], inPen(frame, PEN_W, WING)];
        const y = M.t.at(c[0], c[1]);
        if (ring.some((p) => Math.abs(M.t.at(p[0], p[1]) - y) > 0.18)) continue;
        if (!open(e, c[0], c[1], 1.4, 2.2) || !ring.every((p) => open(e, p[0], p[1], 0.3, 1))) continue;
        if (![0, -6, 6].some((q) => { const h = behind(st, clamp(s + q, 0, e.line.len), sd); return !!h && serves(h[0]); })) continue;
        const id = `alley:${plan.pens.length}`, it: Item = { id, kind: 'dumpster', x: c[0], y: y + (M.zones.at(c[0], c[1])?.lift ?? 0), z: c[1], yaw: frame.yaw, inferred: true };
        F.items.push(it); push(F.byChunk, chunkId(c[0], c[1]), it);
        const way = placeSeed(c[0], c[1]) % 2 ? -1 : 1, [kx, kz] = inPen(frame, way * (PEN_W + 1.25), -0.3);
        const carts = open(e, kx, kz, 0.9, 1.6) ? { x: kx, z: kz, yaw: frame.yaw } : undefined;
        const pen: Pen = { it, fence: fence(id, walls, 1.8), st, s, side: sd, ...frame, carts };
        plan.pens.push(pen); push(plan.byStreet, st, pen);
        if (carts) plan.carts.set(pen.fence, carts);
        bins.add(c, c[0], c[1]); disc(c[0], c[1], 3.6);
        break search;
      }
    }
  }

  for (const st of runs) {
    const e = st.e, [lo, hi] = span(st), R0 = hashStr(`fence:${e.road.id}:${edgeKey(e)}`) ^ M.input.seed, next = new Map<Home, number>();
    for (const side of [-1, 1]) for (let s = lo + 1; s < hi; s += 4) {
      const host = behind(st, s, side);
      if (!host || s < (next.get(host[0]) ?? -1)) continue;
      const [h, gap] = host;
      next.set(h, Infinity);
      const H = rng(R0 ^ hashStr(h.b.id) ^ Math.round(s)), roll = H(), set = 1.4 + H(), tall = H(), bins = H();
      if (!serves(h) || !HOMES.test(h.b.kind) || gap < 4.5 || roll > 0.85) continue;
      let u0 = Infinity, u1 = -Infinity;
      for (const q of h.b.polygon[0]) { const u = e.line.project(q[0], q[1])[0]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); }
      const len = Math.min(u1 - u0 + 2, 16), mid = u1 - u0 > 24 ? s + len / 2 : (u0 + u1) / 2, from = Math.max(lo, mid - len / 2), to = Math.min(hi, mid + len / 2);
      if (u1 - u0 > 24) next.set(h, s + 26);
      if (to - from < 5) continue;
      const off = Math.min(set, gap - 2.8), o = side * (e.hw + off);
      let best: [number, number] = [0, 0], start = -1;
      const steps = Math.ceil(to - from), step = (to - from) / steps;
      for (let k = 0; k <= steps + 1; k++) {
        const t = from + step * k, ok = k <= steps && open(e, ...e.line.pt(t, o), 0.4, 2.4);
        if (ok && start < 0) start = t;
        if (!ok && start >= 0) { if (t - step - start > best[1] - best[0]) best = [start, t - step]; start = -1; }
      }
      const run = best[1] - best[0];
      if (run < 4.5) continue;
      const a = e.line.pt(best[0], o), b = e.line.pt(best[1], o), m = e.line.pt((best[0] + best[1]) / 2, o);
      if (segDist(m[0], m[1], a, b) > 0.2 || Math.abs(M.t.at(a[0], a[1]) - M.t.at(b[0], b[1])) > run * 0.08) continue;
      const back = (t: number) => {
        let d = 0;
        while (d < 10 && open(e, ...e.line.pt(t, side * (e.hw + off + d + 1)), 0.4, 1.2)) d++;
        return d >= 2 ? [e.line.pt(t, side * (e.hw + off + d))] : [];
      };
      const pts = [...back(best[0]), a, b, ...back(best[1])];
      if (pts.length < 3) continue;
      let carts: Carts | undefined;
      if (bins < 0.5) {
        const t = bins < 0.25 ? best[0] - 1.8 : best[1] + 1.8, [, , dx, dz] = e.line.at(t), [x, z] = e.line.pt(t, side * (e.hw + 1.3));
        if (t > lo && t < hi && open(e, x, z, 0.9, 1.6)) carts = { x, z, yaw: Math.atan2(-dz * side, dx * side) };
      }
      plan.runs.push({ fence: fence(`alley:f${plan.runs.length}`, side < 0 ? pts : pts.reverse(), (h.b.kind === 'house' ? tall < 0.8 : tall < 0.3 && gap - off > 5) ? 1.8 : 1.2), line: side < 0 ? [a, b] : [b, a], st, carts });
      if (carts) { disc(carts.x, carts.z, 1); plan.carts.set(plan.runs[plan.runs.length - 1].fence, carts); }
    }
  }
}

export interface Around {
  taken(x: number, z: number, r: number): boolean;
  trunks(a: XZ, b: XZ, r: number): boolean;
}

export function clearAlleys(M: Model, around: Around) {
  const A = M.alleys, out: number[] = [];
  if (!A) return out;
  const gone = new Set<object>(), along = (b: Barrier, r: number) => b.pts.some((p, i) => {
    if (!i) return false;
    const q = b.pts[i - 1], n = Math.max(1, Math.ceil(dist(p, q) / 1.5));
    if (around.trunks(q, p, r)) return true;
    for (let k = 0; k <= n; k++) if (around.taken(lerp(q[0], p[0], k / n), lerp(q[1], p[1], k / n), r)) return true;
    return false;
  });
  for (const p of A.pens) if (!stands(p) || around.taken(p.x, p.z, 1.6) || around.trunks(inPen(p, -0.4, 0), inPen(p, 0.4, 0), 1.9) || along(p.fence, 0.5)) { gone.add(p.it); gone.add(p.fence); }
  const crowded = (c?: Carts) => !!c && (around.taken(c.x, c.z, 0.8) || around.trunks([c.x, c.z], [c.x, c.z], 0.8));
  for (const p of A.pens) if (crowded(p.carts)) { gone.add(p.it); gone.add(p.fence); }
  for (const { fence, carts } of A.runs) if (!fence.off && (along(fence, 0.6) || crowded(carts))) gone.add(fence);
  if (!gone.size) return out;
  out.push(...M.F.clear((it) => gone.has(it)));
  for (const i of M.F.clearBarriers((b) => gone.has(b))) out.push(M.F.items.length + i);
  return out;
}

export function alleyGround(M: Model) {
  const grid = new Grid<{ x: number; z: number; yaw: number; sx: number; sy: number; sz: number }>(16);
  const cover = (x: number, z: number, yaw: number, sx: number, sz: number) => { const R = Math.hypot(sx, sz) / 2 + 6; grid.add({ x, z, yaw, sx, sy: 0, sz }, x - R, z - R, x + R, z + R); };
  for (const p of M.alleys?.pens ?? []) if (stands(p)) cover(...inPen(p, 0, (LIP - MOUTH) / 2), p.yaw, 2 * (PEN_W + LIP) + 0.3, 2 * PEN_D + LIP + MOUTH + 0.3);
  for (const st of M.alleys?.streets ?? []) {
    const e = st.e, lo = st.end[0].trim + 1, hi = e.line.len - st.end[1].trim - 1, n = Math.ceil((hi - lo) / 6);
    for (let i = 0; i < n; i++) {
      const s = lerp(lo, hi, (i + 0.5) / n), [x, z, dx, dz] = e.line.at(s);
      cover(x, z, Math.atan2(-dx, -dz), 2 * hwAt(st, s) + 0.8, (hi - lo) / n + 0.4);
    }
  }
  return (x: number, z: number) => grid.at(x, z);
}

export function alleyFurniture(M: Model): AlleyFurniture {
  const out = { fences: [] as XZ[][], taken: [] as { x: number; z: number; yaw: number; w: number; d: number }[], ...(M.input.lentBins && { bins: [] as { x: number; z: number; yaw: number; w: number; d: number }[] }) };
  for (const p of M.alleys?.pens ?? []) if (stands(p)) { out.fences.push(p.fence.pts); out.taken.push({ x: p.x, z: p.z, yaw: p.yaw, w: 2 * PEN_W, d: 2 * PEN_D }); }
  for (const { fence } of M.alleys?.runs ?? []) if (!fence.off) out.fences.push(fence.pts);
  for (const [fence, c] of M.alleys?.carts ?? []) if (!fence.off) { const t = { ...c, w: 1.6, d: 0.9 }; out.taken.push(t); out.bins?.push(t); }
  return out;
}
