
import { yawForward } from '../../../core/geo.ts';
import type { Body, Driver } from '../driver.ts';
import type { Obstacles } from '../nav.ts';
import { fend, sink } from '../npolice/contact.ts';
import { Hull } from '../npolice/walls.ts';

interface Car { position: { x: number; y: number; z: number }; size: { x: number; z: number }; yaw: number; speed: number; owner?: string; driver?: string }
export interface Mate { d: Driver; y: number; mode: string; cutting: boolean; pulling?: boolean; v: { id: number } }
interface Last { x: number; z: number; yaw: number; held: number }

const last = new WeakMap<Driver, Last>();
const hulls = new WeakMap<Obstacles, Hull>();
const near: Body[] = [];

const body = (o: Driver): Body => { const [fx, fz] = yawForward(o.yaw); return { x: o.x, z: o.z, vx: fx * o.speed, vz: fz * o.speed, hw: o.hw, hl: o.hl, yaw: o.yaw }; };

function yields(c: Mate, o: Mate, mine: number, theirs: number) {
  if (o.cutting !== c.cutting) return o.cutting;
  if (Math.abs(mine - theirs) > 1.5) return mine > theirs;
  return c.v.id > o.v.id;
}

function room(c: Mate, o: Mate, b: Body, fx: number, fz: number, reach: number) {
  const d = c.d, ox = b.x - d.x, oz = b.z - d.z, al = ox * fx + oz * fz, sd = -ox * fz + oz * fx;
  if (al < 0 || al > reach + d.hl + b.hl || Math.abs(sd) > reach + 6) return Infinity;
  const [gx, gz] = yawForward(b.yaw), same = gx * fx + gz * fz, v = Math.max(0, b.vx * fx + b.vz * fz);
  const moving = Math.abs(o.d.speed) > 2 && same < 0.7;
  if (moving && same > -0.7) {
    const theirs = -(ox * gx + oz * gz);
    if (theirs > 0 && !yields(c, o, al, theirs)) return Infinity;
  } else if (same >= 0.7 && v >= d.speed) return Infinity;
  if (!moving && Math.abs(sd) > d.hw + b.hl + 4) return Infinity;
  const bend = (d.steer * 0.66) / 3, at = moving ? { ...b } : b;
  for (let k = 0.4; k <= reach; k += k < 5 ? 0.8 : 2) {
    if (moving) { const t = k / Math.max(4, d.speed); at.x = b.x + b.vx * t; at.z = b.z + b.vz * t; }
    const a = bend * Math.min(k, 6), [mx, mz] = yawForward(d.yaw + a / 2);
    if (sink(d.x + mx * k, d.z + mz * k, d.yaw + a, d.hw, d.hl, at) <= 0) continue;
    const gap = k - 1.5;
    return Math.max(0, v + (gap > 0 ? Math.sqrt(2 * 10 * gap) : gap * 2));
  }
  return Infinity;
}

export function keepApart(c: Mate, cars: readonly Mate[], dt: number, obs: Obstacles, traffic?: { near(x: number, z: number, r: number): readonly Car[] }) {
  const d = c.d;
  let L = last.get(d);
  if (!L) last.set(d, (L = { x: d.x, z: d.z, yaw: d.yaw, held: 0 }));
  const px = L.x, pz = L.z, pyaw = L.yaw;
  if (dt > 0 && c.mode !== 'block' && Math.abs(d.x - px) + Math.abs(d.z - pz) < 6) {
    const [fx, fz] = yawForward(d.yaw), reach = Math.min(55, 4 + Math.max(0, d.speed) ** 2 / 20);
    let cap = Infinity;
    near.length = 0;
    for (const o of cars) {
      if (o === c || Math.abs(o.d.x - d.x) > reach + 8 || Math.abs(o.d.z - d.z) > reach + 8 || Math.abs(o.y - c.y) > 3) continue;
      const b = body(o.d);
      if (d.speed > 0.5) cap = Math.min(cap, room(c, o, b, fx, fz, reach));
      if (Math.abs(b.x - d.x) < 7 && Math.abs(b.z - d.z) < 7) near.push(b);
    }
    if (traffic && (c.cutting || c.pulling || d.arrived || !d.path || d.shoved || c.mode === 'parked')) {
      for (const v of traffic.near(d.x, d.z, 9)) {
        if (v.owner === 'police' || v.driver === 'player' || v.size.z < 2 || Math.abs(v.position.y - c.y) > 3) continue;
        const [gx, gz] = yawForward(v.yaw);
        near.push({ x: v.position.x, z: v.position.z, vx: gx * v.speed, vz: gz * v.speed, hw: v.size.x / 2, hl: v.size.z / 2, yaw: v.yaw });
      }
    }
    if (cap < d.speed) d.speed = Math.max(cap, d.speed - (d.speed - cap > 6 ? 30 : 18) * dt);
    let stopped = false;
    if (near.length) {
      let hull = hulls.get(obs);
      if (!hull) hulls.set(obs, (hull = new Hull(obs)));
      const H = hull;
      stopped = fend(d, px, pz, pyaw, near, dt, (x, z) => !H.blocks(d, x, z));
    }
    L.held = stopped ? L.held + dt : Math.max(0, L.held - dt * 0.5);
    if (stopped && L.held > 1) d.stuck += dt;
  }
  L.x = d.x; L.z = d.z; L.yaw = d.yaw;
}
