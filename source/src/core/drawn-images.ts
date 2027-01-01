import type * as THREE from 'three/webgpu';
import { restImages } from './shared-images.ts';
import { compressTexture } from './slim/compress.ts';

type Any = any;
type Source = THREE.Texture['source'];
type Pixels = { width: number; height: number; close?: () => void };

interface Held { source: Source; files: File[]; readers: number; late: Set<THREE.Texture> | null }
interface File { model: object; held: Held[] }
interface Group { list: THREE.Texture[]; reading: Reading; open: boolean; here: boolean; done: Promise<boolean> }

const away = (s: Source) => typeof (s.data as Pixels | null)?.close !== 'function';

export interface Reading { ready: Promise<void>; done(): void }

export class DrawnImages {
  readonly stats = { groups: 0, late: 0, dropped: 0 };
  private r: Any;
  private held = new WeakMap<Source, Held>();
  private files = new WeakMap<object, File>();
  private waiting = new Map<THREE.Texture, Group>();

  private constructor(r: Any) {
    this.r = r;
    const T = r._textures, update = T.updateTexture;
    T.updateTexture = (t: THREE.Texture, o?: object) => {
      const d = T.get(t);
      if (d.initialized === true && d.version === t.version) return d.generation;
      const h = this.held.get(t.source);
      if (h === undefined) return update.call(T, t, o);
      if (away(h.source)) return this.miss(h, t, d, update, o);
      const made = update.call(T, t, o), g = this.waiting.get(t);
      if (g !== undefined) queueMicrotask(() => this.send(g));
      return made;
    };
  }

  static open(renderer: THREE.WebGPURenderer | null | undefined): DrawnImages | null {
    const r = renderer as Any, b = r?.backend, T = r?._textures;
    if (!b?.isWebGPUBackend || !b.device || typeof T?.updateTexture !== 'function' || typeof T.has !== 'function' || typeof r.initTexture !== 'function') return null;
    return new DrawnImages(r);
  }

  stored(t: THREE.Texture) {
    const T = this.r._textures;
    if (!T.has(t)) return false;
    const d = T.get(t);
    return d.isDefaultTexture === false && d.version === t.version;
  }

  adopt(model: object, textures: Iterable<THREE.Texture>): Reading {
    let file = this.files.get(model);
    if (!file) this.files.set(model, (file = { model, held: [] }));
    const mine: Held[] = [];
    for (const t of textures) {
      let h = this.held.get(t.source);
      if (!h && !t.flipY && !(t as THREE.CompressedTexture).isCompressedTexture && !away(t.source)) this.held.set(t.source, (h = { source: t.source, files: [], readers: 0, late: null }));
      if (!h) continue;
      if (!h.files.includes(file)) { h.files.push(file); file.held.push(h); }
      compressTexture(t, { fixed: true });
      mine.push(h);
    }
    const reading = this.lease(mine);
    this.sync(file).catch(() => {});
    return reading;
  }

  read(textures: Iterable<THREE.Texture>) { return this.lease(this.of(textures)); }

  ready(textures: Iterable<THREE.Texture>): Promise<boolean> {
    const all = [...new Set(textures)], list = all.filter((t) => this.held.has(t.source) && !this.waiting.has(t));
    const others = all.flatMap((t) => this.waiting.get(t)?.done ?? []);
    if (!list.every((t) => this.stored(t))) {
      const g: Group = { list, reading: this.read(list), open: true, here: false, done: Promise.resolve(true) };
      for (const t of list) this.waiting.set(t, g);
      g.done = g.reading.ready.then(() => { g.here = true; this.send(g); return true; }, (err) => {
        console.warn('[images] cannot decode again', err);
        this.close(g);
        return false;
      });
      others.push(g.done);
    }
    return Promise.all(others).then((r) => r.every(Boolean));
  }

  awaits(textures: Iterable<THREE.Texture>) {
    for (const t of textures) if (this.waiting.get(t)?.here) return true;
    return false;
  }

  drop(textures: Iterable<THREE.Texture>) {
    const all = new Set(textures);
    for (const t of all) {
      const g = this.waiting.get(t);
      if (!g?.here || !g.list.every((q) => all.has(q))) continue;
      this.stats.dropped++;
      this.close(g);
    }
  }

  private send(g: Group) {
    if (!g.open || !g.list.some((t) => this.stored(t))) return;
    for (const t of g.list) this.waiting.delete(t);
    g.open = false;
    for (const t of g.list) if (!this.stored(t)) this.upload(t);
    this.stats.groups++;
    g.reading.done();
  }

  private close(g: Group) {
    g.open = false;
    for (const t of g.list) this.waiting.delete(t);
    g.reading.done();
  }

  private upload(t: THREE.Texture) {
    try { this.r.initTexture(t); } catch (err) { console.warn('[images] cannot upload', err); }
    if (!this.stored(t)) this.read([t]);
  }

  private of(textures: Iterable<THREE.Texture>) {
    const out: Held[] = [];
    for (const t of textures) { const h = this.held.get(t.source); if (h) out.push(h); }
    return out;
  }

  private lease(all: Held[]): Reading {
    const list = [...new Set(all)], touch = new Set<File>();
    for (const h of list) if (h.readers++ === 0 || away(h.source)) for (const f of h.files) touch.add(f);
    const ready = Promise.all([...touch].map((f) => this.sync(f))).then(() => {
      if (list.some((h) => away(h.source) && (h.source.data as Pixels).width)) throw new Error('image has no model');
    });
    ready.catch(() => {});
    let open = true;
    return { ready, done: () => {
      if (!open) return;
      open = false;
      const gone = new Set<File>();
      for (const h of list) if (--h.readers === 0) for (const f of h.files) gone.add(f);
      for (const f of gone) this.sync(f).catch(() => {});
    } };
  }

  private sync(f: File) { return restImages(f.model, f.held.filter((h) => h.readers > 0).map((h) => h.source)); }

  private miss(h: Held, t: THREE.Texture, d: Any, update: (t: THREE.Texture, o?: object) => number, o?: object) {
    const T = this.r._textures, x = t as Any, v: number = x.version;
    if (d.initialized === true && d.isDefaultTexture === false) { d.version = v; return d.generation; }
    if (v === 0) return update.call(T, t, o);
    if (d.initialized !== true) { x.version = 0; try { update.call(T, t, o); } finally { x.version = v; } }
    d.version = v;
    this.stats.late++;
    if (!(h.source.data as Pixels).width) return d.generation;
    if (!h.late) {
      const late = (h.late = new Set<THREE.Texture>()), reading = this.lease([h]);
      reading.ready.then(() => {
        for (const q of late) if (T.has(q) && T.get(q).isDefaultTexture === true) { q.needsUpdate = true; this.upload(q); }
      }, (err) => console.warn('[images] cannot decode again', err)).finally(() => { h.late = null; reading.done(); });
    }
    h.late.add(t);
    return d.generation;
  }
}
