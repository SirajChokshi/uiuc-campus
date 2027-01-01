import { Quaternion, Vector3 } from 'three/webgpu';
import type { BrawlMove } from '../../characters/melee/api.ts';
import type { Take } from '../../characters/melee/clips.ts';
import { NB, type Rig, fing, fore, hand, upper } from '../../characters/rig.ts';
import { carry, clamp, ease, hold, plant, shrug, steady, torso } from './body.ts';
import { aboutOf } from './shown.ts';
import { drawnOf } from './takes.ts';

const T = torso(), dir = new Vector3(), to = new Vector3(), aim = new Vector3(), wrist = new Vector3(), q = new Quaternion(), id = new Quaternion();

export function meet(r: Rig, m: BrawlMove, k: Take, t: number, A: Vector3) {
  const d = drawnOf(m);
  if (!d || d.swing === undefined) return false;
  const s = k.hand, I = m.impact ?? 0.15, went = aboutOf(m)?.went;
  const through = went === 'whiff' && !!aboutOf(m)?.mine;
  const stay = through ? 0.1 : went === 'whiff' ? 0 : 0.05, back = Math.min(went === 'blocked' ? 0.12 : 0.18, (m.seconds - I) * 0.5);
  const w = ease(Math.max(0, I - 0.1), I, t) * (1 - ease(I + stay, I + stay + back, t));
  if (w <= 0.001) return true;
  const far = Math.hypot(A.x, A.z);
  if (far > 1.6) return true;
  const ux = far > 0.01 ? A.x / far : 0, uz = far > 0.01 ? A.z / far : -1;
  aim.copy(A);
  if (d.both && d.own) {
    other.addVectors(r.at[fing(0)], r.at[fing(1)]).multiplyScalar(0.5).sub(A).negate();
    other.y += 0.06;
    pair(r, other, w); return true;
  }
  if (d.both) { other.copy(A); other.x += uz * 0.11; other.z -= ux * 0.11; aim.x -= uz * 0.11; aim.z += ux * 0.11; }
  if (went === 'blocked') { const o = 0.1 * ease(I, I + 0.04, t); aim.x -= ux * o; aim.z -= uz * o; }

  const palm = r.len(hand(s), fing(s)), arm = r.len(upper(s), fore(s)) + r.len(fore(s), hand(s)) + palm;
  const want = d.own ? 0.95 : d.swing > 0.5 ? 0.9 : m.clip.includes('uppercut') ? 0.86 : 0.93;
  shrug(r, s, 0, (d.own ? 0.08 : 0.15) * w);
  const gap = r.at[upper(s)].distanceTo(aim), need = clamp(gap - arm * want, -0.1, 0.26);
  const drop = clamp((r.at[upper(s)].y - aim.y - 0.12) * 0.6, 0, 0.2);
  if (Math.abs(need) > 0.005 || drop > 0.005) {
    hold(r);
    const n = need * w;
    T.x = ux * n * 0.4; T.z = uz * n * 0.4; T.y = -(Math.max(0, n) * 0.25 + drop * w);
    T.lean = clamp(n * 2, -0.15, 0.36); T.tilt = 0; T.chest = d.both ? 0 : (s ? 1 : -1) * Math.max(0, n) * 0.7; T.hip = T.chest * 0.5;
    carry(r, T); steady(r, 0.8);
    for (let f = 0; f < 2; f++) plant(r, f);
  }
  if (d.both) fist(r, 1 - s, other, w, palm);
  fist(r, s, aim, w, palm);
  return true;
}
const other = new Vector3(), palms = [new Vector3(), new Vector3()];

function pair(r: Rig, by: Vector3, w: number) {
  by.clampLength(0, 0.3).multiplyScalar(w);
  for (let s = 0; s < 2; s++) palms[s].copy(r.at[hand(s)]).add(by);
  hold(r);
  T.x = by.x * 0.4; T.z = by.z * 0.4; T.y = Math.min(0, by.y) * 0.5; T.lean = clamp(-by.z * 1.5, -0.15, 0.3); T.tilt = T.chest = T.hip = 0;
  carry(r, T); steady(r, 0.8);
  for (let s = 0; s < 2; s++) plant(r, s);
  for (let s = 0; s < 2; s++) { r.reach(upper(s), palms[s], -0.03); r.fk1(fing(s)); }
}

function fist(r: Rig, s: number, aim: Vector3, w: number, palm: number) {
  r.local[hand(s)].slerp(id, 0.6 * w); r.fk1(hand(s)); r.fk1(fing(s));
  to.subVectors(aim, r.at[upper(s)]).normalize();
  dir.subVectors(r.at[fing(s)], r.at[hand(s)]).normalize().lerp(to, 0.4).normalize();
  wrist.copy(aim).addScaledVector(dir, -palm).lerp(r.at[hand(s)], 1 - w);
  q.copy(r.local[hand(s)]);
  r.reach(upper(s), wrist, -0.03);
  r.local[hand(s)].copy(q); r.fk1(hand(s)); r.fk1(fing(s));
  if (w > 0.99) {
    wrist.subVectors(aim, r.at[fing(s)]).add(r.at[hand(s)]);
    r.reach(upper(s), wrist, -0.03); r.fk1(fing(s));
  }
}

export function crossfade(r: Rig, from: Rig, u: number, struck: boolean) {
  for (let i = 0; i < NB; i++) {
    const span = i >= 3 && i < 6 ? (struck ? 0.45 : 0.8) : i >= 6 && i < 16 ? (struck ? 0.7 : 0.75) : i >= 16 || i === 0 ? 1 : struck ? 0.6 : 0.9;
    r.local[i].slerp(from.local[i], 1 - ease(0, span, u));
  }
  r.root.lerp(from.root, 1 - ease(0, 1, u));
  r.fk();
}
