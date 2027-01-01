import { wrapAngle } from '../../../core/geo.ts';
import type { Body, Field, Ride } from '../packs/racing/driver.ts';
import { clamp, type Spot, type Track } from '../packs/racing/track.ts';

export interface Held {
  readonly ride: Ride; readonly t: Track;
  readonly s: number; readonly o: number; readonly v: number;
  readonly halfW: number; readonly halfL: number;
}

const tmp: Spot = { x: 0, z: 0, dx: 0, dz: -1 };

export class Bypass {
  lane = NaN;
  private age = 0;
  private back = 0;
  private tries = 0;
  private need = 0;
  private retry = 0;
  private wait = 0;
  private stalled = 0;
  private side = 0;

  get on() { return this.lane === this.lane; }

  drop() { this.lane = NaN; this.wait = this.age = this.back = this.stalled = 0; }

  drive(d: Held, f: Field, dt: number, cruise: number): boolean {
    const t = d.t, bike = t.ch.bike, u = bike ? 0.45 : 1;
    this.retry -= dt;
    let p: Body | undefined;
    for (const q of f.bodies) if (q.player) { p = q; break; }
    if (!this.on) {
      if (!p || this.retry > 0 || cruise < 2 || Math.abs(p.v) > 1.5) { this.wait = 0; return false; }
      const ds = p.s - d.s, reach = p.halfL + d.halfL + 14 * u + Math.max(0, d.v) * 1.6;
      if (ds <= 0 || ds > reach || Math.abs(p.o - d.o) > p.halfW + d.halfW + 0.4 * u) { this.wait = 0; return false; }
      if ((this.wait += dt) < (d.v > 3 ? 0.2 : 0.8)) return false;
      this.wait = 0;
      this.lane = this.pick(d, f, p);
      if (!this.on) { this.retry = 1; return false; }
      this.age = this.back = this.tries = this.stalled = 0;
      this.make(d, f, p);
    }
    this.age += dt;
    if (!p || d.s > p.s + p.halfL + d.halfL * 0.5 || Math.abs(p.v) > 4 || this.age > 14) { this.drop(); this.retry = 0.5; return false; }
    const r = d.ride;
    this.lane = p.o + this.side * (p.halfW + d.halfW + (bike ? 0.55 : 1));
    const shift = this.lane - d.o, ds = p.s - d.s, gap = ds - p.halfL - d.halfL;
    const overlap = p.halfW + d.halfW - Math.abs(p.o - d.o);

    if (this.back > 0) {
      this.back -= dt;
      if (ds >= this.need || this.behind(d, f, 1 * u)) this.back = 0;
      else {
        const err = wrapAngle(r.yaw - t.yaw(d.s)) + this.side * 0.3;
        r.control(d.v > -3 ? -0.8 : 0, clamp(err * 3, -1, 1), 0);
        return true;
      }
    }

    const room = Math.max(0.5, gap);
    let top = Math.min(cruise, Math.abs(shift) > 1.2 * u ? (bike ? 4.5 : 9) : bike ? 8 : 16);
    if (overlap > 0.1) {
      const most = (room / Math.max(0.3, overlap)) * (bike ? 2.2 : 3.5);
      top = Math.min(top, Math.max(bike ? 2.5 : 4, most));
    }
    let queued = false;
    for (const q of f.bodies) {
      if (q === p || q.owner === d) continue;
      const ahead = q.s - d.s;
      if (ahead <= 0 || ahead > 40 * u) continue;
      const free = ahead - q.halfL - d.halfL;
      if (Math.abs(q.o - d.o) > q.halfW + d.halfW + 0.1 && !(free > 3 * u && Math.abs(q.o - this.lane) < q.halfW + d.halfW)) continue;
      const keep = q.owner && ahead < ds ? 7 * u : 2 * u;
      const cap = Math.max(0, q.v) + Math.max(0, free - keep) * 0.9;
      if (cap < top) { top = cap; queued = cap < 1; }
    }
    if (queued) { this.age -= dt * 0.7; this.stalled = 0; r.control(0, 0, 1); return true; }

    this.stalled = Math.abs(d.v) < 1.2 && overlap > 0 ? this.stalled + dt : 0;
    if (overlap > 0.2 && ((gap < 1.5 * u && d.v < 3) || this.stalled > 0.8) && this.tries < 4) {
      this.stalled = 0;
      this.make(d, f, p, true);
      if (this.back > 0) { r.control(0, 0, 1); return true; }
    }

    const L = clamp(overlap > 0 ? room : 6 * u, 3 * u, 12 * u);
    const a = t.at(d.s + L, this.lane, tmp), ex = a.x - r.position.x, ez = a.z - r.position.z;
    const err = wrapAngle(Math.atan2(-ex, -ez) - r.yaw), dist = Math.max(1, Math.hypot(ex, ez));
    const sp = Math.max(1, d.v), lock = Math.min(t.ch.steer, Math.atan((t.ch.wheelbase * t.ch.grip * 1.15) / (sp * sp)) + 0.02);
    const steer = clamp((Math.atan(((2 * Math.sin(err)) / dist) * t.ch.wheelbase) / lock) * 1.2, -1, 1);
    const dv = top - d.v;
    r.control(dv > 0 ? clamp(0.4 + dv * 0.3, 0, 1) : 0, steer, dv < -1 && d.v > 0 ? clamp(-dv * 0.25, 0.2, 1) : 0);
    return true;
  }

  private behind(d: Held, f: Field, m: number) {
    for (const q of f.bodies) if (q.owner !== d && q.s < d.s && d.s - q.s < q.halfL + d.halfL + m && Math.abs(q.o - d.o) < q.halfW + d.halfW) return true;
    return false;
  }

  private make(d: Held, f: Field, p: Body, force = false) {
    const u = d.t.ch.bike ? 0.45 : 1, shift = Math.abs(this.lane - d.o);
    this.need = p.halfL + d.halfL + 2 * u + shift * 2.2 + (force ? 1.5 * u : 0);
    if (d.v > 3 || p.s - d.s >= this.need - 1 * u || this.behind(d, f, 2.5 * u)) return;
    this.back = 3; this.tries++;
  }

  private pick(d: Held, f: Field, p: Body) {
    const t = d.t, bike = t.ch.bike, i = t.i(p.s), sep = p.halfW + d.halfW + (bike ? 0.55 : 1);
    let best = NaN, cost = Infinity;
    for (const side of [-1, 1]) {
      const o = p.o + side * sep, wide = Math.max(t.lo[i] - o, o - t.hi[i], 0);
      if (wide > (bike ? 2.5 : 4)) continue;
      let c = Math.abs(o - d.o) + wide * 2;
      for (const q of f.bodies) if (q !== p && q.owner !== d && Math.abs(q.s - p.s) < q.halfL + p.halfL + 8 * (bike ? 0.5 : 1) && Math.abs(q.o - o) < q.halfW + d.halfW) c += q.owner ? 2 : 100;
      if (c >= cost || c >= 100) continue;
      if (f.clear) {
        let ok = true;
        for (let s = p.s - p.halfL - d.halfL * 2; s <= p.s + p.halfL + d.halfL * 2 && ok; s += d.halfL) {
          const a = t.at(s, o, tmp), y = f.ground(a.x, a.z, d.ride.position.y);
          ok = f.clear(a.x, y, a.z, t.yaw(s), d.ride);
        }
        if (!ok) continue;
      }
      best = o; cost = c; this.side = side;
    }
    return best;
  }
}
