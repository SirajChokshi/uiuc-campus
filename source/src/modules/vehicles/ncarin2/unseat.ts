import { Quaternion, Vector3 } from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import { throwFrom } from '../../characters/animseat/thrown.ts';
import type { Anim, Appearance, Character } from '../../characters/api.ts';
import type { Vehicle } from '../api.ts';
import { occupantOf } from '../occupant.ts';
import { Fall } from '../twowheel/fall.ts';
import { smooth } from '../twowheel/model.ts';
import type { Car } from '../vehicle.ts';
import { coverTumbleOff } from '../peaceful-cover/off.ts';

interface Frames { abandon(v: Car, side: number, upright?: boolean): void }
const frames = new WeakMap<Ctx, Frames>();
export const keepFrames = (ctx: Ctx, f: Frames) => { frames.set(ctx, f); };

export const canUnseat = (ctx: Ctx, v: Vehicle) => frames.has(ctx) && !!(v as Car).spec?.two && !!ctx.services.characters?.create;

export const riderLook = (ctx: Ctx, v: Vehicle): Appearance => ctx.services.characters?.driver?.(v, occupantOf(v as Car)) ?? occupantOf(v as Car);

export interface Leaving {
  who: Character;
  pos: Vector3;
  readonly yaw: number;
  readonly side: number;
  step(dt: number): boolean;
}

export function throwOff(ctx: Ctx, v: Vehicle, speed: number, side: number, thud: () => void): Leaving | null {
  if (coverTumbleOff()) return null;
  const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), sp = Math.max(0, speed);
  const f = new Fall(ctx, v as Car, { x: fx * sp, y: 0, z: fz * sp }, side, thud, { look: riderLook(ctx, v), lie: 1.1, rise: 1, pace: 3 });
  const who = f.who;
  if (!who) return null;
  return { who, pos: f.pos, side: f.side, get yaw() { return f.yaw; }, step(dt) { f.update(dt, false); return !f.returning; } };
}

export function layFrame(ctx: Ctx, v: Vehicle, side: number, speed: number) {
  const c = v as Car;
  c.speed = Math.min(Math.max(0, speed), 7);
  c.setKinematic(true); c.setKinematic(false);
  frames.get(ctx)?.abandon(c, side, true);
}

const STEP_OFF = 0.45;
export function climbOff(v: Vehicle, who: Character, to: Vector3, then: Anim): Leaving {
  const c = v as Car, r = c.rider, o = who.object, from = new Vector3(), turn = new Quaternion(), up = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), c.yaw);
  const yaw = c.yaw, pos = new Vector3();
  if (r) { r.object.updateWorldMatrix(true, false); r.object.getWorldPosition(from); r.object.getWorldQuaternion(turn); }
  else { from.copy(c.position); turn.copy(up); }
  if (c.model.fit) who.fitRide?.(c.model.fit);
  who.play(c.model.anim, 0); who.update(1.2);
  if (r) { who.followRide?.(r, 'off'); throwFrom(o, r.object); }
  o.position.copy(from); o.quaternion.copy(turn); pos.copy(from);
  let t = 0;
  return {
    who, pos, yaw, side: 0,
    step(dt) {
      if (t === 0) who.play(then, 0);
      t += Math.max(dt, 1e-3);
      const k = smooth(0, STEP_OFF, t);
      pos.lerpVectors(from, to, k);
      o.position.copy(pos); o.quaternion.slerpQuaternions(turn, up, k);
      if (t < STEP_OFF) return true;
      o.rotation.set(0, yaw, 0); who.fitRide?.(null);
      return false;
    },
  };
}
