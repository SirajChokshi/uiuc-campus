import { Quaternion, Vector3 } from 'three/webgpu';
import { HIPS, SPINE, Rig, clav, thigh, toe } from '../rig.ts';
import { clamp, mix } from '../motionfx/pose.ts';
import type { Move, Recorded } from './transitions.ts';

export interface Take { clip: Recorded; data: Float32Array; foot: number; on: number; off: number }

const q = new Quaternion(), v = new Vector3();
const known = new WeakMap<Recorded, Take>();

export const again = (r: Rig) => new Rig(r.rest.flatMap((p) => p.toArray()));
export const yawOf = (o: Quaternion) => { v.set(1, 0, 0).applyQuaternion(o); return Math.atan2(-v.z, v.x); };
export const sample = (r: Rig, t: Take, u: number) => r.read(t.data, t.clip.start + clamp(u) * t.clip.frames);


export function around(t: Take, share: number) {
  const P = t.clip.clip.course?.path, all = P ? P[P.length - 1][2] - P[0][2] : 0;
  if (!P || Math.abs(all) < 0.3) return mix(0.15, 0.85, clamp(share));
  const n = P.length - 1, at = (j: number) => (P[j][2] - P[0][2]) / all;
  let i = 1;
  while (i < n && at(i) < share) i++;
  return (i - 1 + clamp((share - at(i - 1)) / (at(i) - at(i - 1) || 1))) / n;
}

export function takeOf(b: Recorded, r: Rig, data: Float32Array): Take {
  let take = known.get(b);
  if (take) return take;
  const c: Move = b.clip, name = c.name, n = 20, floor = r.rest[toe(0)].y;
  const Z = [[], []] as number[][];
  const seen: [number, number][][] = [[], []];
  for (let i = 0; i <= n; i++) {
    r.read(data, b.start + (i / n) * b.frames);
    for (const s of [0, 1]) {
      v.copy(r.at[toe(s)]); Z[s].push(v.z);
      const l = seen[s], last = l[l.length - 1];
      if (v.y < floor + 0.03) { if (last && last[1] >= (i - 1) / n - 1e-6) last[1] = i / n; else l.push([i / n, i / n]); }
    }
  }
  const all = (c.course?.plants ?? seen).flatMap((l, s) => l.filter(([a, e]) => e - a > 0.02).map(([on, off]) => ({ s, on, off })));
  let pick: (typeof all)[number] | undefined;

  if (name.startsWith('start')) pick = all.filter((p) => p.on < 0.05).sort((a, e) => e.off - a.off)[0];
  else if (name.startsWith('stop')) pick = all.filter((p) => p.on > 0.08).sort((a, e) => a.on - e.on)[0];
  else pick = all.filter((p) => p.off < 0.98).sort((a, e) => e.off - a.off)[0];
  const turning = !/^(start|stop)/.test(name);
  const foot = pick?.s ?? (turning ? ((c.turn ?? 0) > 0 ? 1 : 0) : Z[0][10] < Z[1][10] ? 0 : 1);
  take = { clip: b, data, foot, on: pick?.on ?? 0.3, off: clamp(pick?.off ?? 0.65, 0.25, 0.9) };
  known.set(b, take);
  return take;
}

const OTHER = Array.from({ length: 16 }, (_, i) => (i < 6 ? i : i < 11 ? i + 5 : i - 5));
export function flipUpper(r: Rig) {
  for (let i = 0; i < 11; i++) {
    const a = r.local[i], b = r.local[OTHER[i]];
    q.copy(a); a.set(b.x, -b.y, -b.z, b.w); b.set(q.x, -q.y, -q.z, q.w);
  }
  r.root.x = -r.root.x;
  return r.fk();
}

export function wear(R: Rig, o: Rig, k: number, arms = k) {
  R.local[HIPS].slerp(o.local[HIPS], k);
  for (let i = SPINE; i < thigh(0); i++) R.local[i].slerp(o.local[i], i < clav(0) ? k : arms);
  R.root.y += (o.root.y - R.root.y) * k;
  R.root.x += (o.root.x - R.root.x) * k * 0.7;
}
