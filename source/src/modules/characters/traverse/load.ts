import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { Humanoid, retargetClip } from '../retarget.ts';
import { shedClipFile } from '../retarget-files.ts';
import type { Rig } from '../rig.ts';
import { recorded, type Recorded } from './course.ts';
import { Library } from './library.ts';

type Meta = Readonly<Record<string, unknown>>;
const NAMES = ['vault', 'vault_low', 'mantle', 'climb'];
const metaOf = (e: AssetEntry) => { const c = e.extra?.clips; return (c && typeof c === 'object' && !Array.isArray(c) ? c : {}) as Record<string, Meta | undefined>; };
const states = (e: AssetEntry, n: string) => !!metaOf(e)[n]?.obstacle;

export async function loadCrossings(assets: Pick<Assets, 'find' | 'gltf'>, rig: Rig): Promise<Library> {
  const got = new Map<string, Recorded>();
  const files = assets.find('animations').filter((e) => NAMES.some((n) => states(e, n))).sort((a, b) => +/traversal/.test(b.id) - +/traversal/.test(a.id)).slice(0, 2);
  for (const e of files) {
    try {
      const want = NAMES.filter((n) => !got.has(n) && states(e, n));
      if (!want.length) continue;
      const g = shedClipFile(await assets.gltf(e.id)), h = g && Humanoid.read(clone(g.scene));
      if (!g || !h) continue;
      const k = h.ratio(rig);
      for (const a of g.animations) {
        if (!want.includes(a.name)) continue;
        await new Promise((go) => setTimeout(go, 0));
        try {
          const c = retargetClip(h, a, a.name, { loop: false }, undefined, rig), r = c && recorded(c, metaOf(e)[a.name]!, k);
          if (r) got.set(a.name, r);
        } catch (err) { console.warn(`characters: cannot read ${a.name}`, err); }
      }
    } catch (err) { console.warn(`characters: ${e.id}`, err); }
  }
  return Library.of(rig, [...got.values()]);
}
