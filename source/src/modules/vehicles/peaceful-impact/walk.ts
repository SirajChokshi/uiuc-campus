import { isSeated } from '../../characters/climb/indoor/names.ts';
import type { Vehicle } from '../api.ts';

interface V3 { x: number; y: number; z: number }
interface Walk {
  x: number; z: number; t: number; vx: number; vz: number;
  moved: number; seen: number;
  jumped: boolean; sat: boolean;
  foot: boolean;
  car: Vehicle | null;
  lx: number; lz: number; cx: number; cz: number; carried: number;
}

const FASTEST = 12;
const STILL = 0.15, FORGOT = 1;
const CARRIED = 1.5;

export class Walks {
  private all = new WeakMap<object, Walk>();

  see(who: object, p: V3, t: number) {
    let k = this.all.get(who);
    if (!k) this.all.set(who, (k = { x: p.x, z: p.z, t, vx: 0, vz: 0, moved: t, seen: t, jumped: false, sat: false, foot: false, car: null, lx: 0, lz: 0, cx: 0, cz: 0, carried: 0 }));
    const dt = t - k.t;
    if (k.seen === t) return k;
    k.jumped = false;
    if (k.sat) { k.x = p.x; k.z = p.z; k.t = k.moved = t; k.vx = k.vz = 0; }
    else if (dt < 0 || t - k.seen > FORGOT) {
      k.x = p.x; k.z = p.z; k.t = k.moved = t; k.vx = k.vz = 0;
      k.foot = false; k.car = null; k.carried = 0; k.sat = false;
    } else {
      const dx = p.x - k.x, dz = p.z - k.z, d = Math.hypot(dx, dz);
      if (d > 1.2 && d > FASTEST * dt) {
        k.jumped = true;
        k.x = p.x; k.z = p.z; k.t = k.moved = t; k.vx = k.vz = 0;
      } else if (d > 1e-3) {
        const vx = dx / dt, vz = dz / dt, s = Math.hypot(vx, vz), c = s > FASTEST ? FASTEST / s : 1;
        const was = k.vx * k.vx + k.vz * k.vz, e = was < 0.04 ? 1 : Math.min(1, dt * 15);
        k.vx += (vx * c - k.vx) * e; k.vz += (vz * c - k.vz) * e;
        k.x = p.x; k.z = p.z; k.t = k.moved = t;
      } else if (t - k.moved > STILL) { k.t = t; k.vx = k.vz = 0; }
      else if (t - k.moved > 0.05) { k.vx *= 0.7; k.vz *= 0.7; }
    }
    k.seen = t;
    return k;
  }

  board(who: object, p: V3, t: number) {
    const k = this.see(who, p, t);
    k.foot = false; k.car = null; k.carried = 0; k.sat = true;
  }

  aboard(k: Walk, p: V3, car: Vehicle | null, anim?: string) {
    if (!car) { k.sat = false; k.foot = true; k.car = null; k.carried = 0; return false; }
    if (!k.foot) return true;
    k.sat = false;
    if (k.jumped || (anim && isSeated(anim)) || p.y - car.position.y > 0.5) { k.foot = false; k.car = null; return true; }
    const dx = p.x - car.position.x, dz = p.z - car.position.z, fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
    const lx = dx * fx + dz * fz, lz = dz * fx - dx * fz;
    if (k.car !== car || Math.hypot(lx - k.lx, lz - k.lz) > 0.25) {
      k.car = car; k.lx = lx; k.lz = lz; k.cx = car.position.x; k.cz = car.position.z; k.carried = 0;
      return false;
    }
    k.carried = Math.hypot(car.position.x - k.cx, car.position.z - k.cz);
    if (k.carried < CARRIED) return false;
    k.foot = false; k.car = null;
    return true;
  }
}
