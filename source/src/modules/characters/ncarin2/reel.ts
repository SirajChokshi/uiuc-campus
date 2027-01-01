import { Quaternion, Vector3 } from 'three/webgpu';
import type { Clip } from '../anims.ts';
import type { BrawlMove } from '../melee/api.ts';
import type { Take } from '../melee/clips.ts';
import { turnBy } from '../motionfx/additive.ts';
import { V, arm, bump, chestPt, ease } from '../motionfx/pose.ts';
import { CHEST, HEAD, JAW, NECK, SPINE, sx } from '../rig.ts';
import { WAYS, type Pose } from '../tumble/track.ts';
import type { TumbleWay } from '../tumble/names.ts';

export const REEL = 0.75, SNAP = 0.1;
const q = new Quaternion(), axis = new Vector3();

export function reelTake(m: BrawlMove, base: (name: string) => Clip | undefined): Take | undefined {
  if (!m.reel) return undefined;
  const n = Math.hypot(m.reel[0], m.reel[1]) || 1, x = m.reel[0] / n, z = m.reel[1] / n;
  const way: TumbleWay = Math.abs(x) > Math.abs(z) ? (x > 0 ? 'right' : 'left') : z > 0 ? 'back' : 'forward';
  const wobble = base(`wobble_${way}`);
  if (!wobble) return undefined;
  const low = m.clip === 'hit_body', [wx, wz] = WAYS[way];
  const struck = Math.abs(x) > 0.25 ? (x > 0 ? 0 : 1) : 1;
  const pose: Pose = (r, t) => {
    r.reset();
    const u = t * REEL, peak = 0.28;
    wobble.pose(r, u < SNAP ? (u / SNAP) * peak : peak + ((u - SNAP) / (REEL - SNAP)) * (1 - peak));
    r.fk();
    const snap = ease(0, SNAP, u) * (1 - ease(SNAP + 0.04, 0.5, u)), cover = bump(0.1, 0.3, 0.6, REEL + 0.1, u);
    const tip = (b: number, a: number) => { if (a) turnBy(r, b, q.setFromAxisAngle(axis.set(z, 0, -x), a)); };
    const extra = 1 - Math.abs(x * wx + z * wz);
    if (low) {
      turnBy(r, SPINE, q.setFromAxisAngle(axis.set(1, 0, 0), -0.4 * Math.max(snap, cover * 0.7)));
      turnBy(r, CHEST, q.setFromAxisAngle(axis.set(1, 0, 0), -0.25 * Math.max(snap, cover * 0.7)));
    } else {
      tip(CHEST, (0.12 + extra) * snap);
      tip(NECK, 0.22 * snap); tip(HEAD, 0.25 * snap);
      if (Math.abs(x) > 0.3) turnBy(r, HEAD, q.setFromAxisAngle(axis.set(0, 1, 0), -x * 0.45 * snap));
      r.rot(JAW, -0.25 * snap);
    }
    if (low) for (const s of [0, 1]) arm(r, s, cover, chestPt(r, sx(s) * 0.08, 1.08 + s * 0.06, -0.2), V(sx(s) * 0.8, -0.6, 0.3), V(0, 0, 1), V(-sx(s), 0.2, 0), 0.2);
    else {
      const s = struck, k = sx(s);
      r.shrug(s, 0.15 * cover);
      arm(r, s, cover, r.carry(HEAD, k * 0.13, 1.5, -0.1), V(k * 0.5, -1, -0.1), V(-k, 0, 0.4), V(-k * 0.2, 1, 0), 0);
    }
    r.fk();
  };
  return { dur: REEL, loop: false, windup: 0, impact: SNAP, hand: 1, reach: 0, recorded: false, pose };
}
