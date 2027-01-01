import type * as THREE from 'three/webgpu';
import { dissolvable, FADE as KEY } from '../../characters/seamless/firstpipes-body.ts';

export function maskAhead(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.NodeMaterial | undefined;
    if (m && !Array.isArray(m) && !m.maskNode) dissolvable(m);
  });
}

export class Fade {
  private root: THREE.Object3D | null = null;
  private meshes: THREE.Object3D[] = [];
  private value = 1;
  private since = 1;

  set(root: THREE.Object3D, value: number, dt: number) {
    if (root !== this.root || (this.since += dt) > 0.5 || value < 0.98 !== this.value < 0.98 || (value < 1 && this.since > 0.1)) {
      if (root !== this.root) this.apply(1);
      this.root = root; this.since = 0; this.meshes.length = 0;
      root.traverse(this.find);
      this.apply(value);
    } else if (value !== this.value) this.apply(value);
  }

  release() { if (this.value !== 1) this.apply(1); }

  private apply(v: number) {
    this.value = v;
    for (const m of this.meshes) m.userData[KEY] = v;
  }

  private find = (o: THREE.Object3D) => {
    if (dissolvable((o as THREE.Mesh).material as THREE.NodeMaterial | undefined)) this.meshes.push(o);
  };
}
