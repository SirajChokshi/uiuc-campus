import * as THREE from 'three/webgpu';

function roundQuad() {
  const g = new THREE.BufferGeometry(), at: number[] = [], uv: number[] = [], n: number[] = [], k = 0.5 / Math.cos(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * Math.PI / 4, x = Math.cos(a) * k, y = Math.sin(a) * k;
    at.push(x, y, 0); uv.push(x + 0.5, y + 0.5); n.push(0, 0, 1);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);
  return g;
}

export class FireBatch {
  readonly mesh: THREE.Mesh;
  readonly out: Float32Array;
  readonly stride: number;
  readonly max: number;
  count = 0;
  private buf: THREE.InstancedInterleavedBuffer;
  private g: THREE.InstancedBufferGeometry;

  constructor(name: string, material: THREE.Material, max: number, vecs: number, order: number, segments = 1, round = false) {
    this.max = max; this.stride = Math.max(4, vecs) * 4;
    this.out = new Float32Array(max * this.stride);
    const base = round ? roundQuad() : new THREE.PlaneGeometry(1, 1, 1, segments), g = (this.g = new THREE.InstancedBufferGeometry());
    if (base.index) g.index = base.index;
    for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
    this.buf = new THREE.InstancedInterleavedBuffer(this.out, this.stride, 1);
    for (let i = 0; i < this.stride / 4; i++) g.setAttribute(`fx${i}`, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4));
    g.instanceCount = 0;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
    const m = (this.mesh = new THREE.Mesh(g, material));
    m.name = `fx:fire-${name}`; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = order; m.visible = false;
    m.castShadow = false; m.receiveShadow = true; material.userData.weather = false;
  }

  next() { return this.count < this.max ? this.count++ * this.stride : -1; }

  upload() {
    this.g.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.count * this.stride);
    this.buf.needsUpdate = true;
  }
}

export const PREMULTIPLIED = {
  transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
};
