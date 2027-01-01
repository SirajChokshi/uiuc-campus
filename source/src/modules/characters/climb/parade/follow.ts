import { Quaternion, Vector3 } from 'three/webgpu';
import type { Baked } from '../../anims.ts';
import type { Animator } from '../../motion.ts';
import { clamp, ease, wrap } from '../../motionfx/pose.ts';
import type { PoseHook } from '../../motionfx/registry.ts';
import { CHEST, HEAD, NECK, SPINE, type Rig } from '../../rig.ts';
import { AT_MOUTH, PINNED } from './clips.ts';
import type { ParadeAnim } from './names.ts';

const MOST = 0.45;
const UP = new Vector3(0, 1, 0), f = new Vector3(), g = new Vector3(), q = new Quaternion(), keep = new Quaternion();
const yawOf = (r: Rig, b: number, v: Vector3) => { v.set(0, 0, -1).applyQuaternion(r.world[b]); return Math.atan2(-v.x, -v.z); };

function turn(r: Rig, b: number, by: number) {
  r.turnTo(b, q.setFromAxisAngle(UP, by).multiply(r.world[b]));
  r.fk(b + 1);
}

function share(r: Rig, k: number) {
  const d = wrap(yawOf(r, HEAD, f) - yawOf(r, CHEST, g)), extra = d - clamp(d, -MOST, MOST);
  if (Math.abs(extra) < 1e-3) return;
  keep.copy(r.world[HEAD]);
  const by = clamp(extra, -0.7, 0.7) * k;
  turn(r, SPINE, by * 0.4); turn(r, CHEST, by * 0.6);
  r.turnTo(NECK, q.setFromAxisAngle(UP, -by * 0.5).multiply(r.world[NECK]));
  r.turnTo(HEAD, keep); r.fk(HEAD + 1);
}

export function followHook(): PoseHook {
  let was: Baked | null = null, k = 0;
  return (r, fr) => {
    const a: Animator = fr.animator, L = a.layer, over = !!L && L.w > 0 && !!PINNED[L.clip.clip.name as ParadeAnim];
    const c = over ? L!.clip : a.cur, n = c.clip.name as ParadeAnim, pin = PINNED[n];
    if (!pin) { was = null; return; }
    if (c !== was) { k = !over && a.leaving ? 0 : 1; was = c; }
    k = Math.min(1, k + Math.max(fr.dt, 0) / Math.max(0.05, a.cutDur));
    const t = clamp(((over ? L!.row : a.rowB) - c.start) / c.frames), w = ease(0, 1, k) * (over ? L!.w : 1 - (L?.w ?? 0));
    const m = AT_MOUTH[n];
    if (m) share(r, w * m(t));
    pin(r, t, w, fr.scale || 1);
    r.fk();
  };
}
