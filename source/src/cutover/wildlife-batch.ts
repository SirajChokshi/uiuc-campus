
import * as THREE from 'three/webgpu';

export type N = any;

export class Batch {
  readonly mesh: THREE.Mesh;
  readonly geo = new THREE.InstancedBufferGeometry();
  readonly data: Float32Array;
  readonly tris: number;
  readonly stride = 12;
  count = 0;
  private buf: THREE.InstancedInterleavedBuffer;

  constructor(src: THREE.BufferGeometry, mat: THREE.Material, cap = 64, shadow: boolean | 'only' = true) {
    this.tris = (src.index?.count ?? src.attributes.position.count) / 3;
    for (const k in src.attributes) this.geo.setAttribute(k, src.attributes[k]);
    this.geo.setIndex(src.index);
    this.geo.instanceCount = 0;
    this.data = new Float32Array(cap * this.stride);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, this.stride, 1);
    this.buf.setUsage(THREE.DynamicDrawUsage);
    ['iA', 'iB', 'iC'].forEach((k, i) => this.geo.setAttribute(k, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.castShadow = !!shadow;
    this.mesh.receiveShadow = shadow !== 'only';
    this.mesh.visible = false;
  }

  next() { return this.count++ * this.stride; }

  commit() {
    this.geo.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    this.buf.clearUpdateRanges();
    this.buf.addUpdateRange(0, this.count * this.stride);
    this.buf.needsUpdate = true;
  }
}
