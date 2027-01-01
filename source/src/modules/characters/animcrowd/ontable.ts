import { Quaternion, Vector3 } from 'three/webgpu';
import type { Animator } from '../motion.ts';
import { clamp, ease } from '../motionfx/pose.ts';
import { CHEST, SPINE, hand, upper, type Rig } from '../rig.ts';
import type { Surface } from './tables.ts';

const MADE: Record<string, number> = {
  sit_eat: 0.75, sit_drink: 0.75, sit_type: 0.75, sit_read: 0.75, sit_talk: 0.75, sit_table: 0.75, sit_work: 0.75, indoor_bite: 0.75, indoor_write: 0.75,
  work_scoop: 0.9, work_stir: 0.9, indoor_work_chop: 0.9, indoor_work_wipe: 0.9, indoor_work_lab: 0.9,
};
export const onSurface = (a: string) => a in MADE;

const EDGE = 0.32, REACH = 0.12;
export const SEATED_EDGE = 0.42, STANDING_EDGE = 0.52;

interface Place extends Surface { x: number; y: number; z: number }
const places = new Map<number, Place>();
const key = (i: number, j: number) => i * 65536 + j;

export function noteSurface(x: number, y: number, z: number, s: Surface) {
  if (places.size >= 2048) places.delete(places.keys().next().value!);
  places.set(key(Math.round(x * 2), Math.round(z * 2)), { ...s, x, y, z });
}

function placeAt(x: number, y: number, z: number) {
  const i = Math.round(x * 2), j = Math.round(z * 2);
  let best: Place | null = null, near = 0.2;
  for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
    const p = places.get(key(i + u, j + v));
    if (!p || Math.abs(p.y - y) > 0.2) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < near) { near = d; best = p; }
  }
  return best;
}

const known = new WeakMap<Animator, { x: number; z: number; clip: object; at: Place | null }>();
const goal = new Vector3(), bend = new Quaternion(), X = new Vector3(1, 0, 0);
const hands = [new Vector3(), new Vector3()], turns = [new Quaternion(), new Quaternion()];

export function fitToSurface(r: Rig, a: Animator, x: number, y: number, z: number) {
  if (!places.size) return;
  const clip = a.cur.clip, made = MADE[clip.name];
  if (made === undefined || a.hero || 'apart' in clip) return;
  let k = known.get(a);
  if (!k || k.clip !== a.cur || Math.abs(k.x - x) > 0.05 || Math.abs(k.z - z) > 0.05) known.set(a, (k = { x, z, clip: a.cur, at: placeAt(x, y, z) }));
  if (!k.at) return;
  const S = a.size || 1, w = a.mix > 0 ? a.mix : 1;
  const standing = made > 0.8;
  const dy = clamp(a.pivot + (k.at.top - a.pivot) / S - made, -0.12, 0.18) * w;
  const fwd = clamp(k.at.edge / S - EDGE, 0, standing ? REACH * 1.5 : REACH) * w;
  if (Math.abs(dy) < 0.005 && fwd < 0.005) return;
  for (let s = 0; s < 2; s++) { hands[s].copy(r.at[hand(s)]); turns[s].copy(r.world[hand(s)]); }
  if (fwd > 0.01) {
    bend.setFromAxisAngle(X, -fwd * (standing ? 1.2 : 1));
    r.local[SPINE].multiply(bend); r.local[CHEST].multiply(bend); r.fk();
  }
  for (let s = 0; s < 2; s++) {
    const h = hands[s], share = standing ? 1 : (1 - ease(made + 0.12, made + 0.3, h.y)) * ease(0.15, 0.28, -h.z);
    if (share <= 0 && fwd <= 0.01) continue;
    goal.set(h.x, h.y + dy * share, h.z - fwd * share);
    r.reach(upper(s), goal, 0);
    r.turnTo(hand(s), turns[s]);
  }
}
