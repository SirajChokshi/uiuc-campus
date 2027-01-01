import type { Clip } from '../../anims.ts';
import { V, addBend, arm, bump } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NECK, type Rig, SPINE, foot, hand, sx, thigh } from '../../rig.ts';

function keep(r: Rig, limbs: number[]) {
  return limbs.map((end) => ({ end, p: r.at[end].clone(), q: r.world[end].clone() }));
}
function restore(r: Rig, held: ReturnType<typeof keep>) {
  for (const { end, p, q } of held) { r.reach(end - 2, p, end >= thigh(0) ? 0.05 : 0); r.turnTo(end, q); }
  r.fk();
}

export function weighty(c: Clip): Clip {
  const down = c.name === 'sit_down';
  return {
    ...c, dur: Math.max(c.dur, down ? 1.1 : 1.0), pose(r, u) {
      const t = down ? u - 0.12 * Math.sin(Math.PI * u) : u;
      c.pose(r, t); r.fk();
      const edge = bump(0, 0.12, 0.86, 1, t);
      if (edge <= 0) return;
      const held = keep(r, [foot(0), foot(1)]);
      const mid = edge * (down ? bump(0.1, 0.35, 0.55, 0.85, t) : bump(0.02, 0.2, 0.5, 0.85, t));
      const settle = down ? bump(0.62, 0.74, 0.78, 0.98, t) : 0;
      r.root.y -= 0.012 * settle;
      if (down) {
        addBend(r, SPINE, -0.06 * mid + 0.03 * settle);
        addBend(r, CHEST, -0.05 * mid + 0.02 * settle);
        addBend(r, NECK, -0.06 * mid); addBend(r, HEAD, -0.1 * mid);
      } else {
        addBend(r, HIPS, 0.08 * mid); addBend(r, SPINE, 0.08 * mid); addBend(r, CHEST, 0.04 * mid);
        addBend(r, NECK, -0.1 * mid); addBend(r, HEAD, -0.14 * mid);
      }
      r.fk();
      for (const s of [0, 1]) {
        const h = r.at[hand(s)].clone();
        h.x += sx(s) * 0.06; h.y += 0.04; h.z -= 0.1;
        arm(r, s, 0.85 * mid, h, V(sx(s) * 0.7, -0.6, 0.6), V(-sx(s) * 0.5, -1, 0), V(0, -0.8, -0.7), 0.2);
      }
      restore(r, held);
    },
  };
}

export const FORWARD = 0.06;
export function forward(c: Clip, way = 0): Clip {
  return { ...c, pose(r, t) { c.pose(r, t); r.root.z -= FORWARD * (way === 0 ? 1 : way > 0 ? bump(0.3, 0.9, 2, 3, t) : 1 - bump(0.1, 0.7, 2, 3, t)); } };
}
