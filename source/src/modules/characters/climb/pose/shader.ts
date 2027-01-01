import type * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { NB } from '../../rig.ts';
import { closeLean, leftOut, resumeLean } from '../shade/lean.ts';
import { openCarry, openFace } from './carry.ts';
import { bakedGeo } from './drape/relief.ts';
import type { N } from './lane.ts';
import { LANES as ALL } from './lanes.ts';
import { planOf, runs, type Plan } from './plan.ts';
import { swingShade } from './runtime/free-swing-draw.ts';
import { isSwung, isMarked, reading } from './store.ts';

const T: N = TSL;
const { float, int, ivec2, floor, textureLoad, vec4 } = T;

const lanes = (p?: Plan | null) => ({ [Symbol.iterator]: function* () { try { for (const l of ALL) if (!leftOut(l) && (!p || runs(l, p))) yield l; } finally { closeLean(); } } });

export function poseStart(shared = false, p?: Plan | null): N {
  for (const l of lanes(p)) for (const v of (shared && l.shared) || l.varyings || []) v.assign(v.nodeType === 'int' ? int(0) : vec4(0));
  const spare = shared ? openCarry() : null;
  if (p?.kept?.includes('aFaceLid')) openFace();
  return spare;
}

export function poseVertex(poses: THREE.Texture, row: N, p: N, n: N, spare: N = null, plan: Plan | null = null, face: N = null) {
  const at = (k: N): [N, N] => {
    const y = floor(k.add(0.5).div(NB)).toVar(), x = k.sub(y.mul(NB)).mul(2).toVar(), yy = int(row.add(y));
    return [textureLoad(poses, ivec2(int(x), yy)), textureLoad(poses, ivec2(int(x.add(1)), yy))];
  }; resumeLean(p);
  const v = { p, n, spare, face, baked: !!plan?.baked, swing: !!plan?.swing, slot: (k: number | N) => at(float(NB).add(k)), bone: (b: number | N) => at(float(b)) };
  reading(plan?.kept ?? null);
  try { for (const l of lanes(plan)) if (plan?.kept || !l.own) l.vertex?.(v); } finally { reading(null); }
}

const shaded = Array.from({ length: 32 }).map(() => new WeakMap<object, N>());
export function poseShade(mat: THREE.MeshStandardNodeMaterial, geo: THREE.BufferGeometry | undefined, shared = false) {
  if (!geo?.attributes.aDetail || geo.userData.surf !== 'body') return;
  if (isMarked(geo) && !planOf(geo, true).folds) return;
  const m = mat as N, key = m.colorNode;
  if (!key) return;
  const own = isMarked(geo), variant = ALL.some((l) => l.variant?.(geo)), draped = ALL.some((l) => l.draped?.(geo)), baked = bakedGeo(geo), cache = shaded[+shared + 2 * +variant + 4 * +own + 8 * +draped + 16 * +baked];
  let done = cache.get(key);
  if (!done) {
    for (const l of lanes()) l.shade?.(mat, shared, variant, own, draped, baked);
    cache.set(key, (done = { colorNode: m.colorNode, normalNode: m.normalNode, aoNode: m.aoNode, roughnessNode: m.roughnessNode }));
  }
  Object.assign(m, done);
  if (own && shared && isSwung(geo)) swingShade(mat);
}
