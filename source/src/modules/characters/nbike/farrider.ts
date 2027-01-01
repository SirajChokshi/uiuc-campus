import type { Object3D, Vector3 } from 'three/webgpu';
import type { Baked } from '../anims.ts';
import { Frame, type Crowds } from '../crowds/index.ts';
import type { Rider } from '../identity/cabin.ts';
import { choose, holds, lodOf } from '../identity/steady.ts';
import { NB, mixRow } from '../rig.ts';
import { LIVE_ROWS, type Member, type Roster } from '../roster.ts';

export const FAR_RIDE = 32;
const W = NB * 8;
const frame = new Frame();

interface Fitted { clip: Baked; scale: number; size: number; lift: number; poses: Float32Array; done: Uint8Array }
const fitted = new WeakMap<Rider, Fitted>(), astray = new WeakMap<Rider, Object3D>();

export function drawFarRider(R: Roster, C: Crowds, m: Member, body: Object3D, dist: number, at: Vector3, who: Rider, lod: number): number | null {
  const a = m.anim, clip = a.cur, name = clip.clip.name, S = R.stature;
  if (dist < FAR_RIDE || (name !== 'ride' && name !== 'ride_stand') || a.leaving || m.worn || !S || R.liveRows >= LIVE_ROWS) return null;
  const i = m.id;
  if (i && holds(i, name, false)) return null;
  if (C.taken?.(at.x, at.y, at.z)) return null;
  const e = C.entry(m);
  if (!e || body.matrixWorld.determinant() < 0) return null;

  const row = R.liveRows, o = row * W, table = R.livePoses;
  let f = fitted.get(who);
  if (!f || f.clip !== clip || f.scale !== a.scale) {
    if (!body.parent || astray.get(who) === body.parent) return null;
    const v = S.around(body, at);
    if (!v || v.object !== body.parent) { astray.set(who, body.parent); return null; }
    who.sought = 0;
    mixRow(R.poses, a.rowA, a.rowB, 0, table, row);
    S.place(who, body, at, a, R.poses, table, row, false);
    f = { clip, scale: a.scale, size: S.size, lift: S.lift, poses: new Float32Array((clip.frames + 1) * W), done: new Uint8Array(clip.frames + 1) };
    fitted.set(who, f);
  }
  const k = Math.min(clip.frames, Math.max(0, Math.round(a.rowA - clip.start)));
  if (!f.done[k]) {
    mixRow(R.poses, clip.start + k, clip.start + k, 0, table, row);
    S.place(who, body, at, a, R.poses, table, row, false);
    f.poses.set(table.subarray(o, o + W), k * W);
    f.done[k] = 1;
  } else for (let j = 0, b = k * W; j < W; j++) table[o + j] = f.poses[b + j];

  const seen = C.sees(at.x, at.y, at.z);
  if (i) choose(C.close, i, m.model!, dist, name, seen, false, false);
  const size = a.size, pivot = a.pivot;
  a.size = f.size; a.pivot = f.lift;
  const level = C.drawIn(frame.set(body.matrixWorld), m, e, dist, seen, null, lod < 0 && i ? lodOf(i) : lod, 0, 0, 0, 0, row);
  a.size = size; a.pivot = pivot;
  if (i?.detail && seen) i.detail.lod = level;
  return level;
}
