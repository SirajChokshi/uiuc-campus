import type { Road } from '../../../core/data.ts';
import { isDrivable, wrapAngle, yawForward } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Car } from '../vehicle.ts';

export const RUN = 5, AMPLE = 8;
const NEAR = 60;
const AGAIN = 1.5;
const SEEN = 12;
const SOLID = groups(GROUP.all, GROUP.static | GROUP.prop), FLAGS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const DOWN = { x: 0, y: -1, z: 0 };
const MID = 0.85, HALF = 0.3;

export interface Pose { x: number; z: number; yaw: number }
export interface Around {
  fits(p: Pose): boolean;
  run(p: Pose, max: number): number;
  ground(p: Pose): boolean;
}

const shift = (p: Pose, ahead: number, right: number, turn = 0): Pose => {
  const [fx, fz] = yawForward(p.yaw);
  return { x: p.x + fx * ahead - fz * right, z: p.z + fz * ahead + fx * right, yaw: wrapAngle(p.yaw + turn) };
};
const SHIFTS: [number, number][] = [];
for (const a of [0, 1.4, -1.4, 2.8, -2.8, 4.2, -4.2, 5.6, -5.6]) for (const r of [0, 1.8, -1.8, 3.6, -3.6]) if (a || r) SHIFTS.push([a, r]);
SHIFTS.sort((p, q) => Math.hypot(p[0], p[1] * 1.3) - Math.hypot(q[0], q[1] * 1.3));

export function wayOut(p: Pose, A: Around, like?: [number, number, number], fits = A.fits(p), ahead = fits ? A.run(p, AMPLE) : 0): { to: Pose; how: [number, number, number] } | null {
  if (ahead >= AMPLE) return null;
  const back = shift(p, 0, 0, Math.PI), behind = fits ? A.run(back, AMPLE) : 0, round = { to: back, how: [0, 0, Math.PI] as [number, number, number] };
  if (ahead >= RUN) return behind >= AMPLE && behind > ahead + 2 ? round : null;
  if (behind >= RUN) return round;
  let fair: { to: Pose; how: [number, number, number] } | null = null;
  const tries: [number, number, number][] = like ? [like] : [];
  for (const [a, r] of SHIFTS) tries.push([a, r, 0], [a, r, Math.PI]);
  for (const how of tries) {
    const to = shift(p, ...how);
    if (!A.ground(to) || !A.fits(to)) continue;
    const d = A.run(to, AMPLE);
    if (d >= AMPLE || (how === like && d >= RUN)) return { to, how };
    if (d >= RUN) fair ??= { to, how };
  }
  return fair ?? (behind > ahead + 1 ? round : null);
}

interface Host { readonly all: readonly Car[] }
const hosts = new WeakMap<Host, WayOut>();

export function clearWayOut(h: Host, ctx: Ctx) {
  let w = hosts.get(h);
  if (!w) hosts.set(h, (w = new WayOut(h, ctx)));
  w.update();
}

const rowOf = (id: string) => id.slice(0, id.lastIndexOf(':'));
const blocks = (r: Road) => !r.tunnel && !r.bridge && (isDrivable(r) || r.kind === 'rail' || r.kind === 'steps' || r.kind === 'cycleway' || r.kind === 'footway' || r.kind === 'path');

class WayOut {
  private host: Host; private ctx: Ctx;
  private seen = new WeakMap<Car, number>();
  private born = new WeakMap<Car, number>();
  private rows = new Map<string, [number, number, number]>();
  private next = 0; private arrived = -9; private lx = NaN; private lz = NaN;
  private body = new RAPIER.Cuboid(0.27, HALF, 0.85);
  private lane = new RAPIER.Cuboid(0.3, HALF, 0.85);

  constructor(h: Host, ctx: Ctx) { this.host = h; this.ctx = ctx; }

  update() {
    const { ctx } = this, S = ctx.services, me = S.player?.position;
    if (!me || ctx.time < this.next) return;
    this.next = ctx.time + 0.25;
    if (!(Math.hypot(me.x - this.lx, me.z - this.lz) < 20)) this.arrived = ctx.time;
    this.lx = me.x; this.lz = me.z;
    if (S.interiors?.inside) return;
    const fresh = ctx.time - this.arrived < 4;
    let moved = 0, looked = 0;
    for (const v of this.host.all) {
      if (!v.spot || !v.spec.two || v.chassis || v.sheltered || Math.abs(v.roll) > 0.5 || v.driver !== 'none') continue;
      if (ctx.time < (this.seen.get(v) ?? -1)) continue;
      let born = this.born.get(v);
      if (born === undefined) this.born.set(v, (born = ctx.time));
      const d = Math.hypot(v.position.x - me.x, v.position.z - me.z);
      if (d > NEAR || (d < SEEN && !fresh && ctx.time - born > 1.5)) continue;
      this.seen.set(v, ctx.time + AGAIN);
      if (this.fix(v)) moved++;
      if (moved >= 3 || ++looked >= 8) break;
    }
  }

