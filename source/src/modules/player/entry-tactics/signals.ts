import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { turnBy } from '../../characters/motionfx/additive.ts';
import { CHEST, HEAD, NECK, SPINE, fing, foot, fore, hand, thigh, upper, type Rig } from '../../characters/rig.ts';
import type { Layer } from '../brawl/layers.ts';

export type Signal = 'rally' | 'brace' | 'shield' | 'winded';
interface Shown { kind: Signal; on: boolean; k: number; t: number; hand?: 0 | 1 }

const shown = new WeakMap<object, Shown>();

export function signal(who: object | null, kind: Signal | null) {
  if (!who) return;
  const s = shown.get(who);
  if (!kind) { if (s) s.on = false; return; }
  if (!s) { shown.set(who, { kind, on: true, k: 0, t: 0 }); return; }
  if (s.kind !== kind || !s.on) { if (s.kind !== kind) s.k = 0; s.kind = kind; s.on = true; s.t = 0; }
}
export const signalOf = (who: object) => { const s = shown.get(who); return s?.on ? s.kind : null; };

const q = new Quaternion(), e = new Euler(), v = new Vector3(), w = new Vector3();
const elbow = new Vector3(), palm = new Vector3(), point = new Vector3();
const at = [new Vector3(), new Vector3()], rot = [new Quaternion(), new Quaternion()];
const kept = [new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion()];
const bend = (r: Rig, b: number, lean: number, turn = 0, tilt = 0) => turnBy(r, b, q.setFromEuler(e.set(-lean, turn, -tilt, 'YXZ')));

function reach(r: Rig, n: number, k: number, grip: number) {
  for (let b = 0; b < 4; b++) kept[b].copy(r.local[upper(n) + b]);
  r.arm(n, w, elbow, palm, point);
  r.grip(n, grip);
  for (let b = 0; b < 4; b++) r.local[upper(n) + b].copy(kept[b].slerp(r.local[upper(n) + b], k));
  r.fk1(upper(n)); r.fk1(fore(n)); r.fk1(hand(n)); r.fk1(fing(n));
}
function sink(r: Rig, by: number, back = 0) {
  for (let n = 0; n < 2; n++) { at[n].copy(r.at[foot(n)]); rot[n].copy(r.world[foot(n)]); }
  r.root.y -= by; r.root.z += back;
  r.fk();
  for (let n = 0; n < 2; n++) { r.reach(thigh(n), at[n], 0.05); r.turnTo(foot(n), rot[n]); }
}

export const signalLayer: Layer = (r, f) => {
  const s = shown.get(f.who);
  if (!s) return;
  const on = s.on && f.stance !== 'none' && !f.move;
  s.k += ((on ? 1 : 0) - s.k) * (1 - Math.exp(-(on ? 10 : 14) * f.dt));
  if (s.k < 0.01) return;
  s.t += f.dt;
  const k = s.k, t = s.t, n = (s.hand ??= r.at[hand(0)].z < r.at[hand(1)].z ? 0 : 1), sx = n ? 1 : -1;
  const arm = r.len(upper(n), fore(n)) + r.len(fore(n), hand(n));
  switch (s.kind) {
    case 'rally': {
      const wave = Math.sin(t * 13);
      bend(r, SPINE, -0.1 * k, sx * 0.2 * k);
      bend(r, HEAD, -0.15 * k);
      w.copy(r.at[upper(n)]); w.x += sx * 0.12; w.y += arm * (0.75 + 0.08 * wave); w.z -= arm * (0.3 - 0.3 * wave);
      elbow.set(sx, 0, 0.3); palm.set(0, 0, -1); point.set(0, 1, -0.4 - 0.5 * wave);
      reach(r, n, k, 0.1);
      break;
    }
    case 'brace': {
      sink(r, 0.09 * k, 0.03 * k);
      bend(r, SPINE, 0.22 * k); bend(r, CHEST, 0.12 * k); bend(r, HEAD, -0.3 * k);
      break;
    }
    case 'shield': {
      sink(r, 0.05 * k);
      bend(r, SPINE, 0.08 * k);
      for (let i = 0; i < 2; i++) {
        const x = i ? 1 : -1;
        w.copy(r.at[upper(i)]); w.x += x * arm * 0.75; w.y -= 0.12 + 0.03 * Math.sin(t * 6); w.z -= arm * 0.5;
        elbow.set(x, -0.6, 0.4); palm.set(0, 0, -1); point.set(x * 0.5, 0.6, -0.5);
        reach(r, i, k, 0);
      }
      break;
    }
    case 'winded': {
      const heave = Math.sin(t * 7);
      sink(r, (0.06 + 0.015 * heave) * k);
      bend(r, SPINE, (0.4 + 0.05 * heave) * k, 0, sx * 0.12 * k); bend(r, CHEST, 0.22 * k); bend(r, NECK, -0.2 * k); bend(r, HEAD, -0.25 * k);
      w.copy(r.at[CHEST]); w.x += sx * 0.08; w.y -= 0.12; w.z -= 0.17;
      elbow.set(sx, -0.5, 0); palm.set(0, 0, 1); point.set(-sx, -0.2, 0);
      reach(r, n, k, 0.2);
      v.copy(r.at[hand(1 - n)]); v.y -= 0.25 * k;
      r.reach(upper(1 - n), v, 0);
      break;
    }
    default: { const never: never = s.kind; void never; }
  }
  r.fk();
};
