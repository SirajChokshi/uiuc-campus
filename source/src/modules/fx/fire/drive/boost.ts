import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import { fireOf, type FirePatch, type FireService } from '../api.ts';
import { DriveSource, clamp01 } from './source.ts';

interface Matrix { elements: ArrayLike<number> }
interface Booster {
  flame: number;
  yaw: number;
  speed: number;
  position: V3;
  object: { userData: Record<string, unknown>; visible?: boolean };
  model: { exhaust: readonly (readonly [string, readonly [number, number, number]])[] };
  trailer?: { joint: { z: number } } | null;
  body?: { isValid(): boolean; linvel(): V3 } | null;
  yawRate?: number;
}

const BACK: V3 = { x: 0, y: 0, z: 1 }, UP: V3 = { x: 0, y: 1, z: 0 };

class BoostFlame {
  private src: DriveSource;
  private v: Booster;
  private pipes: Booster['model']['exhaust'];
  private axes = new Float32Array(9);
  private x = 0; private y = 0; private z = 0; private yaw = 0;
  private ahead = 0;

  constructor(v: Booster) {
    this.v = v;
    this.pipes = v.model.exhaust;
    const patches: FirePatch[] = this.pipes.map(([, q]) => ({ at: { x: q[0], y: q[1], z: q[2] }, width: 0.08, length: 0.08, shape: 'jet', out: q[1] > 2 ? UP : BACK, height: 1.5 }));
    this.src = new DriveSource('boost', {
      fuel: 'gas', age: 0.4, light: 0.25, shimmer: 0.3, pose: (p) => {
        const a = this.ahead, turn = (this.v.yawRate ?? 0) * a, c = Math.cos(turn), s = Math.sin(turn), m = this.axes;
        if (turn) {
          for (let i = 0; i < 9; i += 3) { const x = m[i], z = m[i + 2]; m[i] = x * c + z * s; m[i + 2] = z * c - x * s; }
        }
        this.x += this.src.vel.x * a; this.y += this.src.vel.y * a; this.z += this.src.vel.z * a; this.yaw += turn;
        p.x = this.x; p.y = this.y; p.z = this.z; p.yaw = this.yaw; p.axes = m;
        return true;
      },
    }, patches);
    this.src.spec.velocity = this.src.vel;
  }

  fits(v: Booster) { return this.pipes === v.model.exhaust; }

  run(s: FireService, body: Matrix, rear: Matrix, time: number, dt: number) {
    const v = this.v, m = body.elements, a = this.axes;
    a[0] = m[0]; a[1] = m[1]; a[2] = m[2]; a[3] = m[4]; a[4] = m[5]; a[5] = m[6]; a[6] = m[8]; a[7] = m[9]; a[8] = m[10];
    this.x = m[12]; this.y = m[13]; this.z = m[14]; this.yaw = v.yaw;
    this.ahead = dt > 0 && dt < 0.1 ? dt : 0;
    const vel = this.src.vel;
    if (v.body?.isValid()) { const l = v.body.linvel(); vel.x = l.x; vel.y = l.y; vel.z = l.z; }
    else { vel.x = -Math.sin(v.yaw) * v.speed; vel.y = 0; vel.z = -Math.cos(v.yaw) * v.speed; }
    for (let i = 0; i < this.pipes.length; i++) {
      const q = this.pipes[i][1], at = this.src.patches[i].at;
      this.src.each[i] = 0.75 + 0.25 * Math.sin(time * 70 + q[0]);
      if (!v.trailer || q[2] <= v.trailer.joint.z) continue;
      const r = rear.elements;
      const x = r[0] * q[0] + r[4] * q[1] + r[8] * q[2] + r[12] - m[12], y = r[1] * q[0] + r[5] * q[1] + r[9] * q[2] + r[13] - m[13], z = r[2] * q[0] + r[6] * q[1] + r[10] * q[2] + r[14] - m[14];
      at.x = x * a[0] + y * a[1] + z * a[2]; at.y = x * a[3] + y * a[4] + z * a[5]; at.z = x * a[6] + y * a[7] + z * a[8];
    }
    this.src.heat = clamp01(v.flame);
    this.src.spec.floor = v.position.y;
    this.src.hold(s, true);
  }

  end() { this.src.end(true); }
}

const boosts = new WeakMap<object, BoostFlame>();

export function boostFlame(ctx: Ctx, v: Booster, body: Matrix, rear: Matrix, time: number, dt: number) {
  let b = boosts.get(v);
  if (v.flame <= 0.02 || v.object.userData.electric || !v.model.exhaust.length) { if (b) { b.end(); boosts.delete(v); } return; }
  const s = fireOf(ctx) ?? ctx.services?.fx?.fire;
  if (!s) return;
  if (!b || !b.fits(v)) { b?.end(); boosts.set(v, (b = new BoostFlame(v))); }
  b.run(s, body, rear, time, dt);
}
