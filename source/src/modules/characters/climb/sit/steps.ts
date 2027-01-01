import { Quaternion, Vector3 } from 'three/webgpu';
import { clamp, ease } from '../../motionfx/pose.ts';
import type { PoseFrame, PoseHook } from '../../motionfx/registry.ts';
import { foot, thigh } from '../../rig.ts';

const UP = new Vector3(0, 1, 0);

function toWorld(p: Vector3, f: PoseFrame, out: Vector3) {
  const cs = Math.cos(f.yaw), sn = Math.sin(f.yaw), S = f.scale;
  return out.set(f.x + (p.x * cs + p.z * sn) * S, f.y + p.y * S, f.z + (p.z * cs - p.x * sn) * S);
}
function toModel(p: Vector3, f: PoseFrame, out: Vector3) {
  const cs = Math.cos(f.yaw), sn = Math.sin(f.yaw), S = f.scale, dx = (p.x - f.x) / S, dz = (p.z - f.z) / S;
  return out.set(dx * cs - dz * sn, (p.y - f.y) / S, dx * sn + dz * cs);
}

interface Foot { at: Vector3; from: Vector3; t: number; yaw: number }

export function steps(): PoseHook {
  const feet: Foot[] = [0, 1].map(() => ({ at: new Vector3(), from: new Vector3(), t: 1, yaw: 0 }));
  const want = new Vector3(), p = new Vector3(), q = new Quaternion(), turn = new Quaternion();
  let on = false, k = 0, last = '';

  return (R, f) => {
    const a = f.animator, name = a.cur.clip.name;
    const seat = a.crossing >= 0, floor = name.startsWith('sit_floor');
    const active = seat || floor;
    if (!active && k <= 0) return;

    if (active && (!on || name !== last)) {
      on = true; last = name; k = 1;
      for (const s of [0, 1]) { toWorld(R.at[foot(s)], f, feet[s].at); feet[s].t = 1; feet[s].yaw = f.yaw; }
    }
    if (!active) { on = false; k = Math.max(0, k - f.dt / 0.2); }
    const u = seat ? a.crossing : clamp(a.time / a.cur.clip.dur);
    const hold = floor ? (name.startsWith('sit_floor_down') ? 1 - ease(0.3, 0.5, u) : ease(0.5, 0.7, u)) : 1;
    const w = k * hold;
    if (w <= 0) {
      for (const s of [0, 1]) { toWorld(R.at[foot(s)], f, feet[s].at); feet[s].t = 1; feet[s].yaw = f.yaw; }
      return;
    }
    for (const s of [0, 1]) {
      const F = feet[s], O = feet[1 - s];
      toWorld(R.at[foot(s)], f, want);
      if (F.t >= 1 && O.t >= 1 && u < 0.75 && Math.hypot(want.x - F.at.x, want.z - F.at.z) > 0.12 * f.scale) { F.from.copy(F.at); F.t = 0; }
      if (F.t < 1) {
        F.t = Math.min(1, F.t + f.dt / 0.22);
        const e = ease(0, 1, F.t);
        F.at.x = F.from.x + (want.x - F.from.x) * e; F.at.z = F.from.z + (want.z - F.from.z) * e;
        F.yaw += Math.atan2(Math.sin(f.yaw - F.yaw), Math.cos(f.yaw - F.yaw)) * e;
      }
      F.at.y = want.y;
      toModel(F.at, f, p);
      p.y = R.at[foot(s)].y + (F.t < 1 ? 0.06 * Math.sin(Math.PI * F.t) : 0);
      p.lerpVectors(R.at[foot(s)], p, w);
      q.copy(R.world[foot(s)]).premultiply(turn.setFromAxisAngle(UP, clamp(Math.atan2(Math.sin(F.yaw - f.yaw), Math.cos(F.yaw - f.yaw)), -0.8, 0.8) * w));
      R.reach(thigh(s), p, 0.05); R.turnTo(foot(s), q);
    }
    R.fk();
  };
}
