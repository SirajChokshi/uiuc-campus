

import type * as THREE from 'three/webgpu';
import type { Model, Part } from '../model.ts';
import { remakeOf, type Remake } from '../skin-pixels.ts';


type Any = any;
type Pixels = { width: number; height: number };

interface Image {
  source: THREE.Texture['source']; textures: THREE.Texture[]; remake: Remake;
  size: Pixels;
  gone: boolean;
  refilling: Set<THREE.Texture> | null;
}

const close = (p: Pixels) => { if ((p as ImageBitmap).close) (p as ImageBitmap).close(); else p.width = p.height = 0; };
const mapsOf = (parts: Part[]) => [...new Set(parts.flatMap(({ skin: s }) => (s ? [s.map, s.orm, s.normal].filter((t): t is THREE.Texture => !!t) : [])))];

export class GlSkins {
  readonly stats = { freed: 0, bytes: 0, late: 0 };
  private r: Any;
  private update: (t: THREE.Texture, o?: object) => number;
  private images = new WeakMap<object, Image>();
  private levels = new WeakMap<Part[], Image[]>();

  private constructor(r: Any) {
    this.r = r;
    const T = r._textures, update = (this.update = T.updateTexture), images = this.images;
    T.updateTexture = (t: THREE.Texture, o?: object) => {
      const d = T.get(t);
      if (d.initialized === true && d.version === t.version) return d.generation;
      const i = images.get(t.source);
      if (i === undefined) return update.call(T, t, o);
      if (i.source.data === i.size) return this.miss(i, t, d, o);
      const made = update.call(T, t, o);
      if (i.textures.every((q) => this.stored(q))) this.letGo(i);
      return made;
    };
  }

  static open(renderer: unknown): GlSkins | null {
    const r = renderer as Any, b = r?.backend, T = r?._textures;
    if (b?.isWebGLBackend !== true || !b.gl || typeof b.has !== 'function' || typeof b.get !== 'function') return null;
    if (typeof T?.updateTexture !== 'function' || typeof T.has !== 'function' || typeof T.get !== 'function') return null;
    return new GlSkins(r);
  }

  adopt(m: Model) {
    const levels = [...new Set(m.lods)], users = new Map<object, number>();
    for (const parts of levels) for (const s of new Set(mapsOf(parts).map((t) => t.source))) users.set(s, (users.get(s) ?? 0) + 1);
    for (const parts of levels) this.take(parts, (s) => users.get(s) === 1);
    const st = m.stream;
    if (st) {
      const load = st.load;
      st.load = () => load().then((parts) => { if (parts?.length) this.take(parts, () => true); return parts; });
    }
  }

  drop(parts: Part[]) {
    const list = this.levels.get(parts);
    if (!list) return;
    for (const i of list) i.gone = true;
    this.levels.delete(parts);
  }

  private take(parts: Part[], alone: (s: object) => boolean) {
    const maps = mapsOf(parts), list: Image[] = [];
    for (const t of maps) {
      const had = this.images.get(t.source);
      if (had) { if (list.includes(had)) had.textures.push(t); continue; }
      const p = t.source.data as Pixels | null, remake = p && remakeOf(p);
      if (!p || !remake || !p.width || !alone(t.source) || maps.some((q) => q.source === t.source && (q.flipY || q.onUpdate))) continue;
      const i: Image = { source: t.source, textures: [t], remake, size: { width: p.width, height: p.height }, gone: false, refilling: null };
      this.images.set(t.source, i);
      list.push(i);
    }
    if (list.length) this.levels.set(parts, list);
  }

  private lost() { return this.r._isDeviceLost === true || !!this.r.backend.gl.isContextLost?.(); }

  private stored(t: THREE.Texture) {
    const T = this.r._textures, b = this.r.backend;
    if (!T.has(t) || !b.has(t)) return false;
    const d = T.get(t);
    return d.isDefaultTexture === false && d.version === t.version && !!b.get(t).textureGPU;
  }

  private letGo(i: Image) {
    if (i.gone || this.lost()) return;
    const p = i.source.data as Pixels;
    i.source.data = i.size;
    close(p);
    this.stats.freed++; this.stats.bytes += i.size.width * i.size.height * 4;
  }

  private miss(i: Image, t: THREE.Texture, d: Any, o?: object) {
    const T = this.r._textures, x = t as Any, v: number = x.version;
    if (d.initialized === true && d.isDefaultTexture === false) { d.version = v; return d.generation; }
    if (v === 0) return this.update.call(T, t, o);
    if (d.initialized !== true) { x.version = 0; try { this.update.call(T, t, o); } finally { x.version = v; } }
    d.version = v;
    this.stats.late++;
    if (i.gone || this.lost()) return d.generation;
    if (!i.refilling) {
      const late = (i.refilling = new Set<THREE.Texture>());
      Promise.resolve().then(() => i.remake()).then((p) => {
        i.source.data = p;
        try {
          if (!i.gone && !this.lost()) for (const q of late) if (T.has(q) && T.get(q).isDefaultTexture === true) { q.needsUpdate = true; this.update.call(T, q); }
        } catch (err) { console.warn('[vehicles] cannot upload a texture', err); } finally { i.source.data = i.size; close(p); }
      }, (err) => console.warn('[vehicles] cannot decode a texture again', err)).finally(() => { i.refilling = null; });
    }
    i.refilling.add(t);
    return d.generation;
  }
}
