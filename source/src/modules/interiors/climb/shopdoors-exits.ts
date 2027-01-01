import type { Business, Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorRoom } from '../api.ts';
import { brandNamed, brandOf } from '../gen/brands.ts';
import { fitOn, rayOf, type Bench } from '../gen/exitseat.ts';
import { nameMatch } from '../gen/storefronts.ts';
import { clamp, segDist } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Door, PRoom, Plan, Wall } from '../plan.ts';

export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export interface ShopDoor { t: Business; door: Entrance; a: XZ; b: XZ; width: number }

export const REACH = 5;
const WIDTH = 1.5;
const TWIN = 10;

export function strength(label: string | undefined, t: Business) {
  if (!label || !t.name) return 0;
  if (label === t.id || label === t.name) return 3;
  const s = Math.max(nameMatch(label, t.name), nameMatch(label, t.id.replace(/-\d+$/, '').replace(/-/g, ' ')), Math.min(2, nameMatch(label, t.brand)));
  if (s >= 2) return s;
  const br = brandOf(t);
  return br && brandNamed(label) === br ? 2 : s;
}
export function namedFor(label: string | undefined, tenants: readonly Business[], at?: XZ): Business | undefined {
  if (!label) return undefined;
  let best: Business | undefined, top = 0;
  for (const t of tenants) {
    const s = strength(label, t);
    if (s < 2) continue;
    const v = s - (at && t.at ? Math.min(gap(at, t.at), 900) / 1000 : 0);
    if (v > top) { top = v; best = t; }
  }
  return best;
}
export function holder(r: InteriorRoom, tenants: readonly Business[]): Business | undefined {
  const at = r.polygon[0][0];
  if (r.tenant) return namedFor(r.tenant, tenants, at);
  return namedFor(r.space?.tenant, tenants, at) ?? (/former|vacant/i.test(r.name ?? '') ? undefined : namedFor(r.name, tenants, at));
}

const NEVER = new Set<Kind>(['restroom', 'bathroom', 'stairs', 'elevator', 'mechanical', 'storage', 'kitchen', 'kitchen_pro', 'bedroom', 'reserved', 'locker', 'mailroom', 'living', 'dorm', 'apartment', 'hall', 'garage']);
const LESSER = /\b(exam|treatment|screening|x-ray|staff|stock|back|break|prep|lab|meeting|conference|office|storage|kitchen)\b/i;
const INNER = /\b(exam|treatment|screening|x-ray|staff|stock|break|prep|lab|meeting|conference)\b/i;
export const isFrontRoom = (r: InteriorRoom, k: Kind, size: number) => !NEVER.has(k) && !r.home && r.kind !== 'stage' && r.kind !== 'pool' && size >= 8;

interface Fitted { doors: ShopDoor[]; tenants: readonly Business[];   used: XZ[] }
const fitted = new WeakMap<InteriorFloor, Fitted>();
export const fitShopExits = (f: InteriorFloor, v: Fitted | null) => { if (v) fitted.set(f, v); else fitted.delete(f); };

