import type * as THREE from 'three/webgpu';
import type { Mip } from '../pixels.ts';

const NONE = new Uint8Array(0);
const READ = 512;

export function forget(t: THREE.Texture, sampled = false) {
  t.dispose();
  t.onUpdate = null;
  (t.source as THREE.TextureSource<unknown>).dataReady = false;
  const levels = t.mipmaps as unknown as Mip[], keep = sampled ? levels.find((m) => m.width <= READ) : undefined;
  for (const m of levels) if (m !== keep) m.data = NONE;
  (t.image as Mip).data = NONE;
}

export interface AtlasWays<M> {
  show(m: M): void;
  drop(m: M): void;
  retire(m: M): void;
  again(): Promise<M>;
}

export class OneAtlas<M extends object> {
  private now: M;
  private first: M | null;
  private wantFull = false;
  private coming = false;
  private lent = new WeakSet<M>();
  private ways: AtlasWays<M>;

  constructor(first: M, ways: AtlasWays<M>) { this.now = this.first = first; this.ways = ways; }

  private put(m: M) {
    const was = this.now;
    this.now = m;
    this.ways.show(m);
    if (was === m) return;
    if (was === this.first) { this.first = null; this.ways.retire(was); } else if (!this.lent.has(was)) this.ways.drop(was);
  }

  show(m: M | undefined) {
    this.wantFull = !!m;
    if (m) { this.lent.add(m); this.put(m); } else if (this.now !== this.first && this.lent.has(this.now)) this.fall();
  }

  free(m: M) {
    this.lent.delete(m);
    if (m !== this.now) { this.ways.drop(m); return; }
    this.wantFull = false;
    this.fall();
  }

  private fall() {
    if (this.coming) return;
    this.coming = true;
    this.ways.again().then((m) => {
      this.coming = false;
      if (this.wantFull) this.ways.drop(m); else this.put(m);
    }, (err) => { this.coming = false; console.warn('nature: coarser tree atlas unavailable', err); });
  }
}
