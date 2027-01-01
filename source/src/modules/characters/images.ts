
import type * as THREE from 'three/webgpu';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Assets } from '../../core/assets.ts';
import type { DrawnImages } from '../../core/drawn-images.ts';
import { recovery, waitAfter } from '../../core/recovery.ts';
import type { Model, Piece, Wardrobe } from './authored.ts';
import { makeProxy } from './impostor.ts';
import { kitLevel } from './kit/assemble.ts';
import type { Rig } from './rig.ts';

const DRAWN = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'] as const;
const mapsOf = (pieces: Piece[]) => (kitLevel(pieces)?.all ?? pieces).flatMap(({ material }) => DRAWN.map((k) => material[k]).filter((t): t is THREE.Texture => !!t));

export class LevelImages {
  readonly assets: Assets;
  private store: DrawnImages;
  private files = new Map<string, GLTF>();
  private taken = new WeakSet<Piece[]>();
  private away = new WeakMap<Piece[], boolean>();
  private rests = new WeakMap<Piece[], { n: number; at: number }>();

  private rig: Rig;

  constructor(assets: Assets, store: DrawnImages, rig: Rig) {
    this.store = store; this.rig = rig;
    this.assets = Object.create(assets) as Assets;
    this.assets.gltf = (id, lod = 0, signal) => assets.gltf(id, lod, signal, true).then((g) => { if (g) this.files.set(`${id}|${lod}`, g); return g; });
  }

  attach(w: Wardrobe) {
    for (const m of [...w.models, ...(w.onCall ?? [])]) {
      const load = m.load.bind(m), had = new Map(m.lods);
      for (const [l, p] of had) void this.take(m, l, p);
      m.load = async (level) => {
        const before = had.get(level);
        if (before && !m.lods.has(level) && !(await this.store.ready(mapsOf(before)))) return null;
        const p = await load(level);
        if (p) { had.set(level, p); if (!(await this.take(m, level, p))) return null; }
        return p;
      };
    }
  }

  folded(read: Model[], has: (m: Model) => boolean) {
    for (const m of read) {
      const copied = has(m);
      const p = m.lods.get(m.far), file = this.files.get(`${m.id}|${m.far}`);
      if (!p || !file || this.taken.has(p)) continue;
      this.taken.add(p);
      if (m.proxy === undefined) m.proxy = makeProxy(m, this.rig);
      const maps = mapsOf(p), reading = this.store.adopt(file, maps);
      if (copied) this.away.set(p, true); else void this.store.ready(maps);
      reading.done();
    }
  }

  drawable(p: Piece[]) {
    const away = this.away.get(p);
    if (away === undefined) return true;
    if (away && recovery.now() >= (this.rests.get(p)?.at ?? 0)) {
      this.away.set(p, false);
      void this.store.ready(mapsOf(p)).then((ok) => {
        if (ok) { this.away.delete(p); this.rests.delete(p); return; }
        const n = (this.rests.get(p)?.n ?? 0) + 1;
        this.rests.set(p, { n, at: recovery.now() + waitAfter(n) }); this.away.set(p, true);
      });
    }
    return false;
  }

  undrawn(p: Piece[]) { return this.store.awaits(mapsOf(p)); }
  shed(p: Piece[]) { this.store.drop(mapsOf(p)); }

  private take(m: Model, level: number, p: Piece[]) {
    if (level === m.far) return Promise.resolve(true);
    const maps = mapsOf(p), file = this.files.get(`${m.id}|${level}`);
    if (this.taken.has(p) || !file) return Promise.resolve(true);
    this.taken.add(p);
    const reading = this.store.adopt(file, maps), done = this.store.ready(maps);
    reading.done();
    return done;
  }
}
