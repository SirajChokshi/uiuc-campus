import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import type { Animator } from '../motion.ts';
import { arm, ease } from '../motionfx/pose.ts';
import type { MotionExtension, PoseFrame } from '../motionfx/registry.ts';
import { CHEST, fing, hand, sx, type Rig } from '../rig.ts';

export type Keepsake = 'guitar' | 'umbrella' | 'cards';

export interface Hold {
  kind: Keepsake;
  k: number;
  t: number;
  offer: boolean;
  live: () => boolean;
  at: Vector3;
  turn: Quaternion;
  scale: number;
  posed: boolean;
}

const holds = new Map<Animator, Hold>();
const animOf = (ch: object | null | undefined): Animator | null => (ch as { member?: { anim?: Animator } } | null | undefined)?.member?.anim ?? null;

export function newHold(kind: Keepsake, offer: boolean, live: () => boolean): Hold {
  return { kind, k: 0, t: 0, offer, live, at: new Vector3(), turn: new Quaternion(), scale: 1, posed: false };
}
export function holdOn(ch: object | null | undefined, h: Hold) {
  const a = animOf(ch);
  if (a && holds.get(a) === h) return;
  letGo(h);
  if (a) holds.set(a, h);
}
export function letGo(h: Hold) { for (const [a, q] of holds) if (q === h) holds.delete(a); }

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const Q = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));

interface Grip { s: number; on: Vector3; elbow: Vector3; palm: Vector3; point: Vector3; grip: number }
interface Way { at: Vector3; turn: Quaternion; grips: Grip[];   follow: number }

const WAYS: Record<Keepsake, Way> = {
  guitar: {
    at: V(0.06, 1.06, -0.2), turn: Q(0.12, 0.25, 1.08), follow: 1,
    grips: [
      { s: 0, on: V(0, 0.4, 0), elbow: V(-0.5, -1, 0.3), palm: V(0.1, 0.8, 0.5), point: V(0.1, 0.5, -1), grip: 0.6 },
      { s: 1, on: V(-0.02, -0.06, -0.1), elbow: V(1, 0.1, 0.5), palm: V(-0.2, -0.1, 1), point: V(-1, -0.5, 0), grip: 0.35 },
    ],
  },
  umbrella: {
    at: V(0.17, 1.17, -0.27), turn: Q(0.2, 0, 0.12), follow: 0.3,
    grips: [{ s: 1, on: V(0, 0, 0), elbow: V(0.5, -1, 0.4), palm: V(-1, 0, 0), point: V(-0.1, 0.1, -1), grip: 0.9 }],
  },
  cards: {
    at: V(-0.22, 1.18, -0.3), turn: Q(0.15, 0.3, 0.15), follow: 0.5,
    grips: [{ s: 0, on: V(0, 0.03, 0.02), elbow: V(-0.6, -1, 0.4), palm: V(0.8, 0.1, -0.5), point: V(0.3, 1, -0.4), grip: 0.6 }],
  },
};
const offer = (at: Vector3, turn: Quaternion, on: Vector3): Way => ({ at, turn, follow: 0.3, grips: [{ s: 1, on, elbow: V(0.6, -1, 0.4), palm: V(-1, 0, 0), point: V(0, 0.2, -1), grip: 0.7 }] });
const OFFER: Record<Keepsake, Way> = {
  guitar: offer(V(0.22, 0.95, -0.42), Q(0, 0, 0.25), V(0, 0.38, 0)),
  umbrella: offer(V(0.14, 1.15, -0.42), Q(0, 0, 0), V(0, 0, 0)),
  cards: offer(V(0.14, 1.15, -0.42), Q(0, 0, 0), V(0, 0.02, 0)),
};

const wayOf = (kind: Keepsake, offer: boolean) => (offer ? OFFER : WAYS)[kind];

export function restOf(kind: Keepsake, offer: boolean, at: Vector3, turn: Quaternion) {
  const w = wayOf(kind, offer);
  at.copy(w.at); turn.copy(w.turn);
}

const at = V(0, 0, 0), fist = V(0, 0, 0), wrist = V(0, 0, 0), elbow = V(0, 0, 0), palm = V(0, 0, 0), point = V(0, 0, 0), on = V(0, 0, 0), UP = V(0, 1, 0);
const turn = new Quaternion(), tilt = new Quaternion(), none = new Quaternion(), yaw = new Quaternion();

function fistOf(r: Rig, s: number, out: Vector3) {
  out.lerpVectors(r.rest[hand(s)], r.rest[fing(s)], 0.85);
  return r.carry(hand(s), out.x - sx(s) * 0.03, out.y, out.z, out);
}

const DOWNED = /^(down|get_up|roll|sit|drive|ride|car_|tumble|kneel|cower)/;

export function poseHold(r: Rig, f: PoseFrame) {
  if (!holds.size) return;
  const h = holds.get(f.animator);
  if (!h) return;
  if (!h.live()) { holds.delete(f.animator); return; }
  if (DOWNED.test(f.animator.cur.clip.name)) return;
  const w = wayOf(h.kind, h.offer), k = ease(0, 1, h.k);
  tilt.slerpQuaternions(none, r.world[CHEST], w.follow);
  r.carry(CHEST, w.at.x, w.at.y, w.at.z, at);
  turn.multiplyQuaternions(tilt, w.turn);
  const glad = h.offer ? 0 : ease(0.1, 0.5, h.t) * (1 - ease(3, 4, h.t));
  if (h.kind === 'cards') at.y += 0.1 * glad + 0.015 * glad * Math.sin(h.t * 9);
  for (let i = 0; i < w.grips.length; i++) {
    const g = w.grips[i];
    on.copy(g.on);
    if (h.kind === 'guitar' && i === 1) on.x += Math.sin(h.t * 16) * 0.06 * glad;
    fist.copy(on).applyQuaternion(turn).add(at);
    elbow.copy(g.elbow).applyQuaternion(tilt); palm.copy(g.palm).normalize().applyQuaternion(tilt); point.copy(g.point).normalize().applyQuaternion(tilt);
    wrist.copy(fist).addScaledVector(point, -0.087).addScaledVector(palm, -0.03);
    arm(r, g.s, k, wrist, elbow, palm, point, g.grip);
  }
  const g = w.grips[0];
  at.copy(fistOf(r, g.s, fist)).sub(on.copy(g.on).applyQuaternion(turn));
  yaw.setFromAxisAngle(UP, f.yaw);
  h.at.copy(at).multiplyScalar(f.scale).applyQuaternion(yaw);
  h.at.x += f.x; h.at.y += f.y; h.at.z += f.z;
  h.turn.multiplyQuaternions(yaw, turn);
  h.scale = f.scale;
  h.posed = true;
}

export default { hook: () => poseHold } satisfies MotionExtension;
