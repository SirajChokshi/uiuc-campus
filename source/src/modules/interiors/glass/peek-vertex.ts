import type * as THREE from 'three/webgpu';
import type { HeroLightmap } from '../api.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
export interface VertexBake { l: HeroLightmap; lamps: Attr; sky: Attr | null; night: Attr | null }

export interface VertexLight { bake: VertexBake; lamps: number; sky: number }

const read = (a: Attr, i: number, j: number) => Math.max(0, a.itemSize > 2 ? a.getComponent(i, j) : a.getX(i));

export function vertexBake(l: HeroLightmap, g: THREE.BufferGeometry): VertexBake | null {
  const lamps = g.attributes.bakelight ?? g.attributes.color;
  if (!lamps || (lamps as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) return null;
  const layer = (name?: string) => { const a = name ? g.attributes[name.toLowerCase()] : undefined; return a && a !== lamps ? a : null; };
  return { l, lamps, sky: l.daylight ? layer(l.daylight.attribute ?? '_DAYLIGHT') : null, night: l.night ? layer(l.night.attribute ?? '_NIGHT') : null };
}

export const vertexScale = (b: VertexBake) => b.l.scale ?? 1;
export const vertexSky = (b: VertexBake) => (b.sky ? b.l.daylight?.scale ?? vertexScale(b) : 0);
export const vertexNight = (b: VertexBake) => (b.night ? Math.max(0, b.l.night?.scale ?? vertexScale(b)) : 0);

export function vertexRaw(b: VertexBake, i: number, out: number[]) {
  const k = vertexScale(b), d = vertexSky(b);
  for (let j = 0; j < 3; j++) out[j] = read(b.lamps, i, j) * k;
  out[3] = b.sky ? (read(b.sky, i, 0) * 0.21 + read(b.sky, i, 1) * 0.72 + read(b.sky, i, 2) * 0.07) * d : 0;
  return out;
}

export function vertexAdded(b: VertexBake, i: number) {
  const k = vertexNight(b);
  return [0, 1, 2].map((j) => (b.night ? read(b.night, i, j) * k : 0));
}

const RAW = [0, 0, 0, 0];

export function vertexAt(v: VertexLight, i: number, out: Float32Array, o: number) {
  const r = vertexRaw(v.bake, i, RAW);
  for (let j = 0; j < 3; j++) out[o + j] = r[j] * v.lamps;
  out[o + 3] = r[3] * v.sky;
}
