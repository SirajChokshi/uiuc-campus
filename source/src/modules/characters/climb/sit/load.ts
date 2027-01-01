import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Assets } from '../../../../core/assets.ts';
import type { Clip } from '../../anims.ts';
import { again } from '../../locoroot/take.ts';
import { Humanoid, retargetClip } from '../../retarget.ts';
import type { Rig } from '../../rig.ts';

export const SITS = ['sit_crossed', 'sit_f_legs', 'sit_aside', 'sit_think', 'sit_f_relaxed', 'sit_f_wait'];

export const FLOOR = ['sit_floor_down', 'sit_floor_up'];

interface Meta { seat_point?: number[] }

export async function withSits(assets: Pick<Assets, 'find' | 'gltf'> | null, rig: Rig, list: Clip[]): Promise<Clip[]> {
  const e = assets?.find('animations').find((f) => [...SITS, ...FLOOR].some((n) => (f.extra?.clips as Record<string, Meta> | undefined)?.[n]));
  if (!assets || !e) return list;
  try {
    const g = await assets.gltf(e.id), h = g && Humanoid.read(clone(g.scene));
    if (!g || !h) return list;
    const meta = e.extra!.clips as Record<string, Meta>, k = h.ratio(rig), own = again(rig), out: Clip[] = [];
    for (const n of FLOOR) {
      const a = g.animations.find((c) => c.name === n);
      const c = a && retargetClip(h, a, n, { loop: false }, undefined, own);
      if (c) out.push({ ...c, loop: false, fade: 0.2, planted: false, frames: 24 });
    }
    for (const n of SITS) {
      const a = g.animations.find((c) => c.name === n);
      const c = a && retargetClip(h, a, n, { loop: true }, undefined, own);
      if (!c) continue;
      const sp = meta[n]?.seat_point;
      out.push({ ...c, loop: true, fade: 0.45, planted: false, frames: 34, seat: sp?.length === 3 ? [sp[1] * k, sp[2] * k] : undefined });
    }
    return [...list, ...out];
  } catch (err) { console.warn('characters: seated postures', err); return list; }
}
