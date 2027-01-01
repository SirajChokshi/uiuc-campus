import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { inPoly, inRect, overlaps, polyArea, rectOf, type Frame2, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import { Partition } from '../partition.ts';
import type { Plan } from '../plan.ts';
import { cover } from './beside-sheet.ts';
import { isDrum, stripsOf } from './tall-plan.ts';
import { coredOf, droppedAt, droppedDown, droppedUp, onCoreLanding } from './staircore-plan.ts';

const shafts = (f: InteriorFloor, frame: Frame2) => (coredOf(f)?.held ?? []).flatMap((p) => (isDrum(f, p) ? stripsOf(frame.polyToLocal(p), 0.2).map((r) => ({ x0: r.x0 + 0.1, z0: r.z0 + 0.1, x1: r.x1 - 0.1, z1: r.z1 - 0.1 })).filter((r) => r.x1 > r.x0 && r.z1 > r.z0) : cover(frame.polyToLocal(p), 0.5).map((r) => ({ x0: r.x0 - 0.12, z0: r.z0 - 0.12, x1: r.x1 + 0.12, z1: r.z1 + 0.12 }))));

function cut(poly: Polygon, holes: Rect[]): Polygon[] | null {
  const box = rectOf(poly[0]), near = holes.filter((h) => overlaps(h, box));
  if (!near.length) return null;
  const Q = new Partition(poly, near.flatMap((h) => [h.x0, h.x1]), near.flatMap((h) => [h.z0, h.z1]));
  const label = Q.pieces.map((q) => (near.some((h) => inRect(h, q.cx, q.cz)) ? -1 : 0));
  if (!label.includes(-1)) return null;
  return (Q.merge(label).get(0) ?? []).filter((p) => polyArea(p) > 0.5).sort((a, b) => polyArea(b) - polyArea(a));
}

export function keepCores(L: InteriorLayout, i: number, frame: Frame2) {
  const f = L.floors[i], c = coredOf(f);
  if (!c) return;
  const holes = shafts(f, frame);
  let hit = false;
  const rooms = f.rooms.flatMap((r): InteriorRoom[] => {
    if (!r?.polygon?.[0]?.length) return [r];
    const left = cut(frame.polyToLocal(r.polygon), holes);
    if (!left) return [r];
    hit = true;
    return left.map((p, n) => ({ ...r, id: n ? `${r.id}-c${n}` : r.id, polygon: frame.polyToWorld(p) }));
  });
  if (hit) f.rooms = rooms;
  const drop = (g: InteriorFloor | undefined) => {
    if (!g?.links?.length) return;
    const keep = g.links.filter((l) => !l?.at || l.kind === 'elevator' || !droppedUp(g, l.at));
    if (keep.length !== g.links.length) g.links = keep;
  };
  drop(f); drop(L.floors[i - 1]);
}

export function coreServes(p: Plan, part: Uint8Array) {
  const c = coredOf(p.floor);
  return !!c?.doors.some((d) => {
    const [x, z] = p.frame.toLocal(...d.stand);
    return p.nearest(x, z, 1.5, (k) => !!part[k]) >= 0;
  });
}

export function seatCapStairs(p: Plan) {
  const c = coredOf(p.floor);
  if (!c) return;
  const W = (q: XZ) => p.frame.toWorld(q[0], q[1]);
  for (const d of c.doors) {
    if (!d.stair) continue;
    const r = p.roomAt(...p.frame.toLocal(...d.stand));
    if (r < 0 || p.links.some((l) => l.kind === 'stairs' && l.room === r)) continue;
    const src = (p.floor.links ?? []).find((l) => l.kind !== 'elevator' && p.roomAt(...p.frame.toLocal(...l.at)) === r);
    if (!src) continue;
    const at = p.frame.toLocal(...src.at), k = p.nearest(at[0], at[1], 2, (q) => p.free(q) && p.cellRoom[q] === r && !onCoreLanding(p, ...p.pt(q), 0.2));
    if (k < 0) continue;
    const stray = (l: Plan['links'][number]) => l.kind === 'stairs' && l.up && !l.down && p.rooms[l.room]?.kind !== 'stairs' && !p.floor.links?.some((q) => q.kind !== 'elevator' && Math.hypot(q.at[0] - W(l.at)[0], q.at[1] - W(l.at)[1]) < 1);
    p.links = p.links.filter((l) => !stray(l));
    p.links.push({ kind: 'stairs', at, spot: p.pt(k), n: [0, 1], up: true, down: false, room: r });
  }
}

export function mendCores(p: Plan) {
  const c = coredOf(p.floor);
  if (!c) return;
  const W = (q: XZ) => p.frame.toWorld(q[0], q[1]);
  seatCapStairs(p);
  p.links = p.links.filter((l) => {
    if (l.kind === 'elevator') return true;
    const at = W(l.at);
    if (!droppedAt(p.floor, at)) return true;
    const k = p.grid.idx(...l.spot);
    if (k >= 0 && !!p.reach[k] && !coreServes(p, p.flood([k]))) return true;
    if (l.up && droppedUp(p.floor, at)) l.up = false;
    if (l.down && droppedDown(p.floor, at)) l.down = false;
    return l.up || l.down;
  });
  for (const l of p.links) {
    if (!onCoreLanding(p, ...l.spot, 0.8) && !onCoreLanding(p, ...l.at, 0.8)) continue;
    if (l.kind === 'stairs' && p.rooms[l.room]?.kind === 'stairs' && c.doors.some((d) => d.stair && p.roomAt(...p.frame.toLocal(...d.stand)) === l.room)) continue;
    const ok = (k: number) => p.free(k) && !!p.reach[k] && !onCoreLanding(p, p.grid.cx(k), p.grid.cz(k), 1.5) && isCirculation(p.rooms[p.cellRoom[k]].kind);
    const k = p.nearest(l.spot[0], l.spot[1], 15, ok);
    if (k < 0) continue;
    l.spot = p.pt(k); l.room = p.cellRoom[k];
    if (onCoreLanding(p, ...l.at, 0.8)) l.at = l.spot;
  }
}

export const inCoreAt = (p: Plan, x: number, z: number) => { const [u, v] = p.frame.toWorld(x, z); return !!coredOf(p.floor)?.held.some((q) => inPoly(q, u, v)); };

export function blindCores(p: Plan) {
  if (!coredOf(p.floor)?.held.length) return;
  const shut = new Set(p.windows.filter((d) => d.b < 0 && [-0.4, 0, 0.4].some((s) => [0.5, 1.5, 3].some((t) => inCoreAt(p, d.at[0] - d.n[0] * t + d.n[1] * d.w * s, d.at[1] - d.n[1] * t - d.n[0] * d.w * s)))));
  if (!shut.size) return;
  for (const d of shut) {
    const t = (d.at[0] - d.wall.a[0]) * d.wall.dx + (d.at[1] - d.wall.a[1]) * d.wall.dz;
    d.wall.cuts = d.wall.cuts.filter((c) => !(c.kind === d.kind && t >= c.t0 - 0.01 && t <= c.t1 + 0.01));
  }
  p.windows = p.windows.filter((d) => !shut.has(d));
  for (const r of p.rooms) r.windows = r.windows.filter((d) => !shut.has(d));
}
