
import type * as THREE from 'three/webgpu';
import { decodeAgain } from '../../core/assets.ts';
import { STALLED } from '../../core/recovery.ts';
import { compressTexture } from '../../core/slim/compress.ts';
import { lodge, type Room } from './drive-skins/homes.ts';
import { joinSkins, shareLevel } from './drive-skins/share.ts';
import { EarlySkins } from './hillclimb/mem-skins.ts';
import type { Model, Part } from './model.ts';
import { SteadyParked } from './popin/parked-steady.ts';


type Any = any;
type Pixels = { width: number; height: number };
export type Remake = () => Promise<Pixels>;

const GRACE = 5, SWEEP = 1;

const remakes = new WeakMap<object, Remake>();
export function remadeBy(pixels: object, remake: Remake) { remakes.set(pixels, remake); }
export const remakeOf = (pixels: unknown): Remake | undefined => remakes.get(pixels as object) ?? decodeAgain(pixels);

interface Image {
  source: THREE.Texture['source']; textures: THREE.Texture[]; remake: Remake; level: Level;
  size: Pixels;
  refilling: Set<THREE.Texture> | null;
}
interface Level extends Room { images: Image[]; state: 'ready' | 'away' | 'sent' | 'gone'; wanted: number; waking: boolean; late: boolean; retry: number; woke: number; homes?: Level[] }

const close = (p: Pixels) => { if ((p as ImageBitmap).close) (p as ImageBitmap).close(); else p.width = p.height = 0; };

function letGo(i: Image) {
  const p = i.source.data as Pixels;
  if (p === i.size) return;
  i.source.data = i.size;
  close(p);
}

const mapsOf = (parts: Part[]) => new Set(parts.flatMap(({ skin: s }) => (s ? [s.map, s.orm, s.normal].filter((t): t is THREE.Texture => !!t) : [])));

export class SkinPixels {
  readonly stats = { rested: 0, woken: 0, missed: 0, late: 0 };
  readonly steady = new SteadyParked();
  private r: Any;
  private rests: boolean;
  private levels = new WeakMap<Part[], Level>();
  private idle = new Set<Level>();
  private images = new WeakMap<object, Image>();
  private away = 0;
  private now = 0;
  private swept = 0;
  private early: EarlySkins<Image> | null;

  private constructor(r: Any, rests: boolean) {
    this.r = r; this.rests = rests;
    this.early = rests ? EarlySkins.open<Image>(r, { upload: (t) => this.upload(t), letGo }) : null;
    const T = r._textures, update = T.updateTexture, images = this.images;
    T.updateTexture = (t: THREE.Texture, o?: object) => {
      const d = T.get(t);
      if (d.initialized === true && d.version === t.version) return d.generation;
      const i = images.get(t.source);
      return i !== undefined && i.source.data === i.size ? this.miss(i, t, d, update, o) : update.call(T, t, o);
    };
  }

  static open(renderer: THREE.WebGPURenderer | null | undefined, rests = true): SkinPixels | null {
    const r = renderer as Any, b = r?.backend, T = r?._textures;
    if (!b?.isWebGPUBackend || !b.device || typeof T?.updateTexture !== 'function' || typeof T.has !== 'function' || typeof r.initTexture !== 'function') return null;
    return new SkinPixels(r, rests);
  }

  adopt(m: Model) {
    const levels = [...new Set(m.lods)], users = new Map<object, number>();
    for (const parts of levels) for (const s of new Set([...mapsOf(parts)].map((t) => t.source))) users.set(s, (users.get(s) ?? 0) + 1);
    for (const parts of levels) this.take(parts, parts !== m.lods[2], (s) => users.get(s) === 1);
    const st = m.stream;
    if (st) {
      const load = st.load;
      st.load = () => load().then((parts) => { if (parts?.length) { shareLevel(parts); this.take(parts, true, () => true); } return parts; });
    }
  }

  private take(parts: Part[], rests: boolean, alone: (s: object) => boolean) {
    let maps = [...mapsOf(parts)];
    const l: Level = { images: [], state: 'ready', wanted: this.now, waking: false, late: false, retry: -Infinity, woke: 0 };
    if (rests && joinSkins(parts, maps, (t, spare) => { const i = this.images.get(t.source); return i ? lodge({ now: this.now, rests: this.rests, idle: this.idle, away: (by) => { this.away += by; }, early: this.early }, i, l, spare) : false; }, (t) => !!remakeOf(t.source.data))) maps = [...mapsOf(parts)];
    for (const t of maps) {
      compressTexture(t, { fixed: true });
      const had = this.images.get(t.source);
      if (had?.level.users) continue;
      if (had) { had.textures.push(t); continue; }
      const p = t.source.data as Pixels | null, remake = p && remakeOf(p);
      if (!p || !remake || !p.width || !alone(t.source) || maps.some((q) => q.source === t.source && q.flipY)) continue;
      const i: Image = { source: t.source, textures: [t], remake, level: l, size: { width: p.width, height: p.height }, refilling: null };
      this.images.set(t.source, i);
      l.images.push(i);
    }
    if (!l.images.length && !l.homes) return;
    this.levels.set(parts, l);
    if (rests && this.rests) this.idle.add(l);
    else if (!rests) this.early?.offer(l, this.now, true);
  }

