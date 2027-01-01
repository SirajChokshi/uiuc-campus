import type * as THREE from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Assets } from '../../../core/assets.ts';
import type { Clip } from '../anims.ts';
import { Humanoid, retargetClip } from '../retarget.ts';
import { shedClipFile } from '../retarget-files.ts';
import type { Rig } from '../rig.ts';
import { CHEERS, WAVES } from './greets.ts';

let read: Clip[] = [];
const NAMES = [...WAVES, ...CHEERS];

const framesOf = (name: string) => (name.includes('_wave_') ? 8 : 6);

export function readGreets(h: Humanoid, clips: readonly THREE.AnimationClip[], meta: Readonly<Record<string, Readonly<Record<string, unknown>>>>, rig: Rig) {
  for (const name of NAMES) {
    const c = clips.find((x) => x.name === name);
    if (!c || meta[name]?.loop === false || read.some((r) => r.name === name)) continue;
    try {
      const clip = retargetClip(h, c, name, { loop: true }, undefined, rig);
      if (!clip) continue;
      read.push({ ...clip, loop: true, upper: true, planted: true, fade: 0.25, frames: framesOf(name) });
    } catch (err) { console.warn(`characters: cannot read ${name}`, err); }
  }
}

export async function readMoreGreets(assets: Pick<Assets, 'find' | 'gltf'>, rig: Rig) {
  for (const e of assets.find('animations')) {
    const meta = e.extra?.clips as Record<string, Record<string, unknown>> | undefined;
    if (!meta || typeof meta !== 'object' || !NAMES.some((n) => meta[n] && !read.some((r) => r.name === n))) continue;
    try {
      const g = shedClipFile(await assets.gltf(e.id)), h = g && Humanoid.read(clone(g.scene));
      if (g && h) readGreets(h, g.animations, meta, rig);
    } catch (err) { console.warn('characters: waves and cheers', err); }
  }
}

export function addGreets(list: Map<string, Clip>) {
  for (const c of read) list.set(c.name, c);
  read = [];
}
