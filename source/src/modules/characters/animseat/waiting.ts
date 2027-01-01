import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import type { RideFit } from '../api.ts';
import type { Animator } from '../motion.ts';
import { addBend, clamp, damp, ease } from '../motionfx/pose.ts';
import { CHEST, HEAD, NECK, SPINE, type Rig, thigh, upper } from '../rig.ts';
import { propFoot } from './prop.ts';

interface TwoWheeler { id: number; object: Object3D; driver: string; speed: number; unoccupied?: boolean }
interface Wait { k: number; side: number; down: boolean }

const waits = new WeakMap<Object3D, Wait>();
const LEAN = 0.07;

export function waitLean(v: TwoWheeler, dt: number) {
  let w = waits.get(v.object);
  if (v.driver !== 'ai' || v.unoccupied) { if (w) waits.delete(v.object); return 0; }
  const sp = Math.abs(v.speed);
  if (!w) waits.set(v.object, (w = { k: sp < 0.5 ? 1 : 0, side: v.id % 3 === 0 ? 1 : 0, down: sp < 0.5 }));
  w.down = sp < (w.down ? 1.1 : 0.6);
  w.k += ((w.down ? 1 : 0) - w.k) * damp(w.down ? 6 : 9, dt);
  if (!w.down && w.k < 0.005) w.k = 0;
  return (w.side ? -LEAN : LEAN) * ease(0, 1, w.k);
}

const ENDS = [upper(0), upper(1), thigh(0), thigh(1)];
const at = ENDS.map(() => new Vector3()), turn = ENDS.map(() => new Quaternion()), ground = new Vector3(), sole = new Quaternion();

export function waitAstride(R: Rig, o: Object3D, a: Animator, fit: RideFit | null) {
  const w = o.parent && waits.get(o.parent);
  if (!w || w.k <= 0) return;
  const name = a.cur.clip.name;
  if (name !== 'ride' && name !== 'ride_stand') return;
  const k = ease(0, 1, w.k), dir = w.side ? 1 : -1, roll = o.rotation.z;
  const lift = clamp(o.position.x * Math.sin(roll) + o.position.y * Math.cos(roll), -0.4, 0.4);
  for (let i = 0; i < 4; i++) { at[i].copy(R.at[ENDS[i] + 2]); turn[i].copy(R.world[ENDS[i] + 2]); }
  const share = name === 'ride_stand' ? 0.3 : fit && !fit.crank ? 0.5 : 1;
  R.root.x += dir * 0.12 * k * share;
  R.root.y -= 0.1 * k * share;
  R.root.z -= 0.06 * k * share;
  R.root.y -= propFoot(R, w.side, lift, roll, ground, sole) * k;
  const i = 2 + w.side;
  at[i].lerp(ground, k); at[i].y += 0.05 * Math.sin(Math.PI * k);
  turn[i].slerp(sole, k);
  const lean = -0.14 * k * share;
  addBend(R, SPINE, lean * 0.6); addBend(R, CHEST, lean * 0.4);
  addBend(R, NECK, -lean * 0.4); addBend(R, HEAD, -lean * 0.4);
  R.fk();
  for (let j = 0; j < 4; j++) { R.reach(ENDS[j], at[j], j < 2 ? -0.02 : 0.05); R.turnTo(ENDS[j] + 2, turn[j]); }
}
