
import * as THREE from 'three/webgpu';
import { codeGeometry, startCoding } from '../../../core/slim/geometry.ts';
import type { Verts } from '../pack.ts';
import { SNORM, STEPS } from './landmarks-surface.ts';

const UNORM = 65535;

const snorm = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * SNORM);
const unorm = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * UNORM);
const three = (a: Int16Array | Uint16Array) => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(a, 4), 3, 0, true);
const fixed = (v: number) => Math.max(-SNORM, Math.min(SNORM, Math.round(v * STEPS)));

export const codeVertices = (r: THREE.WebGPURenderer) => startCoding(r);

export function leanGeometry(v: Verts) {
  const { nor: N, col: C, srf: S } = v, n = v.pos.length / 3, nor = new Int16Array(n * 4), col = new Uint16Array(n * 4), srf = new Int16Array(n * 4);
  for (let a = 0, b = 0; b < n * 4; a += 3, b += 4) {
    nor[b] = snorm(N[a]); nor[b + 1] = snorm(N[a + 1]); nor[b + 2] = snorm(N[a + 2]);
    col[b] = unorm(C[a]); col[b + 1] = unorm(C[a + 1]); col[b + 2] = unorm(C[a + 2]);
  }
  for (let i = 0; i < n * 4; i++) srf[i] = fixed(S[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(v.pos, 3));
  g.setAttribute('normal', three(nor));
  g.setAttribute('uv', new THREE.BufferAttribute(v.uv, 2));
  g.setAttribute('color', three(col));
  g.setAttribute('srf', new THREE.BufferAttribute(srf, 4, true));
  g.setIndex(new THREE.BufferAttribute(v.idx, 1));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(v.box[0], v.box[1], v.box[2]), new THREE.Vector3(v.box[3], v.box[4], v.box[5]));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  codeGeometry(g);
  return g;
}