const inward = (w: Wall): XZ => (w.left >= 0 ? [-w.dz, w.dx] : [w.dz, -w.dx]);
const onWall = (w: Wall, t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
const tOf = (w: Wall, [x, z]: XZ) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;

export function cutShopExits(p: Plan, bench: () => Bench) {
  const F = fitted.get(p.floor);
  if (!F) return;
  try { cut(p, F, bench()); } catch (err) { console.warn('[interiors] could not cut shop doors', err); }
}

function cut(p: Plan, F: Fitted, { cut: open, bound, through, arrivals, open: air }: Bench) {
  const before = p.doors.filter((d) => d.kind === 'exit');
  if (!before.length) return;
  const who = p.rooms.map((r) => holder(r.src, F.tenants));
  const W = (q: XZ) => p.frame.toWorld(q[0], q[1]), L = (q: XZ) => p.frame.toLocal(q[0], q[1]);
  const widest = Math.max(...before.map((d) => d.w)), width = clamp(widest, 1.2, WIDTH);
  const links = (p.floor.links ?? []).map((l) => L(l.at));
  const taken = new Set(before.filter((d) => bound.has(d) || through.has(d) || arrivals.has(d) || F.used.some((u) => gap(u, W(d.at)) < 0.3)));
  const sound = (r: PRoom, at: XZ, n: XZ) => {
    for (const d of [0.6, 1.3, 2]) for (const o of [-0.4, 0.4]) if (p.roomAt(at[0] + n[0] * d - n[1] * o, at[1] + n[1] * d + n[0] * o) !== r.i) return false;
    return p.roomAt(at[0] - n[0] * 1.5, at[1] - n[1] * 1.5) < 0 && air(...W([at[0] - n[0] * 1.8, at[1] - n[1] * 1.8])) && !links.some((l) => gap(l, at) < 2.5);
  };
  for (const s of F.doors) {
    const own = p.rooms.filter((r) => who[r.i] === s.t && !r.faces && isFrontRoom(r.src, r.kind, r.area));
    if (!own.length) continue;
    const big = Math.max(...own.map((r) => r.area)), mine = own.filter((r) => r.area >= big || !INNER.test(r.src.name ?? '')), ray = rayOf(p.frame, s.door), a = L(s.a), b = L(s.b);
    const lesser = (r: PRoom) => (r.area < big * 0.6 && LESSER.test(r.src.name ?? '') ? 3 : 0) + (r.area < 15 ? 1.5 : 0) + (isCirculation(r.kind) && r.kind === 'corridor' ? 2 : 0);
    const cost = (r: PRoom, at: XZ, n: XZ) => {
      const face = n[0] * ray.n[0] + n[1] * ray.n[1], d = gap(at, ray.at);
      if (face < 0.5 || d > REACH) return Infinity;
      return d + Math.max(0, segDist(at[0], at[1], a, b).d - 1) * 2 + (1 - face) * 3 + lesser(r);
    };
    let best: { w: Wall; t: number; width: number; c: number; r: PRoom; n: XZ; had?: Door } | undefined;
    const beside = (r: PRoom, at: XZ, n: XZ) => r.doors.filter((d) => d.kind === 'exit' && d.n[0] * n[0] + d.n[1] * n[1] > 0.7 && gap(d.at, at) < TWIN);
    for (const r of mine) for (const d of r.doors) {
      if (d.kind !== 'exit' || taken.has(d)) continue;
      const c = cost(r, d.at, d.n) - 1.5;
      if (c < (best?.c ?? Infinity)) best = { w: d.wall, t: tOf(d.wall, d.at), width: d.w, c, r, n: d.n, had: d };
    }
    for (const w of p.walls) {
      if ((w.left < 0) === (w.right < 0) || w.len < 1.6) continue;
      const r = p.rooms[Math.max(w.left, w.right)];
      if (!mine.includes(r)) continue;
      const g = segDist(ray.at[0], ray.at[1], w.a, w.b);
      if (g.d > REACH) continue;
      const n = inward(w), spare = r.doors.filter((d) => d.wall === w && d.kind === 'exit' && !taken.has(d)).map((d) => tOf(w, d.at)), t0 = g.t * w.len;
      const busy = w.cuts.filter((c) => c.kind !== 'exit' || !spare.some((t) => Math.abs((c.t0 + c.t1) / 2 - t) < 0.01)).map((c): [number, number] => [c.t0 - 0.4, c.t1 + 0.4]);
      for (const o of [0, 0.6, -0.6, 1.2, -1.2, 2, -2, 3, -3]) {
        const f = fitOn(w.len, clamp(t0 + o, 0, w.len), width, busy, 1);
        if (!f) continue;
        const at = onWall(w, f.t), c = cost(r, at, n);
        if (c < (best?.c ?? Infinity) && sound(r, at, n)) best = { w, t: f.t, width: f.w, c, r, n };
      }
    }
    if (!best) continue;
    const at = onWall(best.w, best.t), twins = beside(best.r, at, best.n).filter((d) => d !== best.had);
    if (twins.some((d) => taken.has(d) && gap(d.at, at) < 4)) continue;
    for (const d of twins) {
      const t = tOf(d.wall, d.at);
      d.wall.cuts = d.wall.cuts.filter((c) => c.kind !== 'exit' || Math.abs((c.t0 + c.t1) / 2 - t) > 0.01);
      best.r.doors = best.r.doors.filter((o) => o !== d);
      p.doors = p.doors.filter((o) => o !== d);
    }
    const d = best.had ?? open(best.w, best.t, best.width, 'exit');
    if (!d) continue;
    bound.set(d, [s.door]);
    taken.add(d);
  }
}
