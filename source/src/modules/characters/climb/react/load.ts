import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Assets } from '../../../../core/assets.ts';
import type { Clip } from '../../anims.ts';
import { Humanoid, retargetClip } from '../../retarget.ts';
import type { Rig } from '../../rig.ts';
import { isReact, reactTakes } from './takes.ts';

type Meta = Readonly<Record<string, unknown>>;

export async function withReacts(assets: Pick<Assets, 'find' | 'gltf'> | null, rig: Rig, list: Clip[]): Promise<Clip[]> {
  const metaOf = (c: unknown) => (c && typeof c === 'object' && !Array.isArray(c) ? c : {}) as Record<string, Meta>;
  const e = assets?.find('animations').find((f) => Object.keys(metaOf(f.extra?.clips)).some(isReact));
  if (!assets || !e) return list;
  const got = new Map<string, { clip: Clip; meta: Meta }>();
  try {
    const g = await assets.gltf(e.id), h = g && Humanoid.read(clone(g.scene));
    if (!g || !h) return list;
    const meta = metaOf(e.extra?.clips);
    for (const a of g.animations) {
      if (!isReact(a.name)) continue;
      const m = meta[a.name] ?? {}, clip = retargetClip(h, a, a.name, { loop: m.loop === true }, undefined, rig);
      if (clip) got.set(a.name, { clip, meta: m });
    }
  } catch (err) { console.warn('characters: recorded reactions', err); return list; }
  return reactTakes(list, got);
}
