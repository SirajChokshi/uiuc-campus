import type { XZ } from '../../../core/data.ts';
import { isDrivable, yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { driveAway } from '../../traffic/peaceful-chase/block.ts';
import type { Car } from '../vehicle.ts';
import { upness } from './state.ts';
import { borrowed } from '../../../core/peaceful-borrow/borrow.ts';

const ROADWORTHY = 30;

interface Trip { v: Car; leg: number; legs: number; over: boolean; lead: number }

const any = (r: Parameters<typeof isDrivable>[0]) => isDrivable(r) && !r.tunnel;
const main = (r: Parameters<typeof isDrivable>[0]) => any(r) && r.kind !== 'service';
const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export class Departures {
  private ctx: Ctx;
  private unseen: (v: Car) => boolean;
  private kept: (v: Car) => boolean;
  list: Trip[] = [];

  constructor(ctx: Ctx, unseen: (v: Car) => boolean, kept: (v: Car) => boolean) { this.ctx = ctx; this.unseen = unseen; this.kept = kept; }

  free(v: Car) {
    if (!v.alive || borrowed(v) || v.owner !== 'traffic' || v.driver !== 'none' || v.health < ROADWORTHY || v.disabled || v.depth || Math.abs(v.speed) > 1 || upness(v) < 0.9 || !v.enterable || this.kept(v)) return false;
    return !!this.ctx.services.traffic?.info && !!this.ctx.geo.nearestRoad(v.position.x, v.position.z, 25, any);
  }

  private aligned(v: Car, slack: number) {
    const h = this.ctx.geo.nearestRoad(v.position.x, v.position.z, slack, main);
    if (!h || h.dist > slack) return false;
    const [fx, fz] = yawForward(v.yaw), k = h.dx * fx + h.dz * fz;
    return (h.road.oneway ? k : Math.abs(k)) > 0.8;
  }

  go(v: Car) {
    const q: Trip = { v, leg: 0, legs: 0, over: false, lead: 0 };
    if (!this.free(v)) return false;
    v.indicator = null;
    if (!(this.aligned(v, 7) && this.send(q)) && !this.roam(q)) return false;
    v.used = true; v.leftAt = this.ctx.time;
    this.list.push(q);
    return true;
  }

  private roam(q: Trip) {
    const T = this.ctx.services.traffic, v = q.v, [fx, fz] = yawForward(v.yaw), from: XZ = [v.position.x - fx * 30, v.position.z - fz * 30];
    if (!T.driver) return false;
    driveAway(T, v, () => from, { speed: 9 });
    if (!T.driver(v)) return false;
    q.lead = 0.01;
    return true;
  }

  private send(q: Trip) {
    const S = this.ctx.services, T = S.traffic, v = q.v, me = S.player.position, [fx, fz] = yawForward(v.yaw);
    for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
      const c = Math.cos(turn), n = Math.sin(turn);
      const ax = fx * c - fz * n + (v.position.x - me.x) * 0.008, az = fz * c + fx * n + (v.position.z - me.z) * 0.008, d = Math.hypot(ax, az) || 1;
      const h = this.ctx.geo.nearestRoad(v.position.x + (ax / d) * 350, v.position.z + (az / d) * 350, 150, main);
      if (!h) continue;
      const leg = ++q.leg;
      q.over = false;
      void T.driveTo(v, h.x, h.z, { speed: 12 }).then(() => { if (q.leg === leg) q.over = true; });
      if (T.info!(v) && !T.driver?.(v)) { q.legs++; q.lead = 0; return true; }
    }
    return false;
  }

  update(dt: number) {
    const S = this.ctx.services, T = S.traffic;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const q = this.list[i], v = q.v;
      const drop = () => { this.list.splice(i, 1); };
      if (!v.alive || borrowed(v) || v.owner !== 'traffic' || v.driver === 'player' || this.kept(v)) { drop(); continue; }
      const d = far(v.position, S.player.position);
      if (T.driver?.(v)) {
        if (!q.lead) { drop(); continue; }
        q.lead += dt;
        if (q.lead > 2 && Math.floor(q.lead) !== Math.floor(q.lead - dt) && v.speed > 3 && T.driver(v)!.state === 'drive' && this.aligned(v, 4) && !this.send(q)) this.roam(q);
      } else if (!T.info!(v)) { drop(); continue; }
      else if (q.over && (q.legs >= 20 || !this.send(q))) {
        drop();
        if (d > 60 && this.unseen(v)) S.vehicles.remove(v); else { T.release(v); v.leftAt = this.ctx.time; }
        continue;
      }
      if (d > 400 || (d > 110 && this.unseen(v))) { drop(); S.vehicles.remove(v); }
    }
  }
}
