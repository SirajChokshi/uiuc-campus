import type * as THREE from 'three/webgpu';
import { castReach } from '../../../../core/shadow-reach.ts';

const ROOM = 2;
const STRIDE = 7;

export class Casters {
  private all: Float32Array;
  private attr: THREE.InstancedBufferAttribute; private g: THREE.InstancedBufferGeometry;
  n = 0;

  constructor(mesh: THREE.Mesh, g: THREE.InstancedBufferGeometry, attr: THREE.InstancedBufferAttribute) {
    this.g = g; this.attr = attr; this.all = new Float32Array(attr.count * STRIDE);
    mesh.onBeforeShadow = (_r, _o, cam, light) => { g.instanceCount = this.deal((cam as THREE.OrthographicCamera | undefined)?.isOrthographicCamera ? cam : light ?? cam); };
  }

  push(x: number, y: number, z: number, first: number, corners: number, row: number, layer: number) {
    const a = this.all, o = this.n++ * STRIDE;
    a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = first; a[o + 4] = corners; a[o + 5] = row; a[o + 6] = layer;
  }

  deal(cam: THREE.Camera | undefined) {
    const a = this.all, out = this.attr.array, c = cam as THREE.OrthographicCamera | undefined;
    const box = !!c?.isOrthographicCamera && c.zoom === 1, reach = box ? castReach(c!) : null, e = c?.matrixWorldInverse.elements;
    let n = 0, most = 0;
    for (let i = 0, o = 0; i < this.n; i++, o += STRIDE) {
      if (box) {
        const x = a[o], y = a[o + 1], z = a[o + 2], m = y + 0.9;
        const u = e![0] * x + e![4] * m + e![8] * z + e![12], v = e![1] * x + e![5] * m + e![9] * z + e![13];
        if (u < c!.left - ROOM || u > c!.right + ROOM || v < c!.bottom - ROOM || v > c!.top + ROOM) continue;
        if (reach && !reach.hits(x - ROOM, y - 1, z - ROOM, x + ROOM, y + 2.5, z + ROOM)) continue;
      }
      const k = n++ * 4;
      out[k] = a[o + 3]; out[k + 1] = a[o + 5]; out[k + 2] = a[o + 6];
      if (a[o + 4] > most) most = a[o + 4];
    }
    if (n) { this.attr.clearUpdateRanges(); this.attr.addUpdateRange(0, n * 4); this.attr.needsUpdate = true; this.g.setDrawRange(0, most); }
    return n;
  }
}
