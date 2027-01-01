import { Vector3 } from 'three';
import type { Physics } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import type { Chassis } from '../chassis.ts';
import { clamp, type Exchange, type Meeting, type Moving, type Slab } from '../impact/boxes.ts';
import type { Heaves } from '../impact/heave.ts';
import type { Blow } from '../impact/index.ts';
import { HEAVY } from '../impact/weight.ts';
import type { Car } from '../vehicle.ts';

const WHOLE = 0.95;
const MOST_SPIN = 3.2;
export const MOST_HOLD = 8;
const LEAN = 0.2;

const reach = (s: Slab, ax: number, az: number) => s.hl * Math.abs(s.fx * ax + s.fz * az) + s.hw * Math.abs(s.fz * ax - s.fx * az);
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export interface Tangle {
  e: Exchange;
  held: number;
  ux: number; uz: number;
  aside: number;
}

export function tangle(a: Moving, b: Moving, at: Meeting, e: Exchange): Tangle | null {
  const rx = a.vx - b.vx, rz = a.vz - b.vz, rel = Math.hypot(rx, rz);
  if (rel <= 10) return null;
  const ux = rx / rel, uz = rz / rel, dx = b.x - a.x, dz = b.z - a.z;
  if (dx * ux + dz * uz <= 0) return null;
  const square = -(ux * at.nx + uz * at.nz), lie = Math.abs(a.fx * b.fx + a.fz * b.fz);
  const angled = Math.max(1 - smooth(0.92, 0.98, square), smooth(0.2, 0.5, 2 * lie * Math.sqrt(Math.max(0, 1 - lie * lie))));
  const aside = Math.abs(dz * ux - dx * uz) / (reach(a, -uz, ux) + reach(b, -uz, ux));
  const held = smooth(0.3, 0.65, square) * (1 - smooth(0.6, 0.9, aside)) * angled * smooth(10, 16, rel);
  if (held < 0.05) return null;
  const got = -((e.ax - e.bx) * ux + (e.az - e.bz) * uz);
  const still = 1 - 0.7 * smooth(3, 10, Math.min(Math.hypot(a.vx, a.vz), Math.hypot(b.vx, b.vz)));
  const more = Math.max(0, rel * WHOLE * (1 - 0.6 * Math.max(0, aside - 0.05)) - got) * held * still;
  const sa = b.mass / (a.mass + b.mass), sb = 1 - sa;
  const weight = held * smooth(18, 24, rel) * (1 - smooth(0.35, 0.6, aside));
  return {
    held, ux, uz, aside,
    e: { ...e, closing: e.closing + Math.max(0, rel - e.closing) * weight, ax: e.ax - ux * more * sa, az: e.az - uz * more * sa, bx: e.bx + ux * more * sb, bz: e.bz + uz * more * sb },
  };
}

export function holdFor(T: Tangle, m: Moving, first: boolean) {
  const s = first ? 1 : -1, ux = T.ux * s, uz = T.uz * s;
  const nose = smooth(10, 14, m.vx * ux + m.vz * uz) * smooth(0.7, 0.9, m.fx * ux + m.fz * uz);
  return MOST_HOLD * nose * T.held * (1 - smooth(0.15, 0.5, T.aside));
}

const plain = (v: Car) => !v.spec.two && !v.trailer && v.spec.mass >= 800 && v.spec.mass <= HEAVY && v.owner !== 'activities' && !v.depth;
const loose = (v: Car) => plain(v) && !(v as Vehicle).giveWay && !v.spec.emergency && v.owner !== 'police' && v.owner !== 'transit';

interface Caught { v: Car; c: Chassis; t: number; rest: Vector3 }
const up = new Vector3(), turn = new Vector3(), out = { x: 0, y: 0, z: 0 };

function push(v: Car, dx: number, dz: number) {
  const b = v.body!, l = b.linvel();
  out.x = l.x + dx; out.y = l.y; out.z = l.z + dz;
  b.setLinvel(out, true);
}

export class Tangles {
  private ctx: Ctx; private p: Physics;
  private live = new Map<Car, Caught>();
  private passing = false;
  constructor(ctx: Ctx) { this.ctx = ctx; this.p = ctx.physics; }
  get any() { return this.live.size > 0; }

  meet(B: Blow, heaves: Heaves) {
    if (this.passing || B.shear) return false;
    const first = B.v.driver === 'player', me = first ? B.v : B.o, them = first ? B.o : B.v;
    if (me.driver !== 'player' || !plain(me) || !loose(them) || !me.chassis || !them.chassis || !me.body?.isValid() || !them.body?.isValid()) return false;
    if (this.ctx.services.activities?.active) return false;
    const T = tangle(B.a, B.b, B.at, B.e);
    if (!T) return false;
    const e = T.e;
    push(B.v, e.ax - B.e.ax, e.az - B.e.az);
    push(B.o, e.bx - B.e.bx, e.bz - B.e.bz);
    this.passing = true;
    heaves.pair({ ...B, e, dva: Math.hypot(e.ax, e.az), dvb: Math.hypot(e.bx, e.bz) });
    this.passing = false;
    heaves.snag(me, them, holdFor(T, first ? B.a : B.b, first));
    up.set(0, 1, 0).applyQuaternion(them.curQ);
    if (up.y < 0.95 || them.chassis.water || T.held < 0.3) return true;
    if (!this.live.size) this.p.afterStep.add(this.step);
    this.live.set(them, { v: them, c: them.chassis, t: 0, rest: up.clone() });
    return true;
  }

  drop(v: Car) {
    this.live.delete(v);
    if (!this.live.size) this.p.afterStep.delete(this.step);
  }

  private step = (dt: number) => {
    for (const C of this.live.values()) {
      const { v, c } = C;
      if ((C.t += dt) > 1.5 || !v.alive || v.chassis !== c || !c.body.isValid() || c.water || c.state.airTime > 0.5 || v.driver === 'player') { this.drop(v); continue; }
      up.set(0, 1, 0).applyQuaternion(v.curQ);
      if (up.y < 0.6) { this.drop(v); continue; }
      const b = c.body, w = b.angvel();
      turn.crossVectors(up, C.rest);
      const off = turn.length(), y = clamp(w.y, -MOST_SPIN, MOST_SPIN);
      let x = w.x, z = w.z;
      if (off > LEAN) {
        turn.divideScalar(off);
        const add = clamp((off - LEAN) * 10 - (x * turn.x + z * turn.z), 0, 40 * dt);
        x += turn.x * add; z += turn.z * add;
      }
      if (x === w.x && y === w.y && z === w.z) continue;
      out.x = x; out.y = y; out.z = z;
      b.setAngvel(out, false);
    }
  };
}
