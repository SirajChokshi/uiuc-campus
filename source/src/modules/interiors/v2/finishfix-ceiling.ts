
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx } from '../../../core/types.ts';
import { toTouch } from '../ewperf/inbuild-remake.ts';
import type { Mat, Mesher } from '../mesher.ts';
import { calmOn, carries, carry, carryRepairs, matteOn, softenOn } from '../seamless/firstpipes-finish.ts';
import { shared } from './adopt-on.ts';

type N = any;
const T: N = TSL;

export const CEILING = { rough: 0.95, relief: 0.12, shine: 0.25, wall: 0.72, wallRelief: 0.6 };

export const plaster = (k: Mat) => k === 'wall_paint' || (/^lib:(var:)?[^:]*(drywall|gypsum|plaster|wall_paint)/.test(k) && !/coffer|ornate|tile|block|brick/.test(k));

const done = new WeakSet<THREE.Material>();
let on: N;

export function matteCeilings(M: Mesher, surf: { get(k: Mat): THREE.Material }, ctx: Ctx, building: string) {
  on ??= T.uniform(1);
  on.value = ctx.data?.homes?.some((h) => h.buildingId === building) ? 0 : 1;
  for (const [k, b] of M.bufs) if (b.idx.length && plaster(k)) matte(toTouch('matte', () => surf.get(k)) as THREE.MeshStandardNodeMaterial);
}

export function matte(m: THREE.MeshStandardNodeMaterial) {
  const f = CEILING;
  if (!m?.isMeshStandardNodeMaterial || done.has(m)) return;
  done.add(m);
  on ??= T.uniform(1);
  if (carries(m)) { matteOn(m); return; }
  const down = T.smoothstep(0.35, 0.7, T.normalWorldGeometry.y.negate()).mul(on);
  const rough: N = m.roughnessNode ?? T.float(m.roughness);
  m.roughnessNode = T.mix(T.mix(rough, T.max(rough, f.wall), on), T.float(f.rough), down);
  if (m.normalNode) m.normalNode = T.normalize(T.mix(T.normalViewGeometry, m.normalNode, T.mix(T.mix(T.float(1), T.float(f.wallRelief), on), T.float(f.relief), down)));
  m.metalnessNode = T.float(0);
  const stock = m.setupSpecular.bind(m);
  m.setupSpecular = () => {
    stock();
    const keep = T.mix(T.float(1), T.float(f.shine), down);
    T.specularColor.assign(T.vec3(0.04).mul(keep)); T.specularColorBlended.assign(T.vec3(0.04).mul(keep)); T.specularF90.assign(keep);
  };
  m.needsUpdate = true;
}

export const CALM: [RegExp, number, number][] = [
  [/vinyl_ceiling_tile/, 0.9, 0.6],
  [/exposed_structure|exposed_dark_deck/, 0.85, 0.6],
  [/ribbed_block/, 0.85, 0.5],
  [/wall_tile|glazed_block|stacked_wall_tile/, 0.38, 0.8],
  [/frp_panel/, 0.6, 0.7],
  [/wood_panel/, 0.65, 0.6],
  [/metal_corrugated/, 0.7, 0.7],
];
export const calmFor = (k: Mat) => (k.startsWith('lib:') && !k.startsWith('lib:own:') ? CALM.find(([re]) => re.test(k)) : undefined);

export function calm(k: Mat, get: () => THREE.MeshStandardNodeMaterial) {
  const c = calmFor(k);
  if (!c) return;
  const m = toTouch('calm', get) as THREE.MeshStandardNodeMaterial;
  if (!m?.isMeshStandardNodeMaterial || done.has(m)) return;
  done.add(m);
  if (carries(m)) { calmOn(m, c[1], c[2], !/metal_corrugated/.test(k)); return; }
  const rough: N = m.roughnessNode ?? T.float(m.roughness);
  m.roughnessNode = T.max(rough, c[1]);
  if (/metal_corrugated/.test(k)) m.metalnessNode = T.float(0);
  if (m.normalNode) m.normalNode = T.normalize(T.mix(T.normalViewGeometry, m.normalNode, c[2]));
  m.needsUpdate = true;
}

export const SOFTEN: [RegExp, number][] = [[/carpet_plank_striped/, 0.45], [/carpet_diamond_checker/, 0.6], [/ribbed_block/, 0.6]];
export const contrastOf = (k: Mat) => (k.endsWith(':tint') ? SOFTEN.find(([re]) => re.test(k))?.[1] ?? 1 : 1);
export const GRAIN: [RegExp, number, number][] = [[/^wood$/, 0.6, 0.85], [/^lib:wood_panel(:tint)?$/, 0.55, 0.8]];
export const grainOf = (k: Mat) => GRAIN.find(([re]) => re.test(k));
let mended: N;
export function calmGrain(yes: boolean) { mended ??= T.uniform(0); mended.value = yes ? 1 : 0; }

export function soften(k: Mat, albedo: N, mean?: THREE.Color): N {
  if (!shared('finishfix')) return albedo;
  const g = grainOf(k);
  if (g) {
    mended ??= T.uniform(0);
    const mid = mean && !k.endsWith(':tint') ? T.vec3(mean.r, mean.g, mean.b) : T.vec3(1), soft = T.mix(mid, albedo, g[1]);
    return T.mix(albedo, T.mix(T.vec3(T.luminance(soft)), soft, g[2]), mended);
  }
  const c = contrastOf(k);
  return c < 1 ? T.mix(T.vec3(1), albedo, c) : albedo;
}

export function carryFinish(m: THREE.MeshStandardNodeMaterial, k?: Mat): boolean {
  if (!shared('finishfix')) return false;
  on ??= T.uniform(1); mended ??= T.uniform(0);
  carryRepairs({ ceiling: CEILING, paint: on, grain: mended });
  carry(m);
  if (!carries(m)) return false;
  if (!k) return true;
  const g = grainOf(k), c = contrastOf(k);
  if (g) softenOn(m, g[1], g[2], k.endsWith(':tint') ? undefined : m.color, true);
  else if (c < 1) softenOn(m, c);
  return true;
}
