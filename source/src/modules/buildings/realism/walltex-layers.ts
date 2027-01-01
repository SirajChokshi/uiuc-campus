import type { DataArrayTexture } from 'three/webgpu';
import type { Texels } from '../texels.ts';
import type { LayJob } from './mf-palette-lay.ts';
import type { Pool } from './pack.ts';

export interface LayerSource {
  surface: string;
  like?: number;
  conditioned?: boolean;
  relaid?: { lay: LayJob; size: number; metres: number };
}

export const named = new Map<number, LayerSource>();
export const baked = new Map<number, LayerSource>();
export const changes = { n: 0 };
const assets = new WeakMap<object, string>();

export function streamLayer(s: number, surface: string | null, o: Omit<LayerSource, 'surface'> = {}) {
  if (surface) named.set(s, { ...o, surface }); else named.delete(s);
  changes.n++;
}

export const sourceOf = (s: number) => named.get(s) ?? baked.get(s);

export const noteSource = (src: object, asset: string | undefined) => { if (asset) assets.set(src, asset); };

export function noteJob(layers: readonly { s: number; like?: number; from?: { map: object } }[], scoped: readonly { s: number; asset: string; like: number }[]) {
  baked.clear();
  for (const x of scoped) baked.set(x.s, { surface: x.asset, like: x.like });
  for (const l of layers) {
    const asset = l.from && assets.get(l.from.map);
    if (asset) baked.set(l.s, { surface: asset, like: l.like ?? baked.get(l.s)?.like, conditioned: true });
  }
  changes.n++;
}

type Wrap = (t: Texels, albedo: DataArrayTexture, pool?: Pool) => void;
export const onWrap: { f?: Wrap } = {};
export function wrapped<X extends { surfaces: DataArrayTexture }>(t: Texels, tex: X, pool?: Pool): X {
  const f = onWrap.f;
  onWrap.f = undefined;
  f?.(t, tex.surfaces, pool);
  return tex;
}
