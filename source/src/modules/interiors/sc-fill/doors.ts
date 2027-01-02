
import type { Polygon, XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { InteriorLayout } from '../api.ts';
import { fittedOf } from '../climb/beside-plan.ts';
import { onWalk } from '../climb/walkstair-plan.ts';
import { edgeDist, inPoly, inRect, rectOf } from '../geom.ts';
import type { Kind } from '../kinds.ts';
import { HALF, type Door, type Plan, type PRoom } from '../plan.ts';
import { tidiedOf, type Shut } from '../v2/doors-plan.ts';
import { shapedOf } from './shape.ts';
import type { Laid } from '../v2/pass.ts';

export interface Wanted { key: object; at: XZ; from: XZ; kind: string }
export interface BackDoor {   at: XZ; yaw: number; door: Shut }

const askers = new WeakMap<InteriorLayout, (P: Plan) => Wanted[]>();
const placed = new WeakMap<Plan, Map<object, BackDoor>>();
export const askDoors = (L: InteriorLayout, ask: (P: Plan) => Wanted[]) => { askers.set(L, ask); };
export const backDoors = (P: Plan) => [...(placed.get(P)?.values() ?? [])].map((b) => b.door);
export const backDoor = (P: Plan, key: object) => placed.get(P)?.get(key);
export const setBackDoors = (P: Plan, doors: Map<object, BackDoor>) => { placed.set(P, doors); };

const REACH = 4;

export interface Loose { reach: number; inner: boolean; out: number; wide?: number }

export function findDoor(P: Plan, w: Wanted, taken: readonly XZ[] = [], loose?: Loose): BackDoor | undefined {
  const c = P.nearest(w.at[0], w.at[1], 2), r = c < 0 ? undefined : P.rooms[P.cellRoom[c]];
  if (!r || r.h < 2.3 || (!loose && (r.kind === 'stairs' || r.kind === 'elevator'))) return undefined;
  const reach = loose?.reach ?? REACH;
  const aloft = P.floor.level > 0 && !P.floor.basement && !loose && r.walls.some((q) => (q.left < 0 || q.right < 0) && q.cuts.some((k) => k.kind === 'window'));
  const held = fittedOf(P.floor)?.held ?? [];
  let dx = w.from[0] - w.at[0], dz = w.from[1] - w.at[1];
  const far = Math.hypot(dx, dz) || 1;
  dx /= far; dz /= far;
  const wide = loose?.wide ?? (w.kind === 'elevator' ? 1.2 : 0.95);
  let best: BackDoor | undefined, low = Infinity;
  for (const wall of new Set(r.walls)) {
    if (wall.gap) continue;
    const sg = wall.left === r.i ? 1 : -1, other = sg > 0 ? wall.right : wall.left;
    const inside = other >= 0 && P.rooms[other]?.kind !== 'reserved';
    if (inside && !loose?.inner && !(aloft && !/stairs|elevator/.test(P.rooms[other]?.kind ?? ''))) continue;
    const airy = aloft && other < 0 && wall.cuts.some((k) => k.kind === 'window');
    const e = other < 0 ? 0 : HALF, n: XZ = [-wall.dz * sg, wall.dx * sg], half = wide / 2 + (loose?.wide ? 0.06 : 0.12);
    if (wall.len < 2 * half + 2 * e) continue;
    const on = (t: number, o: number): XZ => [wall.a[0] + wall.dx * t + n[0] * (e + o), wall.a[1] + wall.dz * t + n[1] * (e + o)];
    const t0 = (w.at[0] - wall.a[0]) * wall.dx + (w.at[1] - wall.a[1]) * wall.dz;
    const off = (w.at[0] - wall.a[0]) * n[0] + (w.at[1] - wall.a[1]) * n[1] - e;
    if (off < 0 || off > reach) continue;
    const lo = e + half, hi = wall.len - e - half, mid = wall.len / 2;
    const tries = [Math.min(hi, Math.max(lo, t0)), ...(wall.len < 4 ? [mid] : []), ...(loose ? [lo, hi, ...Array.from({ length: Math.floor((hi - lo) / 0.5) }, (_, i) => lo + (i + 1) * 0.5)] : (aloft ? [-2.5, -1.5, -0.75, 0.75, 1.5, 2.5, 3.2, -3.2] : [-2.5, -1.5, -0.75, 0.75, 1.5, 2.5]).map((d) => t0 + d)).filter((t) => t >= lo && t <= hi)];
    for (const t of tries) {
      if (wall.cuts.some((k) => k.t0 < t + half && k.t1 > t - half)) continue;
      const at = on(t, 0), stand = on(t, loose?.out ?? 1.1), d = Math.hypot(at[0] - w.at[0], at[1] - w.at[1]);
      if (d > reach + 0.5 || taken.some((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) < (loose ? 1.8 : 3))) continue;
      if (onWalk(P, at[0], at[1], 1) || onWalk(P, stand[0], stand[1], 0.5)) continue;
      if (P.links.some((l) => Math.hypot(l.at[0] - at[0], l.at[1] - at[1]) < 1.8) || P.exits.some((x) => Math.hypot(x.door.at[0] - at[0], x.door.at[1] - at[1]) < 2.5)) continue;
      const k = P.grid.idx(stand[0], stand[1]);
      if (k < 0 || P.cellRoom[k] !== r.i || !P.free(k) || !P.reach[k]) continue;
      const behind = P.frame.toWorld(...on(t, -1.2));
      const home = held.some((p) => inPoly(p, behind[0], behind[1]) || edgeDist(p, behind[0], behind[1]) < 2);
      const cost = d + 2.5 * (1 + n[0] * dx + n[1] * dz) - (home ? 2 : 0) - (t === mid && wall.len < 4 ? 0.6 : 0) + (airy && !home ? 8 : 0) + (inside && !loose?.inner ? 1 : 0);
      if (cost >= low) continue;
      low = cost;
      const kind: Kind = w.kind === 'elevator' ? 'elevator' : w.kind === 'stairs' ? 'stairs' : r.kind;
      best = { at: stand, yaw: yawFromDir(n[0], n[1]), door: { at, n, w: wide, h: 2.15, room: r.i, behind: kind === r.kind ? r : ({ ...r, kind } as PRoom) } };
    }
  }
  return best;
}

export function shutBlind(P: Plan, held: readonly Polygon[] = fittedOf(P.floor)?.held ?? []) {
  if (!held.length) return;
  const boxes = held.map((p) => rectOf(p[0]));
  const inside = (x: number, z: number) => { const [a, b] = P.frame.toWorld(x, z); return held.some((p, i) => inRect(boxes[i], a, b) && inPoly(p, a, b)); };
  const shut = new Set(P.windows.filter((d: Door) => d.b < 0 && [-0.4, 0, 0.4].some((s) => [0.6, 1.5, 3, 4.5].some((t) => inside(d.at[0] - d.n[0] * t + d.n[1] * d.w * s, d.at[1] - d.n[1] * t - d.n[0] * d.w * s)))));
  if (!shut.size) return;
  for (const d of shut) {
    const t = (d.at[0] - d.wall.a[0]) * d.wall.dx + (d.at[1] - d.wall.a[1]) * d.wall.dz;
    d.wall.cuts = d.wall.cuts.filter((c) => c.kind !== 'window' || t < c.t0 - 0.01 || t > c.t1 + 0.01);
  }
  P.windows = P.windows.filter((d) => !shut.has(d));
  for (const r of P.rooms) if (r.windows.length) r.windows = r.windows.filter((d) => !shut.has(d));
}

export function resettle(L: InteriorLayout, P: Plan) { if (askers.has(L) && !shapedOf(P.floor)?.drawn?.windows.length) try { shutBlind(P); } catch (err) { console.warn('[interiors] fill windows', err); } }

export function placeBackDoors(L: InteriorLayout, P: Plan, keep: XZ[]) {
  const ask = askers.get(L);
  if (!ask) return;
  try {
    shutBlind(P);
    const shut = tidiedOf(P)?.shut;
    if (!shut) return;
    const mine = new Map<object, BackDoor>(), taken = shut.map((q) => q.at);
    for (const w of ask(P)) {
      const b = findDoor(P, w, taken);
      if (!b) continue;
      mine.set(w.key, b); taken.push(b.door.at); shut.push(b.door);
      keep.push(b.at, [b.door.at[0] + b.door.n[0] * 0.5, b.door.at[1] + b.door.n[1] * 0.5]);
    }
    placed.set(P, mine);
  } catch (err) { console.warn('[interiors] fill doors', err); }
}

export function clearBackDoors<T extends Laid>(P: Plan, laid: T): T {
  const mine = placed.get(P);
  if (!mine?.size) return laid;
  const doors = [...mine.values()].map((b) => b.door);
  const across = (x: number, z: number, rad: number) => doors.some((q) => {
    const dx = x - q.at[0], dz = z - q.at[1], o = dx * q.n[0] + dz * q.n[1], t = dx * q.n[1] - dz * q.n[0];
    return o > -0.2 && o < 0.9 + rad && Math.abs(t) < q.w / 2 + 0.1 + rad;
  });
  return { ...laid, items: laid.items.filter((i) => i.y > 2.3 || (i.h < 0.05 && i.y < 0.05) || !across(i.x, i.z, Math.min(0.6, Math.max(i.w, i.d) / 2 * 0.8))), npcs: laid.npcs.filter((p) => !across(p.x, p.z, 0.2)) };
}

export function cameFrom(at: XZ, src: XZ, yaw: number): XZ {
  if (Math.hypot(src[0] - at[0], src[1] - at[1]) > 1) return src;
  const [fx, fz] = yawForward(yaw);
  return [at[0] - fx * 3, at[1] - fz * 3];
}
