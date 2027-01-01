import { Quaternion, Vector3 } from 'three/webgpu';
import { addBend, ease, mix, V } from '../../motionfx/pose.ts';
import type { PoseHook } from '../../motionfx/registry.ts';
import { CHEST, HIPS, SPINE, foot, hand, thigh, toe, upper, type Rig } from '../../rig.ts';
import { enterChore, fitChore } from './chores.ts';
import { CHORES } from './names.ts';
import { homeDrawer } from './table.ts';

export const HIGH = 0.4;
export const TIGHT = 0.15;

const v = new Vector3(), keep = new Quaternion();

const aboard = (r: Rig) => ease(0.02, 0.45, r.at[HIPS].z - r.rest[HIPS].z);

function moveFoot(r: Rig, s: number, to: Vector3) {
  keep.copy(r.world[foot(s)]);
  r.reach(thigh(s), to, 0.05);
  r.setWorld(foot(s), keep); r.fk1(toe(s));
}

export function fitHome(r: Rig, name: string, scale: number, k = 1) {
  if (name === 'home_eat' || k <= 0) return;
  const h = r.at[HIPS];
  if (name === 'home_study') {
    if (Math.abs(scale - 1) < 0.005) return;
    const hands = [r.at[hand(0)].clone(), r.at[hand(1)].clone()];
    r.root.y += (0.45 / scale - 0.45) * k;
    r.fk();
    for (const s of [0, 1]) {
      const w = hands[s];
      w.y = mix(w.y, w.y / scale, k);
      keep.copy(r.world[hand(s)]);
      r.reach(upper(s), w, 0);
      r.setWorld(hand(s), keep); r.fk1(hand(s) + 1);
    }
    return;
  }
  const on = aboard(r);
  if (name.includes('_high')) {
    const feet = [r.at[foot(0)].clone(), r.at[foot(1)].clone()];
    r.root.y += HIGH * on * k;
    const hop = 4 * on * (1 - on) * k;
    r.root.y += 0.05 * hop;
    addBend(r, SPINE, 0.08 * hop); addBend(r, CHEST, 0.08 * hop);
    r.fk();
    for (const s of [0, 1]) {
      const f = feet[s], lifted = ease(0.12, 0.5, f.y);
      v.copy(f); v.y = mix(f.y, f.y + HIGH, Math.max(lifted, ease(0.3, 1, on))) * k + f.y * (1 - k);
      moveFoot(r, s, v.clone());
    }
    const lie = ease(0.6, 0.8, h.z);
    if (lie > 0) for (const s of [0, 1]) {
      const f = r.at[foot(s)].clone();
      f.z = mix(f.z, h.z + (f.z - h.z) * 0.6, lie * k);
      moveFoot(r, s, f);
    }
  } else if (name.includes('_tight')) {
    const back = TIGHT * (1 - ease(0.5, 0.75, h.z)) * k;
    r.root.z += back;
    r.fk();
    for (const s of [0, 1]) {
      const f = r.at[foot(s)];
      if (f.z < 0.12 && f.y < 0.5) moveFoot(r, s, V(f.x, f.y, mix(f.z, 0.12, k * (1 - ease(0.3, 0.5, f.y)))));
    }
  }
  const w = on * k;
  r.root.x += (h.x / scale - h.x) * w;
  r.root.z += (h.z / scale - h.z) * w;
  r.root.y += (h.y / scale - h.y) * w;
  r.fk();
}

const chores = new Set<string>(CHORES);
export function homeHook(): PoseHook {
  const draw = homeDrawer((r, name, scale) => (chores.has(name) ? fitChore(r, name, scale) : fitHome(r, name, scale)), enterChore);
  return (r, f) => draw(r, f.animator, f.dt, f.scale || 1, f.x, f.z);
}
