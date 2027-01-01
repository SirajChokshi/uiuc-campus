import * as THREE from 'three/webgpu';
import { packDrape } from '../../animdeform/skirts.ts';
import { compactBody } from '../../perf/compact.ts';
import { packShared } from '../../climb/shade/pack.ts';

const plain = (a: THREE.BufferAttribute | undefined): a is THREE.BufferAttribute => !!a?.isBufferAttribute && a.itemSize === 4 && !a.normalized && a.array instanceof Float32Array;

export function packSkin(g: THREE.BufferGeometry) {
  packShared(g); packBones(g); packDrape(g); compactBody(g);
}

function packBones(g: THREE.BufferGeometry) {
  const B = g.attributes.aBones as THREE.BufferAttribute | undefined, W = g.attributes.aWeights as THREE.BufferAttribute | undefined;
  if (!plain(B) || !plain(W) || B.count !== W.count) return;
  const b = B.array as Float32Array, w = W.array as Float32Array, all = new Float32Array(B.count * 8);
  for (let i = 0, o = 0; i < B.count * 4; i += 4, o += 8) for (let c = 0; c < 4; c++) { all[o + c] = b[i + c]; all[o + 4 + c] = w[i + c]; }
  const buf = new THREE.InterleavedBuffer(all, 8);
  g.setAttribute('aBones', new THREE.InterleavedBufferAttribute(buf, 4, 0));
  g.setAttribute('aWeights', new THREE.InterleavedBufferAttribute(buf, 4, 4));
}
