
import type * as THREE from 'three/webgpu';
import type { LightMap } from '../hifi-bake.ts';
import type { Bake } from '../hifi-spec.ts';

type Load = (path: string, got?: Blob) => Promise<LightMap | null>;

export class EarlyLight {
  private maps = new Map<string, Promise<LightMap | null>>();
  private work: Promise<void> | null = null;
  private over = false;
  private load: Load;
  private up: (t: THREE.Texture) => void;

  constructor(load: Load, up: (t: THREE.Texture) => void, ahead: [string, Promise<ArrayBuffer>][] = []) {
    this.load = load; this.up = up;
    for (const [p, b] of ahead) this.get(p, b);
  }

  private get(p: string, b?: Promise<ArrayBuffer>) {
    let m = this.maps.get(p);
    if (!m) {
      m = (b ? b.then((x) => this.load(p, new Blob([x])), () => this.load(p)) : this.load(p)).then((got) => { if (got && !this.over) this.up(got.tex); return got; });
      this.maps.set(p, m);
    }
    return m;
  }

  begin<P extends { bake: Bake | null }>(shape: THREE.Object3D, parts: (o: THREE.Object3D) => P[], light: (parts: P[], maps: Map<string, LightMap>) => Promise<unknown>): Promise<void> {
    if (this.work || this.over) return this.work ?? Promise.resolve();
    shape.updateMatrixWorld(true);
    const list = parts(shape), loaded = new Map<string, LightMap>();
    const paths = [...new Set(list.flatMap((p) => (p.bake ? Object.values(p.bake.maps) : [])))];
    const maps = paths.map((p) => [p, this.get(p)] as const);
    this.work = (async () => {
      await Promise.all(maps.map(async ([p, m]) => { const got = await m; if (got) loaded.set(p, got); }));
      if (!this.over) await light(list, loaded);
    })();
    return this.work;
  }

  take(path: string): Promise<LightMap | null> {
    const m = this.maps.get(path);
    if (!m) return this.load(path);
    this.maps.delete(path);
    return m;
  }
  get lit(): Promise<void> | null { return this.work && this.work.catch(() => {}); }

  drop() {
    this.over = true;
    const left = [...this.maps.values()];
    this.maps.clear();
    for (const m of left) void m.then((q) => q?.free());
  }
}
