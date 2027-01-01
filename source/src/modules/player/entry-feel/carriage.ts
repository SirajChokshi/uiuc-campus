import { Quaternion, Vector3 } from 'three/webgpu';
import { fing, hand, sx, upper, type Rig } from '../../characters/rig.ts';
import type { Frame } from '../brawl/layers.ts';
import { aboutOf } from '../entry-recoil/shown.ts';
import { bump, carry, clamp, ease, hold, plant, steady, torso } from '../entry-recoil/body.ts';
import { carriageOf, lungeOf } from './shapes.ts';

const T = torso(), fist = new Vector3(), q = new Quaternion();

export function carriage(r: Rig, f: Frame) {
  const m = f.move;
  if (!m || m.impact === undefined || !aboutOf(m)?.mine) return;
  const C = carriageOf(m), L = lungeOf(m);
  if (!C && !L) return;
  const I = Math.max(0.06, m.impact), D = Math.max(I + 0.1, m.seconds), t = f.t, W = clamp(m.windup ?? I * 0.4, 0.02, I - 0.02);
  const k = sx(f.hand), big = 0.6 + 0.6 * (C?.big ?? 0);
  const load = bump(0, W, W, I, t), hit = bump(W, I, I + 0.05, D - 0.03, t);
  T.x = T.y = T.z = T.hip = T.chest = T.lean = T.tilt = 0;

  if (L) {
    const go = bump(0, I * 0.45, I * 0.8, I + 0.25, t) * clamp(L.far / 1.2, 0.4, 1);
    T.lean += 0.16 * go; T.y -= 0.06 * go; T.z -= 0.04 * go;
  }
  switch (C?.style) {
    case 'drive': T.z -= 0.06 * hit * big; T.lean += 0.1 * hit * big; T.y -= 0.03 * hit; T.chest += k * 0.15 * hit * big; break;
    case 'swing': T.x += k * 0.05 * load * big - k * 0.05 * hit * big; T.chest += k * (-0.2 * load + 0.25 * hit) * big; T.tilt += k * (0.08 * load - 0.1 * hit) * big; break;
    case 'dig': T.y -= 0.05 * Math.max(load, hit) * big; T.lean += 0.08 * hit; T.tilt += k * 0.08 * load; break;
    case 'rise': T.y += (-0.06 * load + 0.03 * hit) * big; T.lean += (0.08 * load - 0.08 * hit) * big; break;
    case 'rush': T.lean += 0.14 * Math.max(load, hit); T.y -= 0.05 * hit; T.z -= 0.06 * hit; break;
    case 'leap': {
      const air = Math.sin(Math.PI * clamp(t / (I * 1.05)));
      T.y += 0.14 * air - 0.08 * ease(I * 0.9, I + 0.08, t) * (1 - ease(I + 0.12, D - 0.05, t));
      T.lean += 0.22 * Math.max(air, hit); T.chest += k * 0.25 * hit;
      break;
    }
    case undefined: break;
    default: { const never: never = C!.style; void never; }
  }
  T.hip = T.chest * 0.5;
  T.y = clamp(T.y, -0.14, 0.16); T.z = clamp(T.z, -0.1, 0.08); T.lean = clamp(T.lean, -0.15, 0.32);
  if (Math.abs(T.x) + Math.abs(T.y) + Math.abs(T.z) + Math.abs(T.lean) + Math.abs(T.chest) + Math.abs(T.tilt) < 0.002) return;

  const s = f.hand, keep = m.aim ? bump(I - 0.1, I, I + 0.05, I + 0.2, t) : 0;
  fist.copy(r.at[hand(s)]); q.copy(r.world[hand(s)]);
  hold(r); carry(r, T); steady(r, 0.75);
  for (let i = 0; i < 2; i++) plant(r, i, 0, 0, 0, 0, 0, T.hip);
  r.fk();
  if (keep > 0.01) {
    fist.lerp(r.at[hand(s)], 1 - keep);
    r.reach(upper(s), fist, -0.03); r.turnTo(hand(s), q); r.fk1(fing(s));
  }
}
