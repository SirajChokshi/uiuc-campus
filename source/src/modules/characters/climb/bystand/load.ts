import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Assets } from '../../../../core/assets.ts';
import type { Clip } from '../../anims.ts';
import { Humanoid, retargetClip } from '../../retarget.ts';
import { Rig } from '../../rig.ts';
import { Bystanders, bystandTakes, isBystand, type Later } from './table.ts';

type Meta = Readonly<Record<string, unknown>>;
type Got = { clip: Clip; meta: Meta };

function later(S: Bystanders) {
  const idle = (globalThis as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback;
  if (!idle) return;
  const next = () => {
    if (Bystanders.now !== S) return;
    try { if (S.spare()) idle(next); } catch (err) { console.warn('characters: bystander reactions', err); }
  };
  idle(next);
}

export async function withBystanders(assets: Pick<Assets, 'find' | 'gltf'> | null, rig: Rig, list: Clip[], read: ReadonlyMap<string, Got>): Promise<Clip[]> {
  if ([...read.keys()].some(isBystand)) { bystandTakes(list, read, rig); later(Bystanders.now); return list; }
  const got = new Map<string, Later>();
  const metaOf = (c: unknown) => (c && typeof c === 'object' && !Array.isArray(c) ? c : {}) as Record<string, Meta>;
  const e = assets?.find('animations').find((f) => Object.keys(metaOf(f.extra?.clips)).some(isBystand));
  if (assets && e) {
    try {
      const g = await assets.gltf(e.id), h = g && Humanoid.read(clone(g.scene));
      if (g && h) {
        const meta = metaOf(e.extra?.clips), own = new Rig(rig.rest.flatMap((p) => p.toArray()));
        for (const a of g.animations) {
          if (!isBystand(a.name) || !(a.duration > 0.05)) continue;
          const m = meta[a.name] ?? {};
          got.set(a.name, { meta: m, dur: a.duration, make: () => retargetClip(h, a, a.name, { loop: m.loop === true }, undefined, own) });
        }
      }
    } catch (err) { console.warn('characters: bystander reactions', err); got.clear(); }
  }
  bystandTakes(list, got, rig);
  later(Bystanders.now);
  return list;
}
