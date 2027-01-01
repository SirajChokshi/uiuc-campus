


import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Skin } from './material.ts';

type N = any;
const { float, Fn, If, normalMap, normalView, reference, select, uv, vec3 } = TSL as N;

const texel = (r: number, g: number, b: number) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  Object.assign(t, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
  t.name = 'vehicles.none';
  return t;
};
let none: { orm: THREE.Texture; normal: THREE.Texture } | null = null;

const TWO_CHANNEL: number[] = [THREE.RGFormat, THREE.RED_GREEN_RGTC2_Format, THREE.RG11_EAC_Format];

export const sharable = (s: Skin) => (!s.orm || s.orm.colorSpace === THREE.NoColorSpace) && (!s.normal || (!s.normal.channel && !TWO_CHANNEL.includes(s.normal.format) && s.normal.colorSpace === THREE.NoColorSpace));

export function dress(m: THREE.Material, s: Skin) {
  none ??= { orm: texel(255, 255, 255), normal: texel(128, 128, 255) };
  const o = m as N;
  o._skinOrm = s.orm ?? none.orm;
  o._skinNormal = s.normal ?? none.normal;
  o._skinHas = new THREE.Vector3(s.ao && s.orm ? 1 : 0, s.normal ? 1 : 0, s.cabin ? 1 : 0);
}

export function shared() {
  const orm: N = reference('material._skinOrm', 'texture', null).sample(uv());
  const has: N = reference('material._skinHas', 'vec3', null);
  const bump: N = reference('material._skinNormal', 'texture', null);
  const pick = (on: N, a: N, b: N): N => select(on.greaterThan(0.5), a, b);
  const mapped: N = normalMap(bump, null);
  return {
    orm: orm as THREE.TextureNode,
    ao: pick(has.x, orm.r, float(1)) as N,
    hasAo: has.x as N,
    cabin: has.z as N,

    normal: Fn(() => {
      const n = vec3(mapped).toVar(), out = vec3(normalView).toVar();
      If(has.y.greaterThan(0.5), () => { out.assign(n); });
      return out;
    })() as N,
    pick,
  };
}
export type Shared = ReturnType<typeof shared>;
