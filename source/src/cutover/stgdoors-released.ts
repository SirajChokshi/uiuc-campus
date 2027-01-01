import type * as THREE from 'three/webgpu';
import type { Any } from './api.ts';

export class Released {
  private seen: { hero: WeakRef<Any>; root: WeakRef<THREE.Object3D>; load: WeakRef<object> }[] = [];

  note(I: Any, root: THREE.Object3D) {
    const heroes = I?.heroes;
    if (typeof heroes?.values !== 'function' || this.seen.some((s) => s.root.deref() === root)) return;
    for (const h of heroes.values()) {
      const l = h?.loaded;
      if (l?.group === root) { this.seen.push({ hero: new WeakRef(h), root: new WeakRef(root), load: new WeakRef(l) }); return; }
    }
  }

  sweep(drop: (root: THREE.Object3D, load: object) => boolean) {
    this.seen = this.seen.filter((s) => {
      const h = s.hero.deref(), root = s.root.deref(), load = s.load.deref();
      if (!root || !load) return false;
      return h?.loaded === load || !drop(root, load);
    });
  }
}
