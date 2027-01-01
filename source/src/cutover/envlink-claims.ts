import type * as THREE from 'three/webgpu';
import type { Any } from './api.ts';


const matches = (pattern: string, name: string) => (pattern.endsWith('*') ? name.startsWith(pattern.slice(0, -1)) : name === pattern);

export class Claims {
  private scene: THREE.Scene;
  private hidden = new Map<THREE.Object3D, number>();
  private rev = -1;
  private age = 0;

  constructor(scene: THREE.Scene) { this.scene = scene; }

  apply(link: Any) {
    const list: string[] = link.active ? link.claims ?? [] : [];
    if (!list.length) { if (this.hidden.size || this.rev >= 0) this.release(); return; }
    if (link.claimRev === this.rev && ++this.age < 60) return;
    if (link.claimRev !== this.rev) this.release();
    this.rev = link.claimRev; this.age = 0;
    const visit = (o: THREE.Object3D, depth: number) => {
      if (o.name && list.some((p) => matches(p, o.name))) {
        if (!this.hidden.has(o)) { this.hidden.set(o, o.layers.mask); o.layers.mask = 0; }
        return;
      }
      if (depth > 0) for (const c of o.children) visit(c, depth - 1);
    };
    for (const o of this.scene.children) visit(o, 2);
  }

  private release() {
    for (const [o, mask] of this.hidden) o.layers.mask = mask;
    this.hidden.clear(); this.rev = -1;
  }
}
