import { Quaternion, Vector3 } from 'three/webgpu';
import { addBend, clamp } from '../../motionfx/pose.ts';
import type { PoseHook } from '../../motionfx/registry.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, hand, upper } from '../../rig.ts';

const CHEST_DEPTH = 0.14, MOST = 0.4;

const seats = new Map<string, { x: number; y: number; z: number; back: number }>();
let noted = 0;

export function noteBackrest(x: number, y: number, z: number, back: number) {
  if (seats.size >= 256) seats.delete(seats.keys().next().value!);
  noted++;
  seats.set(`${Math.round(x * 5)},${Math.round(y * 2)},${Math.round(z * 5)}`, { x, y, z, back });
}

const hands = [new Vector3(), new Vector3()], turns = [new Quaternion(), new Quaternion()];

export function lounge(): PoseHook {
  let at = '', back = -1, seen = 0;
  return (r, f) => {
    const a = f.animator;
    if (!seats.size || a.hero || a.anim !== 'sit' || a.cur.clip.name !== 'sit') return;
    const here = `${Math.round(f.x * 20)},${Math.round(f.z * 20)}`;
    if (here !== at || seen !== noted) {
      at = here; seen = noted; back = -1;
      for (const s of seats.values()) if (Math.abs(s.y - f.y) < 0.2 && Math.hypot(s.x - f.x, s.z - f.z) < 0.15) { back = s.back; break; }
    }
    if (back < 0) return;
    const hips = r.at[HIPS], neck = r.at[NECK], up = neck.y - hips.y, now = Math.atan2(neck.z - hips.z, up);
    const want = Math.atan2(back / (f.scale || 1) - CHEST_DEPTH - hips.z, up), lean = clamp(want - now, 0, MOST);
    if (lean < 0.01) return;
    for (let s = 0; s < 2; s++) { hands[s].copy(r.at[hand(s)]); turns[s].copy(r.world[hand(s)]); }
    addBend(r, SPINE, -lean * 0.7); addBend(r, CHEST, -lean * 0.3);
    addBend(r, NECK, lean * 0.4); addBend(r, HEAD, lean * 0.4);
    r.fk();
    const rest = 1 - (a.layer?.w ?? 0);
    if (rest < 0.01) return;
    for (let s = 0; s < 2; s++) {
      const h = hands[s];
      if (h.y > 0.8) continue;
      h.z += 0.06 * rest;
      h.lerp(r.at[hand(s)], 1 - rest);
      r.reach(upper(s), h, 0);
      r.turnTo(hand(s), turns[s]);
    }
    r.fk();
  };
}
