import type * as THREE from 'three/webgpu';
import { DSTRIDE } from '../modules/fx/decals.ts';
import { STRIDE } from '../modules/fx/pool.ts';
import type { Any } from './api.ts';



const EFFECTS = ['fx:sprites', 'fx:chips', 'fx:decals'];
const PATIENCE = 600;

export class EffectWarm {
  readonly stats = { ready: 0, frames: 0, left: EFFECTS.length };
  private scene: THREE.Scene;
  private drew: (o: object) => boolean;
  private todo = new Set(EFFECTS);
  private shown: Any[] = [];

  constructor(scene: THREE.Scene, drew: (o: object) => boolean) { this.scene = scene; this.drew = drew; }

  get done() { return !this.todo.size; }

  around(draw: () => void) {
    if (this.done) { draw(); return; }
    const root = this.scene.children.find((o) => o.name === 'fx');
    if (!root) { this.todo.clear(); this.stats.left = 0; draw(); return; }
    for (const m of root.children as Any[]) {
      if (!this.todo.has(m.name)) continue;
      if (this.drew(m)) { this.todo.delete(m.name); this.stats.ready++; continue; }
      if (!m.visible && this.show(m)) this.shown.push(m);
    }
    try { draw(); } finally {
      for (const m of this.shown) {
        m.visible = false;
        if (m.geometry.isInstancedBufferGeometry) m.geometry.instanceCount = 0; else m.geometry.setDrawRange(0, 0);
      }
      for (const m of root.children) if (this.todo.has(m.name) && this.drew(m)) { this.todo.delete(m.name); this.stats.ready++; }
      this.shown.length = 0;
    }
    if (++this.stats.frames >= PATIENCE) this.todo.clear();
    this.stats.left = this.todo.size;
  }

  private show(m: Any) {
    const g = m.geometry, inst = !!g?.isInstancedBufferGeometry, buf = inst ? g.attributes.fx0?.data : g?.attributes.position?.data;
    if (!buf || buf.stride !== (inst ? STRIDE : DSTRIDE)) return false;
    const n = inst ? STRIDE : DSTRIDE * 4, a: Float32Array = buf.array;
    for (let i = 0; i < n; i++) if (a[i] !== 0) {
      a.fill(0, 0, n);
      buf.addUpdateRange(0, n); buf.needsUpdate = true;
      break;
    }
    if (inst) g.instanceCount = 1; else g.setDrawRange(0, 6);
    m.visible = true;
    return true;
  }
}
