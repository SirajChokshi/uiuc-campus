
import type * as THREE from 'three/webgpu';
import type { BuildingScope } from '../../materials/api.ts';
import { facesShown, showFaces } from '../gen/wayfinding-build.ts';
import type { Mat } from '../mesher.ts';
import type { Plan } from '../plan.ts';
import type { Surfaces } from '../surfaces.ts';
import { mirrors } from '../v2/tpl-home-mirror-draw.ts';
import { v2Floor } from '../v2/run.ts';

type N = any;
type Open = { weaves: Map<Mat, THREE.Texture>; cache: Map<Mat, THREE.Material>; scope: BuildingScope | undefined; dropScope(): void; here: unknown };

const open = (s: Surfaces) => s as unknown as Open;

export interface Look {
  light: THREE.Texture; xf: number[]; ext: number[]; y: number; sky: THREE.Color;
  faces: (THREE.Texture | undefined)[]; here: unknown;
  weaves: Map<Mat, THREE.Texture>; mats: Map<Mat, THREE.Material>; scope?: BuildingScope;
}

export function lookOf(surf: Surfaces, group: THREE.Object3D): Look {
  const has = (n: string) => !!group.getObjectByName(n);
  const faces = facesShown(surf).map((t, i) => (has(i ? 'wayfinding-near' : 'wayfinding') ? t : undefined));
  return { light: surf.light.value, xf: surf.xf.value.toArray(), ext: surf.ext.value.toArray(), y: surf.floorY.value, sky: surf.sky.value.clone(), faces, here: open(surf).here, weaves: new Map(), mats: new Map() };
}

export function stow(surf: Surfaces, look: Look) {
  const S = open(surf);
  look.sky.copy(surf.sky.value);
  for (const [k, t] of S.weaves) { look.weaves.set(k, t); const m = S.cache.get(k); if (m) { look.mats.set(k, m); S.cache.delete(k); } }
  S.weaves.clear();
  if (S.scope) {
    for (const [k, m] of S.cache) if (k.startsWith('lib:own:')) { look.mats.set(k, m); S.cache.delete(k); }
    look.scope = S.scope; S.scope = undefined;
  }
  surf.release();
}

export function restore(surf: Surfaces, look: Look, sign: THREE.Texture, plan: Plan) {
  const S = open(surf);
  surf.release();
  for (const [k, t] of look.weaves) S.weaves.set(k, t);
  for (const [k, m] of look.mats) S.cache.set(k, m);
  look.weaves.clear(); look.mats.clear();
  if (look.scope) { surf.adopt(look.scope); look.scope = undefined; }
  S.here = look.here;
  const [ox, oz, c, s] = look.xf, [x0, z0, w, h] = look.ext;
  surf.setLight(look.light, ox, oz, c, s, x0, z0, 1 / w, 1 / h, look.y);
  (surf.ext.value as N).fromArray(look.ext);
  for (const t of [look.light, look.light.userData.gain, look.light.userData.glow] as (THREE.Texture | undefined)[]) if (t) t.needsUpdate = true;
  surf.sky.value.copy(look.sky);
  surf.setSign(sign);
  showFaces(surf, look.faces);
  if (v2Floor(plan)) mirrors(plan, surf);
}

export function discard(look: Look) {
  for (const t of new Set(look.weaves.values())) t.dispose();
  for (const m of look.mats.values()) m.dispose();
  look.weaves.clear(); look.mats.clear();
  look.scope?.release(); look.scope = undefined;
}
