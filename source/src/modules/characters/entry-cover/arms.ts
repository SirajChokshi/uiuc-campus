import type { CabinHold } from '../cabinfit/types.ts';
import { Quaternion, Vector3 } from 'three/webgpu';
import { handsOf } from '../climb/carin/hands.ts';
import type { Baked } from '../anims.ts';
import type { Animator } from '../motion.ts';
import { ease } from '../motionfx/pose.ts';
import { fore, hand, HIPS, sx, upper, type Rig } from '../rig.ts';
import type { Car } from '../../vehicles/vehicle.ts';
import { frontTorn, tornOff } from '../../vehicles/entry-cover/torn.ts';

type Hold = CabinHold & { cabin?: { car: Car; seats: readonly { at: { x: number; y: number; z: number }; rear?: boolean }[] }; index?: number };

const V = () => new Vector3();
const hang = V(), wheel = V(), to = V(), pole = V(), side = V(), ahead = V(), kept = [0, 1, 2, 3].map(() => new Quaternion());

function loose(r: Rig, s: number, w: number, up: number) {
  const u = upper(s), sh = r.at[u], L = r.len(u, fore(s)) + r.len(fore(s), hand(s));
  side.set(sx(s), 0, 0).applyQuaternion(r.world[HIPS]).setY(0).normalize();
  ahead.set(0, 0, -1).applyQuaternion(r.world[HIPS]).setY(0).normalize();
  hang.copy(sh).addScaledVector(side, 0.16 * L).addScaledVector(ahead, 0.12 * L); hang.y -= 0.9 * L;
  wheel.copy(sh).addScaledVector(side, -0.02 * L).addScaledVector(ahead, 0.85 * L); wheel.y -= 0.25 * L;
  to.lerpVectors(hang, wheel, up);
  pole.copy(side).multiplyScalar(0.5).addScaledVector(ahead, -0.8); pole.y = -0.6;
  for (let i = 0; i < 4; i++) kept[i].copy(r.local[u + i]);
  r.arm(s, to, pole);
  r.grip(s, 0.25);
  for (let i = 0; i < 4; i++) { r.local[u + i].copy(kept[i].slerp(r.local[u + i], w)); r.fk1(u + i); }
}

export function idleArms(r: Rig, c: Baked, u: number, mirror: boolean, share = 1) {
  const hands = handsOf(c.clip);
  if (!hands?.length) return;
  const entering = c.clip.name === 'car_enter';
  for (const t of hands) {
    const s = mirror ? 1 - t.side : t.side;
    const w = share * (t.on === 'handle' ? 1 - ease(t.c + 0.08, t.d + 0.1, u) : entering ? 1 - ease(0.7, 0.8, u) : ease(0, 0.08, u) * (1 - ease(t.d, t.d + 0.12, u)));
    if (w > 0.002) loose(r, s, w, t.on === 'handle' ? 0 : entering ? ease(0.42, 0.72, u) : 1 - ease(0.04, 0.4, u));
  }
}

export function doorless(a: Animator, hold: CabinHold | null): boolean {
  const h = hold as Hold | null, door = a.cur.clip.door;
  if (!door || !h?.cabin) return false;
  const v = h.cabin.car, seat = h.cabin.seats[h.index ?? -1];
  if (!seat) return false;
  const side = Math.sign(door[0]) * (h.mirror ? -1 : 1);
  if (!seat.rear) return frontTorn(v, side);
  const leaf = v.doors?.of?.(seat.at);
  return !!leaf && tornOff(v, leaf.id);
}

export function idleArmsOf(a: Animator, r: Rig, hold: CabinHold | null, mirror: boolean) {
  if (doorless(a, hold)) idleArms(r, a.cur, Math.min(1, Math.max(0, a.time / a.cur.clip.dur)), mirror, a.leaving ? a.mix : 1);
}
