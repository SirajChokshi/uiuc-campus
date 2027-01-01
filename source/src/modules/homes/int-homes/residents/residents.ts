import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Residence } from '../../../indoorlife/api.ts';
import type { Estate, EstateSpec, EstateSpot, Storey } from '../../estate.ts';
import { toWorld2 } from '../../fit.ts';
import type { P3 } from '../../meta.ts';
import { firstPersonSpot } from '../arrive/first-person.ts';
import { planDay } from './day.ts';
import { HeldBack, inScene } from './drawn.ts';
import { bedrooms, ownBed, readFloor, wishes } from './floor.ts';

const START = 2;
const SETTLE = 0.5;
const QUIET = 1.5;
const PATIENCE = 3;

const arrivals = new WeakMap<EstateSpec, P3>();
const beds = new WeakMap<EstateSpec, number>();

export function usableSpots(e: Pick<Estate, 'spec' | 'entry' | 'spots'>, arrival: P3): EstateSpot[] {
  arrivals.set(e.spec, arrival);
  let bed = beds.get(e.spec);
  if (bed === undefined) { const own = ownBed(e.spec, wishes(e.entry.extra)); beds.set(e.spec, (bed = own ? e.spec.spots.indexOf(own) : -1)); }
  return e.spots().filter((q, i) => q.act !== 'sleep' || i === bed);
}

export function* residence(id: string, spec: EstateSpec, extra: unknown, storey: Storey, drawn?: () => THREE.Object3D | null): Generator<void, Residence | null> {
  const F = yield* readFloor(spec, extra, storey, firstPersonSpot(id, extra, spec)?.p ?? spec.spawn.p);
  if (!F.spaces.some((s) => s.use)) return null;
  const o = { x: spec.origin[0], z: spec.origin[2], yaw: spec.yaw, w: 0, d: 0 }, W = (p: XZ) => toWorld2(o, p[0], p[1]);
  const mates = bedrooms(spec, wishes(extra)).mates.map((r) => r.id);
  const on = (p: P3) => (Math.abs(p[1] - storey.y) < 0.6 ? W([p[0], p[2]]) : null);
  return {
    home: id, key: `${id}/${storey.level}`, y: spec.origin[1] + storey.y, height: storey.clear, grid: F.grid, items: F.pieces.map((p) => p.item),
    rooms: F.spaces.map((s) => ({ id: s.room.id, name: s.room.name, use: s.use, polygon: s.room.poly.map((r) => r.map(W)), area: s.area, posts: s.posts })),
    drawn, kept: (i) => F.pieces[i].mine.map((m) => m.at),
    plan: (hour, floor, taken) => planDay(F, mates, on(arrivals.get(spec) ?? spec.spawn.p), hour, floor, taken),
  };
}

export function houseResidents(ctx: Ctx, estates: Estate[]) {
  const life = ctx.services.indoorlife;
  if (!life?.house || !estates.length) return;
  const made = new Map<Storey, Residence | null>();
  const left = estates.flatMap((e) => [e.storey, ...e.spec.floors.filter((s) => s !== e.storey)].map((s) => ({ e, s })));
  let on: Storey | null = null, since = 0;
  let room: THREE.Object3D | null = null, shown = 0, open = false;
  const held = new HeldBack(ctx.renderer);
  const busy = () => !!ctx.services.homes?.busy;

  function* ahead(): Generator<Residence | void, void> {
    while (left.length) {
      const p = ctx.services.player?.position;
      const far = ({ e, s }: (typeof left)[number]) => (s === on ? -2 : e.here ? -1 : p ? Math.hypot(p.x - e.spec.origin[0], p.z - e.spec.origin[2]) : 0);
      const next = left.reduce((m, q) => (far(q) < far(m) ? q : m));
      left.splice(left.indexOf(next), 1);
      let r: Residence | null = null;
      try { r = yield* residence(next.e.entry.id, next.e.spec, next.e.entry.extra, next.s, () => next.e.interiorOf(next.s)); } catch (err) { console.warn('[homes]', err); }
      made.set(next.s, r);
      if (r) yield r; else yield;
    }
  }

  life.house({
    here() {
      let e: Estate | null = null;
      for (const q of estates) if (q.here && q.active) { e = q; break; }
      const s = e ? e.here!.s : null;
      if (s !== on) { on = s; since = ctx.time; room = null; }
      const part = e && s ? e.interiorOf(s) : null, now = part && inScene(part) ? part : null;
      if (now !== room) { room = now; shown = ctx.time; open = false; held.forget(); }
      if (!s) return null;
      if (busy()) {
        if (ctx.time - since < SETTLE) since = ctx.time;
        if (!open && ctx.time - shown < SETTLE) shown = ctx.time;
      }
      if (!now) return null;
      if (!open) {
        const t = ctx.time - shown;
        if (t < SETTLE || (t < PATIENCE && held.holds(now))) return null;
        open = true; held.forget();
      }
      return made.get(s) ?? null;
    },
    ahead: ahead(),
    quiet: () => ctx.time >= START && !busy() && ctx.time - since >= QUIET,
  });
}
