import type { XZ } from '../../../core/data.ts';
import type { InteriorOpening } from '../api.ts';
import { BODY, Shell } from '../climb/clear-b-body.ts';
import { passes, straight } from '../climb/clear-b-doors.ts';
import { along, cutOf, on } from '../climb/closedoff-edit.ts';
import { partOf } from '../gen/apartments.ts';
import { headFor } from '../gen/ease.ts';
import { clamp, segDist } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Cut, Door, Plan, Wall } from '../plan.ts';
import { blockCuts } from './close.ts';

export const LEAST_DOOR = 1;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const idOf = (P: Plan, i: number) => partOf(P.rooms[i])?.unit.id ?? P.rooms[i].src.id;

function match(P: Plan, given: InteriorOpening[]) {
  const pairs: { o: InteriorOpening; d: Door; p: XZ; s: number }[] = [];
  for (const o of given) {
    const p = P.frame.toLocal(o.at[0], o.at[1]);
    for (const d of P.doors) {
      if (d.b < 0 || d.kind === 'exit' || d.kind === 'window') continue;
      const s = gap(p, d.at), named = o.between?.length === 2;
      if (named ? !(o.between!.includes(idOf(P, d.a)) && o.between!.includes(idOf(P, d.b))) : s > 2) continue;
      pairs.push({ o, d, p, s });
    }
  }
  const out = new Map<Door, { o: InteriorOpening; p: XZ }>(), used = new Set<InteriorOpening>();
  for (const q of pairs.sort((m, n) => m.s - n.s)) if (!out.has(q.d) && !used.has(q.o)) { out.set(q.d, q); used.add(q.o); }
  return out;
}

function lane(P: Plan, d: Door) {
  const g = P.grid, R = P.cellRoom;
  for (const dir of [1, -1]) for (let s = 0; s <= 0.6; s += g.cell / 2) {
    const x = d.at[0] + d.n[0] * s * dir, z = d.at[1] + d.n[1] * s * dir, c = R[g.idx(x, z)] ?? -1;
    if (s > 0.3 && c !== d.a && c !== d.b) break;
    for (let o = -0.2; o <= 0.21; o += g.cell / 2) {
      const k = g.idx(x - d.n[1] * o, z + d.n[0] * o);
      if (k >= 0 && (R[k] === d.a || R[k] === d.b)) { P.block[k] = 0; P.lanes.add(k); }
    }
  }
}

function through(P: Plan, d: Door) {
  const g = P.grid, side = (dir: number, i: number) => P.nearest(d.at[0] + d.n[0] * 0.6 * dir, d.at[1] + d.n[1] * 0.6 * dir, 1.2, (k) => P.free(k) && P.cellRoom[k] === i);
  const a = side(1, d.a), b = side(-1, d.b);
  if (a < 0 || b < 0) return false;
  const seen = new Set([a]), q = [a], far = d.w / 2 + 2;
  for (let h = 0; h < q.length; h++) {
    const k = q[h];
    if (k === b) return true;
    for (const m of [k - 1, k + 1, k - g.w, k + g.w]) if (!seen.has(m) && P.free(m) && Math.hypot(g.cx(m) - d.at[0], g.cz(m) - d.at[1]) < far) { seen.add(m); q.push(m); }
  }
  return false;
}

export function holdWidths(P: Plan, given: InteriorOpening[]) {
  if (!given.length) return;
  const sh = new Shell(P), held = new Set([P.root, ...P.wings]);
  let changed = false;
  for (const [d, { o, p }] of match(P, given)) {
    const A = P.rooms[d.a], B = P.rooms[d.b], w = d.wall, c = cutOf(d);
    if (!c || d.gap || w.gap) continue;
    if ((isCirculation(A.kind) && isCirculation(B.kind)) || [A, B].some((r) => r.kind === 'stairs' || r.kind === 'elevator')) continue;
    const want = Math.max(LEAST_DOOR, o.width);
    if (d.w - want < 0.03) continue;
    const near = segDist(p[0], p[1], w.a, w.b).d < 1;
    const was: Cut = { ...c }, old = { at: d.at, w: d.w, h: d.h };
    const h = o.height || d.kind !== 'open' ? d.h : Math.min(d.h, headFor(d.kind, want, Math.min(A.h, B.h)));
    const sound = () => straight(sh, d) || passes(sh, d, 0.65, BODY + 0.05);
    const before = through(P, d);
    for (const width of [want, want + 0.2, want + 0.4].filter((v) => v < old.w - 0.03)) {
      const mid = clamp(near ? along(w, p) : (was.t0 + was.t1) / 2, was.t0 + width / 2, was.t1 - width / 2), t0 = mid - width / 2, t1 = mid + width / 2;
      const filled = ([[was.t0, t0], [t1, was.t1]] as const).filter(([a, b]) => b - a > 0.005).map(([a, b]): [Wall, Cut] => [w, { ...c, t0: a, t1: b }]);
      const lanes = [...P.lanes].filter((k) => Math.hypot(P.grid.cx(k) - old.at[0], P.grid.cz(k) - old.at[1]) < old.w / 2 + 1);
      const cells = blockCuts(P, filled);
      for (const [k, l] of cells) if (held.has(k)) { P.block[k] = 0; if (l) P.lanes.add(k); }
      Object.assign(c, { t0, t1, y1: h }); Object.assign(d, { at: on(w, mid), w: width, h });
      sh.changed(w);
      lane(P, d);
      if (sound() && (!before || through(P, d))) { changed = true; break; }
      Object.assign(c, was); Object.assign(d, old); sh.changed(w);
      for (const [k] of cells) P.block[k] = 0;
      lane(P, d);
      for (const k of lanes) { P.block[k] = 0; P.lanes.add(k); }
    }
  }
  if (!changed) return;
  P.reach = P.flood(P.starts().filter((k) => k >= 0));
  const lost = (q: XZ) => !P.reach[P.grid.idx(q[0], q[1])];
  for (const r of P.rooms) if (r.reached && lost(r.spot)) r.spot = P.spotNear(r.spot[0], r.spot[1], r.i, 4) ?? r.spot;
  for (const l of P.links) if (lost(l.spot)) l.spot = P.spotNear(l.spot[0], l.spot[1], l.room, 4) ?? l.spot;
}
