import type * as THREE from 'three/webgpu';


export const MESH = 0, OTHER = 1;

export class FlatScene {
  nodes: THREE.Object3D[] = [];
  kinds = new Uint8Array(1024);
  orders = new Float64Array(1024);
  n = 0;
  usable = false;

  push(o: THREE.Object3D, kind: number, order: number) {
    const i = this.n;
    if (i === this.kinds.length) {
      const k = new Uint8Array(i * 2), d = new Float64Array(i * 2);
      k.set(this.kinds); d.set(this.orders); this.kinds = k; this.orders = d;
    }
    this.nodes[i] = o; this.kinds[i] = kind; this.orders[i] = order;
    this.n = i + 1;
  }
  begin() { this.n = 0; this.usable = true; }
  end() { if (this.nodes.length > this.n) this.nodes.length = this.n; }
}

export function packPlanes(f: THREE.Frustum, out: Float64Array) {
  for (let i = 0; i < 6; i++) {
    const p = f.planes[i], k = i * 4;
    out[k] = p.normal.x; out[k + 1] = p.normal.y; out[k + 2] = p.normal.z; out[k + 3] = p.constant;
  }
}
