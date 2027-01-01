
import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import { meterPlace } from '../../render/features/grade/authored.ts';
import { placeOf } from '../../render/features/herolight/place.ts';
import { gradeOf } from '../hero-grade.ts';
import type { Look } from '../hero-light.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { offerInside, packInside } from './mem-inside-blocks.ts';
import { shareOcclusion } from './mem-inside-occlusion.ts';

type Lit = THREE.MeshStandardMaterial & { look?: Look; heroGain?: THREE.Vector2; heroSky?: THREE.Texture | null };
type Tex = THREE.Texture & { isDataTexture?: boolean; isCompressedTexture?: boolean };

const usable = (t: Tex | null | undefined): t is Tex => !!t?.isTexture && !t.isDataTexture && !t.isCompressedTexture && t.colorSpace === THREE.SRGBColorSpace;

function ready(ctx: Ctx) {
  const mode = ctx.config.params?.get('bc');
  return mode !== 'off' && !ctx.config.capture && packInside(ctx.renderer);
}

export function exposures(gain: number, stops: number): number[] {
  const k = 2 ** stops;
  return [gain / k / 2, gain / 2, gain, gain * k];
}

export function reachOf(entry: unknown, spec: HeroSpec) {
  let most = 0;
  for (const l of spec.levels) most = Math.max(most, meterPlace({ ...placeOf(gradeOf(entry, spec, l, null, 1)), daylight: 1 }).range);
  return most;
}

export function packBakedLight(ctx: Ctx, entry: unknown, spec: HeroSpec, root: THREE.Object3D, scale: number) {
  if (!ready(ctx)) return;
  const most = new Map<THREE.Texture, number>(), seen = new Set<THREE.Material>();
  const note = (t: THREE.Texture | null | undefined, gain: number) => {
    if (usable(t) && gain > 0 && Number.isFinite(gain)) most.set(t, Math.max(most.get(t) ?? 0, gain / scale));
  };
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as Lit | undefined;
    if (!m || Array.isArray(m) || seen.has(m) || !m.look) return;
    seen.add(m);
    const l = m.look.layers;
    if (!l) note(m.lightMap, m.lightMapIntensity / Math.PI);
    else if (m.heroGain) {
      if (l.from === 'map') note(m.lightMap, m.heroGain.x * m.lightMapIntensity);
      if (l.day === 'map') note(m.heroSky, m.heroGain.y);
    }
  });
  if (!most.size) return;
  const stops = reachOf(entry, spec);
  for (const [t, gain] of most) offerInside(t, { gains: exposures(gain, stops) }, true);
}

export function slimInside(ctx: Ctx) {
  shareOcclusion(ctx.renderer);
  ready(ctx);
}
