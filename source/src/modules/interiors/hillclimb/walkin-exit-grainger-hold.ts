import type * as THREE from 'three/webgpu';
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';

interface Host { root: THREE.Object3D | null; levels: readonly THREE.Object3D[]; key: string; view: unknown; job: unknown; wait: number; set(root: THREE.Object3D | null, ...a: unknown[]): void }

export class Linger {
  private H: Host | null;
  private was: Pick<Host, 'root' | 'levels' | 'key' | 'view' | 'wait'> | null = null;
  private hooks = new Hooks();
  private occluders: { update(off?: boolean): void } | null;
  private owed = false;

  constructor(renderer: unknown, occluders: { update(off?: boolean): void } | null = null) {
    const H = (renderer as { drawingPipeline?: { occlusion?: { enclosed?: Host } } } | undefined)?.drawingPipeline?.occlusion?.enclosed;
    this.H = H && typeof H.set === 'function' ? H : null;
    this.occluders = occluders;
  }

  get on() { return this.hooks.on; }

  before(root: THREE.Object3D) {
    this.end();
    const H = this.H;
    if (H && H.root === root && H.view && !H.job) this.was = { root, levels: H.levels, key: H.key, view: H.view, wait: H.wait };
  }

  after() {
    const H = this.H, was = this.was;
    this.was = null;
    if (H && was && !H.root) {
      Object.assign(H, was, { job: null });
      const set = H.set.bind(H);
      this.owed = true;
      this.hooks.put(H, 'set', (root, ...a) => { if (!root) return; this.owed = false; this.hooks.off(); set(root, ...a); });
    }
    const P = this.occluders;
    if (P) { const up = P.update; this.hooks.put(P, 'update', function (this: unknown) { up.call(this, true); }); }
  }

  end() {
    this.was = null;
    if (!this.hooks.on) return;
    this.hooks.off();
    if (this.owed) { this.owed = false; this.H!.set(null); }
  }
}

type Any = any;

export function freeOver(g: THREE.BufferGeometry, renderer: unknown) {
  const A = (renderer as Any)?._attributes, own = g.index;
  if (typeof A?.delete !== 'function') { for (const k of Object.keys(g.attributes)) g.deleteAttribute(k); g.dispose(); return; }
  const hooks = new Hooks(), del = A.delete;
  hooks.put(A, 'delete', (a: unknown) => (a === own ? del.call(A, a) : null));
  try { g.dispose(); } finally { hooks.off(); }
}
