
import type * as THREE from 'three/webgpu';

export const isOutdoors = (n = '') => /^outdoors?([_\s.0-9-]|$)/i.test(n);

export class Outdoors {
  private root: THREE.Object3D;
  private parts: Set<THREE.Object3D>;
  private walls: () => () => void;
  private down: (() => void) | null;
  private away: THREE.Object3D[] = [];

  constructor(root: THREE.Object3D, parts: Iterable<THREE.Object3D>, walls: () => () => void) {
    this.root = root; this.parts = new Set(parts); this.walls = walls; this.down = walls();
  }

  only(on: boolean) {
    if (on) {
      this.down?.(); this.down = null;
      for (const c of this.root.children) if (c.visible && !this.parts.has(c)) { c.visible = false; this.away.push(c); }
      return;
    }
    for (const c of this.away) c.visible = true;
    this.away.length = 0;
    this.down ??= this.walls();
  }

  dispose() { this.down?.(); this.down = null; }
}
