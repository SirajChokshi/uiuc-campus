import { RAIL_GUARD } from '../../../core/rail-guard.ts';
import type { XZ } from '../../../core/data.ts';
import { GROUP, RAPIER, type Physics } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorLayout } from '../api.ts';
import { carving, prisms } from '../carve.ts';
import { flightBlocked, lidOn } from '../climb/walkstair-lid.ts';
import { hasTall, thinSlab } from '../climb/tall-plan.ts';
import { coreHoles } from '../climb/staircore-plan.ts';
import { cutWells, laidOn, lowCuts, slabHoles } from '../climb/walkstair-plan.ts';
import { dropSlivers } from '../climb/walkstair-slivers.ts';
import { shiftOf } from '../ewperf/cause-seat.ts';
import { clearGround } from '../clearing.ts';
import type { Stair } from '../furnish.ts';
import { rPoly, type Rect } from '../geom.ts';
import type { PLink, PRoom, Plan } from '../plan.ts';
import { walkOn } from './stairs-crossing.ts';
import { around, climbed, climbsOf, offStair, rectOfSpan, solidClimb, type Climb } from './cores-climb.ts';

interface Built { list: Climb[]; rooms: Map<number, Climb>; armed: boolean; y: number }
const built = new WeakMap<Plan, Built>();
type Solid = (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, grp?: number, kind?: string) => void;

export interface Held { addStatic: Physics['addStatic']; whileOn(start: () => () => void): () => void }

export function climbSet(ctx: Ctx, p: Plan, L: InteriorLayout, stairs: Stair[], y: number, held?: Held) {
  const fr = p.frame, ground = (x: number, z: number) => { const [a, b] = fr.toWorld(x, z); return ctx.geo.height(a, b) - y; };
  const by = shiftOf(p.floor);
  const list = climbsOf(p, L, stairs, by ? (x, z) => ground(x, z) + by : ground, (up, l) => { const i = p.index - (up ? 0 : 1); const r = p.rooms[l.room]; return flightBlocked(L, i, linkAt(L, i, fr.toWorld(l.at[0], l.at[1])), 1.5, r && fr.polyToWorld(r.poly)); }), rooms = new Map(list.map((c) => [c.r.i, c]));
  built.set(p, { list, rooms, armed: false, y });
  const pits = list.filter((c) => c.under).map((c) => ({ c, h: rectOfSpan(c.s, c.under!) }));
  const low = list.filter((c) => c.sink).map((c) => rectOfSpan(c.s, c.under!)), high = list.filter((c) => c.over).map((c) => rectOfSpan(c.s, c.over!));
  const near = pits.filter(({ h }) => ground((h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2) > -6);
  const wells = laidOn(p).filter((l) => !l.w.level && l.w.up && ground(l.at[0], l.at[1]) > -l.w.rise - 0.5);
  const carve = carving([...near.flatMap(({ c, h }) => prisms(fr.polyToWorld(rPoly(h)), y - c.storey - 1, y + 0.5, 0.05)), ...wells.map((l) => prisms(fr.polyToWorld([l.well]), y - l.w.rise - 0.5, y + 0.5, 0.05)).flat()]);
  const end = !carve ? () => {} : held ? held.whileOn(() => clearGround(ctx, carve)) : clearGround(ctx, carve);
  return {
    ups: high,
    of: (r: PRoom) => (r.kind === 'stairs' ? rooms.get(r.i) : undefined),
    slab(solid: Solid, all: Rect, y0: number, h: number, roof: boolean) {
      const lid = lidOn(p.floor);
      if (lid) { if (roof) h = lid.roof; else { y0 = -lid.bed; h = lid.bed; } }
      const clip = (h: Rect, b = all) => ({ x0: Math.max(b.x0, h.x0), z0: Math.max(b.z0, h.z0), x1: Math.min(b.x1, h.x1), z1: Math.min(b.z1, h.z1) }), some = (h: Rect) => h.x1 > h.x0 && h.z1 > h.z0;
      const cores = coreHoles(p, roof), holes = laidOn(p).length || hasTall(p.floor) || cores.length ? [...(roof ? high : low), ...[...(laidOn(p).length || hasTall(p.floor) ? slabHoles(p, roof) : []), ...cores].map((h) => clip(h)).filter(some)] : roof ? high : low;
      if (roof) for (const q of lowCuts(p)) {
        const r = clip(q.r);
        if (!some(r) || q.top >= y0 + h) continue;
        const clear = Math.min(q.clear, y0);
        for (const k of around(r, holes.map((h) => clip(h, r)).filter(some))) solid((k.x0 + k.x1) / 2, clear, (k.z0 + k.z1) / 2, k.x1 - k.x0, q.top - clear, k.z1 - k.z0, 0, GROUP.static, 'interior');
        holes.push(r);
      }
      const left = around(all, holes);
      for (const q of laidOn(p).length ? dropSlivers(left, holes, (x, z) => p.roomAt(x, z) >= 0) : left) {
        const lay = (r: Rect, b: number, t: number) => solid((r.x0 + r.x1) / 2, b, (r.z0 + r.z1) / 2, r.x1 - r.x0, t, r.z1 - r.z0, 0, GROUP.static, roof ? 'interior' : 'interior_floor');
        if (roof) lay(q, y0, h); else thinSlab(p, q, y0, h, lay);
      }
    },
    under(r: PRoom) { const c = rooms.get(r.i); return c?.over ? [r.poly[0], rPoly(rectOfSpan(c.s, c.over))[0]] : r.poly; },
    unders(r: PRoom) { return cutWells(p, this.under(r), true, true); },
    solid(c: Climb, solid: Solid, cols: RAPIER.Collider[]) {
      solidClimb(c, {
        box: (x, y0, z, w, h, d, yaw, floor) => solid(x, y0, z, w, h, d, yaw, GROUP.static, floor ? 'interior_floor' : 'interior'),
        guard: (x, y0, z, w, h, d, yaw) => solid(x, y0, z, w, h, d, yaw, GROUP.static, RAIL_GUARD),
        wedge: (pts) => {
          const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(pts.flatMap(([x, h, z]) => { const [a, b] = fr.toWorld(x, z); return [a, y + h, b]; })));
          if (hull) cols.push((held ?? ctx.physics).addStatic(hull, { kind: 'interior_floor', ref: L.buildingId }, GROUP.static));
        },
      });
    },
    end,
  };
}

export function watchClimbs(p: Plan, at: { x: number; y: number; z: number }, free: boolean, go: (l: PLink, level: number) => void, L: InteriorLayout) {
  const b = built.get(p);
  if (!b?.list.length || !free) return;
  const q: XZ = p.frame.toLocal(at.x, at.z);
  if (!b.armed) { b.armed = b.list.every((c) => offStair(c, q)); return; }
  for (const c of b.list) {
    const hit = climbed(c, q, at.y - b.y);
    if (hit) { b.armed = false; walkOn(hit.by, () => go(hit.link, L.floors[p.index + hit.by].level)); return; }
  }
}

export function linkAt(L: InteriorLayout, i: number, at: XZ): XZ {
  let best = at, d = 8;
  for (const l of L.floors[i]?.links ?? []) {
    if (!l?.at || l.kind === 'elevator') continue;
    const g = Math.hypot(l.at[0] - at[0], l.at[1] - at[1]);
    if (g < d) { d = g; best = l.at; }
  }
  return best;
}
