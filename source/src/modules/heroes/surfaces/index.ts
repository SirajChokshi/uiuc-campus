import type * as THREE from 'three/webgpu';
import type { Quality } from '../../../core/types.ts';
import type { HeroSpec } from '../api.ts';
import type { Textures } from '../textures.ts';
import { grain, readReliefs, takesRelief } from './grain.ts';
import { keepLeaves, lighten, sharedLeaves } from './leaves.ts';
import { isCampus } from './measure.ts';

interface At { spec: HeroSpec; quality: Quality; textures?: Textures; far?: boolean }
type Finish = (mats: Set<THREE.Material>, own: THREE.Material[]) => void | Promise<void>;

const safely = <V>(f: () => V) => { try { return f(); } catch (e) { console.warn('[heroes] surfaces', e); return undefined; } };

export async function surfacesOf(root: THREE.Object3D, mats: Iterable<THREE.Material>, L: At): Promise<Finish> {
  if ((L.quality !== 'high' && L.quality !== 'ultra') || !safely(() => isCampus(L.spec, mats))) return () => {};
  const owed: THREE.Material[] = [];
  const reading = L.far ? readReliefs(mats, owed).catch((e) => { console.warn('[heroes] surfaces', e); return undefined; }) : undefined;
  const leaves = safely(() => sharedLeaves(root, mats)) ?? [];
  lighten(leaves);
  const sharp = (L as { fix?: { sharp?: RegExp } }).fix?.sharp;
  const tie = leaves.length ? await keepLeaves(leaves, L.textures, L.quality, !!L.far, sharp).catch((e) => { console.warn('[heroes] surfaces', e); return undefined; }) : undefined;
  return async (fitted, own) => { tie?.(own); const reliefs = await reading; if (owed.length) safely(() => { root.userData.relief = owed.filter((m) => takesRelief(root, m)).map((m) => m.name); }); safely(() => grain(root, fitted, own, L.quality, reliefs, !!L.far)); };
}