  private fix(v: Car) {
    const { ctx } = this, W = ctx.services.world, ph = ctx.physics, geo = ctx.geo;
    const { x, y, z } = v.position, p = { x, z, yaw: v.yaw };
    const others = this.host.all.filter((o) => o !== v && o.driver === 'none' && Math.abs(o.position.x - x) < 20 && Math.abs(o.position.z - z) < 20);
    const floor = (px: number, pz: number) => (px === x && pz === z ? y : W?.groundY(px, pz, y) ?? geo.height(px, pz));
    const turn = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
    const meet = (q: Pose, max: number) => {
      const [fx, fz] = yawForward(q.yaw);
      let best = max;
      for (const o of others) {
        const dx = o.position.x - q.x, dz = o.position.z - q.z, c = Math.abs(Math.cos(o.yaw - q.yaw)), s = Math.abs(Math.sin(o.yaw - q.yaw));
        const hw = o.spec.two ? 0.28 : o.spec.w / 2, hl = o.spec.l / 2;
        const wide = c * hw + s * hl + 0.3, long = c * hl + s * hw + v.spec.l / 2;
        const f = dx * fx + dz * fz, l = Math.abs(dz * fx - dx * fz);
        if (l < wide && f + long > 0) best = Math.min(best, Math.max(0, f - long));
      }
      return best;
    };
    const A: Around = {
      fits: (q) => {
        const g = floor(q.x, q.z);
        if (ph.world.intersectionWithShape({ x: q.x, y: g + MID, z: q.z }, turn(q.yaw), this.body, FLAGS, SOLID)) return false;
        if ((q.x !== x || q.z !== z) && meet(q, 0.01) === 0) return false;
        return !ph.raycast({ x: q.x, y: g + 1.7, z: q.z }, DOWN, 1.2, GROUP.static);
      },
      run: (q, max) => {
        const [fx, fz] = yawForward(q.yaw), g = floor(q.x, q.z), rise = (W?.groundY(q.x + fx * max, q.z + fz * max, g) ?? g) - g;
        const hit = ph.world.castShape({ x: q.x, y: g + MID, z: q.z }, turn(q.yaw), { x: fx, y: rise / max, z: fz }, this.lane, 0, max, false, FLAGS, SOLID);
        return meet(q, hit ? hit.time_of_impact : max);
      },
      ground: (q) => {
        for (const o of others) if (o.spec.two) {
          const [ox, oz] = yawForward(o.yaw), dx = q.x - o.position.x, dz = q.z - o.position.z, f = dx * ox + dz * oz;
          if (f > 0 && f < RUN + 2 && Math.abs(dz * ox - dx * oz) < 0.7) return false;
        }
        const g = floor(q.x, q.z), [fx, fz] = yawForward(q.yaw);
        if (Math.abs(g - y) > 0.8 || Math.abs(floor(q.x + fx, q.z + fz) - floor(q.x - fx, q.z - fz)) > 0.3) return false;
        for (const a of [-1, 0, 1]) if (geo.buildingAt(q.x + fx * a, q.z + fz * a)) return false;
        if (/water|sand/.test(W?.surfaceAt(q.x, q.z, g) ?? '') || W?.walkways?.blocks(q.x, q.z, fx, fz, 0.9, 0.3)) return false;
        for (const h of geo.roadsNear(q.x, q.z, 14, blocks)) {
          const r = h.road, half = r.width / 2, along = Math.abs(h.dx * fx + h.dz * fz), reach = 0.3 + 0.6 * (1 - along);
          const keep = r.kind === 'rail' ? half + 6 : isDrivable(r) || r.kind === 'steps' ? half + 0.4 : r.kind === 'cycleway' ? half : Math.max(0.6, half - 0.9);
          if (h.dist < keep + reach) return false;
        }
        return true;
      },
    };
    const fits = A.fits(p), ahead = fits ? A.run(p, AMPLE) : 0;
    if (ahead >= AMPLE) return false;
    const row = rowOf(v.spot!), r = wayOut(p, A, this.rows.get(row), fits, ahead);
    if (!r) { this.seen.set(v, ctx.time + 10); return false; }
    if (r.how[0] || r.how[1]) this.rows.set(row, r.how);
    v.place(r.to.x, floor(r.to.x, r.to.z), r.to.z, r.to.yaw, 0);
    return true;
  }
}
