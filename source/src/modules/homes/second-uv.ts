import * as THREE from 'three/webgpu';
import { Buf } from './kit.ts';

class ModelBuf extends Buf {
  uv1: number[] | null;
  constructor(keep: boolean) { super(); this.uv1 = keep ? [] : null; }
}

const readsSecond = (m: THREE.Material) => Object.values(m).some((v) => (v as THREE.Texture | null)?.isTexture === true && (v as THREE.Texture).channel === 1);

export const modelBuf = (m: THREE.Material): Buf => new ModelBuf(readsSecond(m));

export function readSecondUv(b: Buf, from: THREE.BufferGeometry) {
  const out = b instanceof ModelBuf ? b.uv1 : null;
  if (!out) return;
  const T = from.attributes.uv1 ?? from.attributes.uv, n = from.attributes.position.count;
  for (let i = 0; i < n; i++) out.push(T ? T.getX(i) : 0, T ? T.getY(i) : 0);
}

export function copySecondUv(b: Buf, src: Buf) {
  if (b instanceof ModelBuf && src instanceof ModelBuf && b.uv1 && src.uv1) for (const v of src.uv1) b.uv1.push(v);
}

export function withSecondUv(g: THREE.BufferGeometry, b: Buf) {
  if (b instanceof ModelBuf && b.uv1) g.setAttribute('uv1', new THREE.Float32BufferAttribute(b.uv1, 2));
  return g;
}