  want(parts: Part[]) {
    const l = this.levels.get(parts);
    if (!l) return;
    if (l.homes) for (const h of l.homes) this.wish(h);
    this.wish(l);
  }

  private wish(l: Level) {
    l.wanted = this.now;
    if (l.state === 'away') this.wake(l);
    else if (l.state === 'ready' && this.early) this.early.offer(l, this.now);
  }

  ready(parts: Part[]) {
    if (!this.away) return true;
    const l = this.levels.get(parts);
    if (l?.homes) { let all = this.here(l); for (const h of l.homes) all = this.here(h) && all; return all; }
    return !l || this.here(l);
  }

  private here(l: Level) {
    if (l.state !== 'away') return true;
    l.wanted = this.now;
    this.wake(l);
    if (!l.late) { l.late = true; this.stats.missed++; }
    return false;
  }

  pick(m: Model, l: number) {
    if (this.away) while (l < 2 && !this.ready(m.lods[l])) l++;
    return this.steady.next(m.lods, l);
  }

  send(parts: Part[]) {
    const l = this.levels.get(parts);
    if (l?.state !== 'ready') return;
    this.settle(l);
  }

  private settle(l: Level) {
    if (l.homes) for (const h of l.homes) if (h.state === 'ready') this.settle(h);
    l.state = 'sent'; this.idle.delete(l);
    this.early?.forget(l);
    for (const i of l.images) if (i.textures.every((t) => this.upload(t))) letGo(i);
  }

  sweep(now: number) {
    this.steady.end();
    this.now = now;
    this.early?.step(now);
    if (now - this.swept < SWEEP && now >= this.swept) return;
    this.swept = now;
    for (const l of this.idle) if (l.state === 'ready' && now - l.wanted > GRACE) {
      if (this.early?.bound(l)) { this.settle(l); continue; }
      this.early?.free(l);
      for (const i of l.images) letGo(i);
      l.state = 'away'; this.away++; this.stats.rested++;
    }
  }

  drop(parts: Part[]) {
    const l = this.levels.get(parts);
    if (!l) return;
    this.levels.delete(parts);
    if (l.homes) for (const h of l.homes) if (--h.users! === 0) this.end(h);
    this.end(l);
  }

  private end(l: Level) {
    if (l.state === 'away') this.away--;
    this.early?.forget(l);
    l.state = 'gone'; this.idle.delete(l);
  }

  private wake(l: Level) {
    if ((l.waking && this.now - l.woke < STALLED) || this.now < l.retry) return false;
    const woke = this.now;
    l.waking = true; l.woke = woke; this.stats.woken++;
    const list = l.images;
    void Promise.allSettled(list.map(async (i) => i.remake())).then((got) => {
      const made = got.flatMap((g) => (g.status === 'fulfilled' ? [g.value] : []));
      if (made.length < got.length && l.woke !== woke) { made.forEach(close); return; }
      l.waking = l.late = false;
      if (l.state !== 'away' || made.length < got.length) {
        made.forEach(close);
        const bad = got.find((g) => g.status === 'rejected');
        if (bad && l.state === 'away') { l.retry = this.now + GRACE; console.warn('[vehicles] cannot decode a texture again', bad.reason); }
        return;
      }
      made.forEach((p, k) => { if (list[k].level === l) list[k].source.data = p; else close(p); });
      l.state = 'ready'; l.wanted = this.now; this.away--;
      this.early?.offer(l, this.now);
    });
    return true;
  }

  private upload(t: THREE.Texture) {
    const T = this.r._textures;
    if (T.has(t) && T.get(t).isDefaultTexture === true) t.needsUpdate = true;
    try { this.r.initTexture(t); } catch (err) { console.warn('[vehicles] cannot upload a texture', err); return false; }
    return T.has(t) && T.get(t).isDefaultTexture === false && T.get(t).version === t.version;
  }

  private miss(i: Image, t: THREE.Texture, d: Any, update: (t: THREE.Texture, o?: object) => number, o?: object) {
    const T = this.r._textures, x = t as Any, v: number = x.version, l = i.level;
    if (d.initialized === true && d.isDefaultTexture === false) { d.version = v; return d.generation; }
    if (v === 0) return update.call(T, t, o);
    if (d.initialized !== true) { x.version = 0; try { update.call(T, t, o); } finally { x.version = v; } }
    d.version = v;
    this.stats.late++;
    if (l.state === 'gone') return d.generation;
    if (!i.refilling) {
      const late = (i.refilling = new Set<THREE.Texture>());
      Promise.resolve().then(() => i.remake()).then((p) => {
        const before = i.source.data;
        i.source.data = p;
        for (const q of late) if (l.state !== 'gone' && T.has(q) && T.get(q).isDefaultTexture === true) this.upload(q);
        i.source.data = before;
        close(p);
      }, (err) => console.warn('[vehicles] cannot decode a texture again', err)).finally(() => { i.refilling = null; });
    }
    i.refilling.add(t);
    return d.generation;
  }
}
