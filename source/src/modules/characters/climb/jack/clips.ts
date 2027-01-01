import { MORE_TAKES } from '../../../vehicles/carin/clips.ts';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Assets } from '../../../../core/assets.ts';
import { bakeClips, type Baked, type Clip } from '../../anims.ts';
import { Humanoid, retargetClip } from '../../retarget.ts';
import { Rig } from '../../rig.ts';

export const TAKES: Record<string, number> = { jack_stumble: 48, jack_angry: 60, jack_fear: 54, ...MORE_TAKES };

export const ACTS: Record<string, number> = { jack_arrested: 84, jack_arrest: 84 };
export interface Acts { clips: Map<string, Baked>; data: Float32Array; k: number }
export let acts: Acts | null = null;

export function setActs(clips: Clip[], rig: Rig, k = 1) {
  if (!clips.length) { acts = null; return; }
  const b = bakeClips(rig, clips);
  acts = { clips: new Map(b.table.map((c) => [c.clip.name, c])), data: b.data, k };
}

export async function jackClips(assets: Pick<Assets, 'find' | 'gltf'>, found: Map<string, Clip>, rig: Rig) {
  const arrest: Clip[] = [];
  let k = 1;
  for (const e of assets.find('animations')) {
    const meta = (e.extra?.clips ?? {}) as Record<string, unknown>;
    const want = [...Object.entries(TAKES).filter(([n]) => meta[n] && !found.has(n)), ...Object.entries(ACTS).filter(([n]) => meta[n] && !arrest.some((c) => c.name === n))];
    if (!want.length) continue;
    try {
      const g = await assets.gltf(e.id), h = g && Humanoid.read(clone(g.scene));
      if (!g || !h) continue;
      const own = new Rig(rig.rest.flatMap((p) => p.toArray()));
      for (const [name, frames] of want) {
        const a = g.animations.find((c) => c.name === name);
        if (!a) continue;
        const c = retargetClip(h, a, name, { loop: false }, undefined, own);
        if (!c) continue;
        c.frames = frames; c.loop = false;
        if (name in ACTS) { arrest.push(c); k = h.ratio(own); } else found.set(name, c);
      }
    } catch (err) { console.warn('characters: carjacking clips', err); }
  }
  setActs(arrest, rig, k);
}
