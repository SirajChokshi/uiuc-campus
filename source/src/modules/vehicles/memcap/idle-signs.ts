import type * as THREE from 'three/webgpu';

type Signed = THREE.Material & { map: THREE.Texture | null };

export const IDLE_SIGNS = 8;

export class IdleSigns {
  private most: number;
  private users = new Map<Signed, number>();
  private shown = new Map<THREE.Texture, number>();
  private idle = new Set<THREE.Texture>();
  private held = new WeakSet<object>();

  constructor(most = IDLE_SIGNS) { this.most = most; }

  get waiting() { return this.idle.size; }

  hold(mesh: THREE.Object3D, m: Signed) {
    if (this.held.has(mesh)) return;
    this.held.add(mesh);
    this.users.set(m, (this.users.get(m) ?? 0) + 1);
    if (m.map) this.use(m.map);
  }

  release(mesh: THREE.Object3D | null) {
    if (!mesh || !this.held.delete(mesh)) return;
    const m = (mesh as THREE.Mesh).material as Signed, n = (this.users.get(m) ?? 1) - 1;
    if (n > 0) this.users.set(m, n); else this.users.delete(m);
    if (m.map) this.unuse(m.map);
  }

  swap(m: Signed, to: THREE.Texture) {
    const n = this.users.get(m) ?? 0;
    if (m.map) { this.shown.delete(m.map); this.idle.delete(m.map); }
    if (n) this.use(to, n); else this.rest(to);
  }

  private use(t: THREE.Texture, n = 1) {
    this.idle.delete(t);
    this.shown.set(t, (this.shown.get(t) ?? 0) + n);
  }

  private unuse(t: THREE.Texture) {
    const n = (this.shown.get(t) ?? 1) - 1;
    if (n > 0) { this.shown.set(t, n); return; }
    this.shown.delete(t);
    this.rest(t);
  }

  private rest(t: THREE.Texture) {
    if (this.shown.has(t)) return;
    this.idle.delete(t); this.idle.add(t);
    for (const old of this.idle) {
      if (this.idle.size <= this.most) break;
      this.idle.delete(old);
      old.dispose();
    }
  }
}

export const idleSigns = new IdleSigns();
