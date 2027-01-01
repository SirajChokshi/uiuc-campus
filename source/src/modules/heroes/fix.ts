import type * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import type { Quality } from '../../core/types.ts';
import { carryFix } from './int-landmarks/carried.ts';

export interface FixAt {
  id: string;
  level: number;
  quality: Quality;
  revision: unknown;
}

export interface HeroFix {
  revisions?: unknown[];
  reach?: Record<number, number>;
  radius?: number;
  sharp?: RegExp;
  library?: number;
  model?(scene: THREE.Object3D, at: FixAt): void | Promise<void>;
}

export const fixFor = (fixes: ReadonlyMap<string, HeroFix>, e: AssetEntry) => carryFix(fixes.get(e.id), e);

export function fixedEntry(e: AssetEntry, f: HeroFix | undefined): AssetEntry {
  const r = f?.reach;
  return r && Array.isArray(e.lods) ? { ...e, lods: e.lods.map((l) => (l && r[l.level] > 0 ? { ...l, max_distance_m: r[l.level] } : l)) } : e;
}
