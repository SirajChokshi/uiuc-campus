import * as THREE from 'three/webgpu';
import type { Held } from '../../anims.ts';
import type { Piece } from '../../authored.ts';
import { Animator } from '../../motion.ts';
import { V, arm } from '../../motionfx/pose.ts';
import { fing, fore, hand, upper, type Rig } from '../../rig.ts';

type Part = (roughness: number, ...shapes: [THREE.BufferGeometry, number][]) => Piece[];

export const homeItems = (part: Part): Record<string, () => Piece[]> => ({
  spoon: () => part(0.7,
    [new THREE.CylinderGeometry(0.01, 0.01, 0.22, 6).translate(0, 0.06, 0).rotateX(-Math.PI / 4), 0xd2a86c],
    [new THREE.SphereGeometry(0.03, 8, 6).scale(0.4, 1.3, 0.9).translate(0, 0.18, 0).rotateX(-Math.PI / 4), 0xd2a86c]),
  knife: () => part(0.4,
    [new THREE.BoxGeometry(0.02, 0.028, 0.1), 0x2a2420],
    [new THREE.BoxGeometry(0.004, 0.04, 0.16).translate(0, -0.005, -0.13), 0xc8ccd0]),
  remote: () => part(0.5,
    [new THREE.BoxGeometry(0.022, 0.045, 0.17).translate(-0.005, 0, -0.05), 0x3a3d44],
    [new THREE.BoxGeometry(0.004, 0.03, 0.1).translate(-0.017, 0, -0.07), 0x9a9ea6]),
});

export function heldAt(h: Held | undefined, time: number, dur: number, before?: Held) {
  if (!h) return null;
  if (!h.during) return h;
  const u = time / dur;
  return (u >= h.during[0] || (before?.item === h.item && before.during?.[1] === Infinity)) && u < h.during[1] ? h : null;
}

let timed = false;
export function timeHeld() {
  const d = Object.getOwnPropertyDescriptor(Animator.prototype, 'held'), get = d?.get;
  if (timed || !d || !get) return;
  timed = true;
  Object.defineProperty(Animator.prototype, 'held', { ...d, get(this: Animator) {
    const h = get.call(this) as Held | null, c = this.cur.clip;
    return h?.during && h === c.held ? heldAt(h, this.time, c.dur, this.faded.clip.held) : h;
  } });
}

const f = new THREE.Vector3(), p = new THREE.Vector3(), t = new THREE.Vector3(), w = new THREE.Vector3();

export function hold(r: Rig, k: number, fist: THREE.Vector3, thumb: THREE.Vector3, fingers: THREE.Vector3, elbow: THREE.Vector3, grip = 0.7) {
  t.copy(thumb).normalize();
  f.copy(fingers).addScaledVector(t, -fingers.dot(t)).normalize();
  p.crossVectors(t, f).normalize();
  const along = r.rest[hand(1)].distanceTo(r.rest[fing(1)]) * 0.85;
  w.copy(fist).addScaledVector(f, -along).addScaledVector(p, -0.03);
  arm(r, 1, k, w.clone(), elbow, p.clone(), f.clone(), grip);
  if (k >= 0.999) {

    m.makeBasis(p.clone().negate(), f.clone().negate(), t.clone().negate());
    r.setWorld(hand(1), q.setFromRotationMatrix(m));
    r.fk1(fing(1));
  }
}
const m = new THREE.Matrix4(), q = new THREE.Quaternion();

export const REACH = { spoon: 0.2 };

export function turnFist(r: Rig, k: number, fist: THREE.Vector3, thumb: THREE.Vector3, fingers: THREE.Vector3, grip = 0.7, lead = false) {
  const sh = r.at[upper(1)], el = r.at[fore(1)], wr = r.at[hand(1)];
  const elbow = el.clone().sub(sh.clone().lerp(wr, 0.5));
  if (elbow.lengthSq() < 1e-6) elbow.set(0.6, -1, 0.3);
  if (lead) { const d = fingers.clone().normalize(); thumb = thumb.clone().addScaledVector(d, -thumb.dot(d)); }
  hold(r, k, fist, thumb, fingers, elbow, grip);
}

export const fistOf = (r: Rig) => {
  const h = r.rest[hand(1)], g = r.rest[fing(1)];
  return r.carry(hand(1), h.x - 0.03, h.y + (g.y - h.y) * 0.85, h.z + (g.z - h.z) * 0.85);
};
export const thumbOf = (r: Rig) => V(0, 0, -1).applyQuaternion(r.world[hand(1)]);
