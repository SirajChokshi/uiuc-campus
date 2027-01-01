import type * as THREE from 'three/webgpu';
import { shareWear } from '../hillclimb/mem-bgeo.ts';
import { codeGeometry, codeLater, coding, forget, startCoding, type Holder } from '../../../core/slim/geometry.ts';

export const codeBuildings = (r: THREE.WebGPURenderer) => { shareWear(r); startCoding(r); };

export const codeChunk = (g: THREE.BufferGeometry) => codeGeometry(g, ['position', 'aTint']);

export function codeFar(p: { f: Float32Array; c: Uint8Array }) {
  if (!coding()) return () => {};
  const F: Holder = { array: p.f }, C: Holder = { array: p.c };
  codeLater(F, 40); codeLater(C, 4);
  Object.defineProperties(p, { f: { enumerable: true, get: () => F.array }, c: { enumerable: true, get: () => C.array } });
  return () => { forget(F); forget(C); };
}
