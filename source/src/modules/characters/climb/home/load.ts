import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { AssetEntry, Assets } from '../../../../core/assets.ts';
import type { Clip } from '../../anims.ts';
import { again } from '../../locoroot/take.ts';
import { Humanoid, retargetClip } from '../../retarget.ts';
import type { Rig } from '../../rig.ts';
import { isHome } from './names.ts';

interface Meta { loop?: boolean; seat_point?: number[] }
const metaOf = (e: AssetEntry) => {
  const c = e.extra?.clips;
  return (c && typeof c === 'object' && !Array.isArray(c) ? c : {}) as Record<string, Meta>;
};

export async function withHomeClips(assets: Pick<Assets, 'find' | 'gltf'>, rig: Rig, list: Clip[]): Promise<Clip[]> {
  const got = new Map<string, Clip>(), own = again(rig);
  for (const e of assets.find('animations')) {
    const meta = metaOf(e);
    if (!Object.keys(meta).some((n) => isHome(n) && !got.has(n))) continue;
    try {
      const g = await assets.gltf(e.id), h = g && Humanoid.read(clone(g.scene));
      if (!g || !h) continue;
      const k = h.ratio(own);
      for (const a of g.animations) {
        if (!isHome(a.name) || got.has(a.name)) continue;
        const m = meta[a.name] ?? {};
        const c = retargetClip(h, a, a.name, { loop: m.loop ?? true }, undefined, own);
        if (!c) continue;
        const sp = m.seat_point;
        got.set(a.name, sp?.length === 3 ? { ...c, seat: [sp[1] * k, sp[2] * k] } : c);
      }
    } catch (err) { console.warn(`characters: home actions in ${e.id}`, err); }
  }
  return got.size ? [...list.filter((c) => !got.has(c.name)), ...got.values()] : list;
}
