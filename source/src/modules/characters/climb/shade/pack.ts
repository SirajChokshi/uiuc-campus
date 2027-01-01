import * as THREE from 'three/webgpu';
import { flat, type Attr } from '../../surface-read.ts';
import { LANES } from '../pose/lanes.ts';

const SHARED = ['aBones', 'aWeights', 'aSurf', 'uv', 'color'];

export function packShared(g: THREE.BufferGeometry) {
  if (!g.userData.spec) return;
  const n = g.attributes.position?.count ?? 0;
  const list = [...SHARED, ...LANES.flatMap((l) => (l.own ? [] : l.attrs ?? []))].flatMap((k) => {
    const a = g.attributes[k] as Attr | undefined;
    return a && a.count === n && !(a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute ? [[k, a] as const] : [];
  });
  if (list.length < 2) return;
  const first = (list[0][1] as THREE.InterleavedBufferAttribute).data;
  if (first && list.every(([, a]) => (a as THREE.InterleavedBufferAttribute).data === first)) return;
  const stride = list.reduce((s, [, a]) => s + a.itemSize, 0), all = new Float32Array(n * stride);
  const buf = new THREE.InterleavedBuffer(all, stride);
  let o = 0;
  for (const [k, a] of list) {
    const w = a.itemSize, src = flat(a, w);
    for (let i = 0; i < n; i++) for (let c = 0; c < w; c++) all[i * stride + o + c] = src[i * w + c];
    g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, w, o));
    o += w;
  }
}
