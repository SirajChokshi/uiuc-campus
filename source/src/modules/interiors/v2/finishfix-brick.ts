
import { shared } from './adopt-on.ts';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx } from '../../../core/types.ts';
import type { MaterialLookup, MaterialsService, SurfaceInfo } from '../../materials/api.ts';
import type { Mat } from '../mesher.ts';

type N = any;
const T: N = TSL;

export const INDOOR_BRICK: Mat = 'lib:indoor_brick:tint';
export const COURSE = 0.0677;
const PREFERRED = ['mat_brick_scan_pressed', 'mat_brick_scan_flash', 'mat_brick_scan_wirecut'];

const density = (s: SurfaceInfo, cap = Infinity) => Math.min(cap, s.maxResolution) / Math.max(s.tileSize[0], s.tileSize[1]);
export const courseOf = (s: SurfaceInfo) => (s.units?.rows ? s.tileSize[1] / s.units.rows : 0);

export function pickBrick(list: readonly SurfaceInfo[], cap = Infinity): SurfaceInfo | undefined {
  const usual = list[0];
  if (!usual) return undefined;
  const rank = (s: SurfaceInfo) => { const i = PREFERRED.indexOf(s.asset ?? ''); return i < 0 ? PREFERRED.length : i; };
  return list.filter((s) => s.scanned && s.asset && s.structure === 'courses' && courseOf(s) > 0.05 && courseOf(s) < 0.11 && !/flemish|paint/.test(s.id) && density(s, cap) > density(usual, cap) * 1.2)
    .sort((a, b) => Number(density(b, cap) > 900) - Number(density(a, cap) > 900) || rank(a) - rank(b) || density(b, cap) - density(a, cap))[0];
}

export function brickScale(course: number) {
  return course > 0 && (course < 0.06 || course > 0.078) ? course / COURSE : 1;
}

const PAINTED = [0.1, 0.18];
export const isPainted = (r: number, g: number, b: number) => (r - Math.max(g, b)) / Math.max(r, 0.005) < (PAINTED[0] + PAINTED[1]) / 2;

const chosen = new WeakMap<object, SurfaceInfo | null>(), active = new WeakSet<object>();
const find = (lib: MaterialLookup | undefined) => {
  const svc = lib as Partial<MaterialsService> | undefined;
  if (!svc?.surface || !svc.surfaces || !svc.streamStats) return undefined;
  let s = chosen.get(svc);
  if (s === undefined) chosen.set(svc, (s = (svc.streamStats().maxResolution >= 1024 && pickBrick(svc.surfaces('brick_red'), svc.streamStats().maxResolution)) || null));
  return s ?? undefined;
};

export function brickFor(owner: object, lib: MaterialLookup | undefined, ctx: Ctx, building: string) {
  if (shared('finishfix') && find(lib) && !ctx.data?.homes?.some((h) => h.buildingId === building)) active.add(owner); else active.delete(owner);
}
export const takesBrick = (owner: object) => active.has(owner);

export function brickMaterial(lib: MaterialLookup, lit: (m: THREE.MeshStandardNodeMaterial, albedo: N, occ: N, tint: N) => THREE.MeshStandardNodeMaterial) {
  const info = find(lib)!, set = (lib as MaterialsService).surface(info.id, { variant: info.id, raw: false, maxResolution: 2048 });
  const k = brickScale(courseOf(info)), s: N = set.sample(T.uv().mul(k));
  const c = info.color, mean = T.vec3(c.r, c.g, c.b), L = Math.max(0.01, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
  const m = new THREE.MeshStandardNodeMaterial({ name: 'indoor_brick', roughness: 0.85 });
  m.normalNode = T.normalMap(s.normal.mul(0.5).add(0.5), T.vec2(0.9, 0.9));
  m.roughnessNode = T.max(s.roughness, 0.78);
  const want: N = T.attribute('color', 'vec3').toVar();
  const wl = T.max(T.luminance(want), 0.005).toVar();
  const gain = T.clamp(T.pow(wl.div(L), 0.6), 0.45, 1.35);
  const hue = T.mix(T.vec3(1), want.div(wl).div(mean.div(L)), 0.5);
  const face = T.smoothstep(0.2, 0.55, s.height);
  const w: N = T.uv(), drift = T.sin(w.x.mul(1.7).add(T.sin(w.y.mul(2.3)))).mul(T.sin(w.y.mul(2.9).add(w.x.mul(0.6)))).mul(0.07).add(1);
  const clay = s.albedo.mul(gain).mul(drift).mul(T.mix(T.vec3(1), hue, face.mul(0.7).add(0.3)));
  const warmth = want.x.sub(T.max(want.y, want.z)).div(T.max(want.x, 0.005));
  const painted = T.smoothstep(PAINTED[0], PAINTED[1], warmth).oneMinus();
  const coat = want.mul(T.clamp(T.luminance(s.albedo).div(L), 0.4, 1.8).sub(1).mul(0.6).add(1));
  return lit(m, T.mix(clay, coat, painted), s.ao, T.vec3(1));
}
