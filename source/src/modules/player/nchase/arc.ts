import { GROUP, RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';
import type { Clear } from '../camrig/boom.ts';
import { clamp, ease } from '../camrig/math.ts';

const MARGIN = 2.2;
const AGAIN = 0.15;
const SAMPLES = 9, SHARES = [1, 0.5], STILL = [0];
const GAIN = 3;

export class Arc {
  at: V3 = { x: 0, y: 0, z: 0 };
  pitch = 0.14;
  len = 6;
  width = 1.9;
  length = 4.8;
  yaw = 0;
  vx = 0;
  vz = 0;
  clear: Clear | null = null;
  turned = 0;
  private wait = 0;
  private o: V3 = { x: 0, y: 0, z: 0 };
  private d: V3 = { x: 0, y: 0, z: 0 };

  reset() { this.wait = 0; }

  may(from: number, way: number, secs: number, dt: number) {
    if (!this.clear) return true;
    if ((this.wait -= dt) > 0) return false;
    this.wait = AGAIN;
    const open = this.lack(from, way * Math.PI, secs) <= 0 || this.lack(from, -way * Math.PI, secs) <= 0;
    if (open) this.wait = 0;
    return open;
  }

  pick(from: number, turn: number, secs: number, midway: boolean) {
    this.turned = 0;
    if (!this.clear || midway || Math.abs(turn) < 2.5) return 0;
    const a = this.lack(from, turn, secs);
    if (a <= 0) return 0;
    const by = -Math.sign(turn) * 2 * Math.PI;
    const b = this.lack(from, turn + by, secs);
    if (b > 0 && b > a - 0.5) return 0;
    this.turned = Math.sign(turn + by);
    return by;
  }

  private lack(from: number, turn: number, secs: number) {
    const clear = this.clear!, o = this.o, d = this.d;
    const speed = Math.hypot(this.vx, this.vz);
    const pace = speed > 0.5 ? 1 : 0;
    let stride = 0;
    if (pace > 0) {
      d.x = this.vx / speed; d.y = 0; d.z = this.vz / speed;
      stride = Math.max(0, clear(this.at, d, gone(speed, secs) + this.length / 2) - this.length / 2);
    }
    const c = Math.cos(this.pitch);
    let worst = 0;
    for (let i = 1; i < SAMPLES; i++) {
      const u = i / SAMPLES, a = from + turn * ease(u);
      d.x = Math.sin(a) * c; d.y = Math.sin(this.pitch); d.z = Math.cos(a) * c;
      const side = Math.abs(Math.sin(a - this.yaw)), along = Math.abs(Math.cos(a - this.yaw));
      const edge = Math.min((this.width / 2) / Math.max(side, 1e-3), (this.length / 2) / Math.max(along, 1e-3));
      const need = Math.min(this.len - 0.3, (edge + clamp(this.len - this.length / 2 - 1, 1.2, MARGIN)) / c);
      for (const k of pace ? SHARES : STILL) {
        const m = (Math.min(stride, gone(speed, secs * u)) * k) / Math.max(speed, 1e-3);
        o.x = this.at.x + this.vx * m; o.y = this.at.y; o.z = this.at.z + this.vz * m;
        worst = Math.max(worst, need - clear(o, d, need));
      }
    }
    return worst;
  }
}

const gone = (speed: number, t: number) => speed * t + (GAIN * t * t) / 2;

export function arcProbe(ctx: Ctx, body: Body, arc: Arc, blocks: (c: RAPIER.Collider) => boolean) {
  const ball = new RAPIER.Ball(0.3);
  let car: Vehicle | null = null;
  const stops = (c: RAPIER.Collider) => {
    const t = ctx.physics.tagOf(c);
    if (t?.ref === car) return false;
    if (t?.kind === 'home') return true;
    const o = t?.kind === 'vehicle' ? (t.ref as Vehicle | undefined) : undefined;
    return !(o && Math.abs(o.speed) > 1) && blocks(c);
  };
  const clear: Clear = (from, dir, dist) => body.sweep(from, dir, dist, ball, GROUP.static | GROUP.vehicle, car?.body?.isValid() ? car.body : undefined, stops);
  return (v: Vehicle, at: V3, pivot: number, pitch: number, len: number, vel: V3) => {
    car = v; arc.clear = clear;
    arc.at.x = at.x; arc.at.y = at.y + pivot; arc.at.z = at.z;
    arc.pitch = Math.max(0.05, pitch); arc.len = len; arc.width = v.size.x; arc.length = v.size.z; arc.yaw = v.yaw;
    arc.vx = vel.x; arc.vz = vel.z;
  };
}
