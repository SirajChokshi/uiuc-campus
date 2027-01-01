import type { XZ } from '../../../core/data.ts';
import type { Photo, Photos } from '../phone-os/api.ts';
import { evictions, oldestFirst, UrlCache, type Hold, type Urls } from './library-cache.ts';
import { encodeBlob, type Encode, type Encoded } from './library-encode.ts';
import { isQuota, openShelf, type Body, type Entry, type Shelf, type Size } from './library-store.ts';

type Defaults = { hour: number; at: XZ; place: string };

export interface LibraryOptions {
  open?: () => Promise<Shelf>;
  encode?: Encode;
  urls?: Urls;
  max?: number;
  maxBytes?: number;
  later?: (f: () => void) => void;
  patience?: number;
  hold?: Hold;
}

const MB = 1_000_000;

export interface Extras {
  readonly loaded: boolean;
  peek(id: string, size?: Size): string;
  blob(id: string, size?: Size): Promise<Blob | undefined>;
  onFull(fn: () => void): () => void;
}
export const extrasOf = (p: Photos): Partial<Extras> => p as Photos & Partial<Extras>;

function onPage(): Hold {
  return {
    graceMs: 5000, now: () => performance.now(),
    shown: () => { const s = new Set<string>(); if (typeof document !== 'undefined') for (const i of document.images) if (i.src.startsWith('blob:')) s.add(i.src); return s; },
    later: (f, ms) => { setTimeout(f, ms); },
  };
}

function afterStartup(f: () => void) {
  setTimeout(() => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => f(), { timeout: 4000 });
    else f();
  }, 1500);
}

class Eager extends Promise<void> {
  static get [Symbol.species]() { return Promise; }
  private wake?: () => void;
  constructor(p: Promise<void>, wake: () => void) { super((ok) => { p.then(ok); }); this.wake = wake; }
  override then<A = void, B = never>(a?: ((v: void) => A | PromiseLike<A>) | null, b?: ((e: unknown) => B | PromiseLike<B>) | null): Promise<A | B> {
    this.wake?.();
    return super.then(a, b);
  }
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function clean(p: Partial<Photo>, id: string, d: Defaults): Photo {
  const at = p.at && Number.isFinite(p.at[0]) && Number.isFinite(p.at[1]) ? p.at : d.at;
  const out: { -readonly [K in keyof Photo]: Photo[K] } = {
    id, w: num(p.w, 0), h: num(p.h, 0), taken: num(p.taken, Date.now()), hour: num(p.hour, d.hour),
    at: [at[0], at[1]], place: typeof p.place === 'string' ? p.place : d.place, favorite: !!p.favorite,
  };
  if (p.selfie) out.selfie = true;
  if (Array.isArray(p.tags) && p.tags.length) out.tags = [...new Set(p.tags.filter((t) => typeof t === 'string'))];
  return out;
}
const NOWHERE: Defaults = { hour: 12, at: [0, 0], place: '' };

export class Library implements Photos, Extras {
  readonly max: number;
  readonly maxBytes: number;
  readonly ready: Promise<void>;
  private held = new Map<string, Entry>();
  private loose = new Map<string, Body>();
  private cache: Record<Size, UrlCache>;
  private loading = new Map<string, Promise<string>>();
  private subs = new Set<() => void>();
  private sorted: Photo[] = [];
  private shelf: Shelf | null = null;
  private defaults: () => Defaults;
  private encode: Encode;
  private start: () => void = () => {};
  private queue: Promise<unknown> = Promise.resolve();
  private seq = 0;
  private listed = false;
  private refused = new Set<() => void>();

  constructor(persist: boolean, defaults: () => Defaults, o: LibraryOptions = {}) {
    this.defaults = defaults;
    this.max = o.max ?? 100;
    this.maxBytes = o.maxBytes ?? 24 * MB;
    this.encode = o.encode ?? encodeBlob;
    const hold = o.hold ?? (o.urls ? undefined : onPage());
    this.cache = { thumb: new UrlCache(this.max + 20, 8 * MB, o.urls, hold), full: new UrlCache(16, 6 * MB, o.urls, hold) };
    if (!persist) { this.listed = true; this.ready = Promise.resolve(); return; }
    let begun = false;
    const opened = new Promise<void>((ok) => {
      this.start = () => {
        if (begun) return;
        begun = true;
        const done = () => { this.listed = true; ok(); };
        this.open(o.open ?? (() => openShelf()), o.patience ?? 8000).then(done, done);
      };
    });
    this.ready = new Eager(opened, this.start);
    (o.later ?? afterStartup)(this.start);
  }

  get durable() { return !!this.shelf; }
  get bytes() { let n = 0; for (const e of this.held.values()) n += e.bytes; return n; }
  get cached() { return this.cache.thumb.size + this.cache.full.size; }

  private async open(open: () => Promise<Shelf>, patience: number) {
    const load = (async () => {
      const shelf = await open();
      try { return { shelf, list: await shelf.list() }; } catch (e) { shelf.close(); throw e; }
    })();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((ok) => { timer = setTimeout(() => ok(null), patience); });
    try {
      const got = await Promise.race([load, late]);
      if (got) { this.adopt(got.shelf, got.list); return; }
      console.warn('[phone] photo store is slow; keeping photos in memory for now');
      load.then((g) => this.serial(async () => {
        this.adopt(g.shelf, g.list);
        for (const [id, body] of [...this.loose]) {
          const e = this.held.get(id);
          if (!e) continue;
          try { await g.shelf.put(e, body, []); this.loose.delete(id); } catch { break; }
        }
      }), () => {});
    } catch (e) { console.warn('[phone] photos kept in memory only', e); }
    finally { clearTimeout(timer); }
  }

  private adopt(shelf: Shelf, list: Entry[]) {
    this.shelf = shelf;
    for (const e of list) {
      const id = e?.meta?.id;
      if (typeof id === 'string' && !this.held.has(id)) this.held.set(id, { meta: clean(e.meta, id, NOWHERE), bytes: num(e.bytes, 0) });
    }
    if (list.length) this.emit();
  }

  private serial<T>(f: () => Promise<T>): Promise<T> {
    const r = this.queue.then(f);
    this.queue = r.catch(() => {});
    return r;
  }

  private emit() {
    this.sorted = [...this.held.values()].map((e) => e.meta).sort((a, b) => b.taken - a.taken);
    for (const f of this.subs) try { f(); } catch (e) { console.error('[phone]', e); }
  }

  get loaded() { return this.listed; }
  get list(): readonly Photo[] { if (!this.listed) this.start(); return this.sorted; }
  get(id: string) { if (!this.listed) this.start(); return this.held.get(id)?.meta; }

  peek(id: string, size: Size = 'full') { return this.cache[size === 'thumb' ? 'thumb' : 'full'].get(id) ?? ''; }

  async blob(id: string, size: Size = 'full'): Promise<Blob | undefined> {
    await this.ready;
    const z: Size = size === 'thumb' ? 'thumb' : 'full';
    if (!this.held.has(id)) return undefined;
    try { return this.cache[z].blob(id) ?? this.loose.get(id)?.[z] ?? await this.shelf?.read(id, z); }
    catch (e) { console.warn('[phone] photo not read', e); return undefined; }
  }

  onFull(fn: () => void) { this.refused.add(fn); return () => { this.refused.delete(fn); }; }

  async url(id: string, size: Size = 'full'): Promise<string> {
    await this.ready;
    const z: Size = size === 'thumb' ? 'thumb' : 'full';
    if (!this.held.has(id)) return '';
    const hit = this.cache[z].get(id);
    if (hit) return hit;
    const key = `${z}:${id}`;
    let p = this.loading.get(key);
    if (!p) {
      p = (async () => {
        try {
          const b = this.loose.get(id)?.[z] ?? await this.shelf?.read(id, z);
          return b && this.held.has(id) ? this.cache[z].put(id, b) : '';
        } catch (e) { console.warn('[phone] photo not read', e); return ''; }
      })().finally(() => this.loading.delete(key));
      this.loading.set(key, p);
    }
    return p;
  }

  async add(image: Blob, meta: Partial<Omit<Photo, 'id'>> = {}): Promise<Photo | null> {
    let d = NOWHERE;
    try { d = this.defaults(); } catch (e) { console.warn('[phone] photo place', e); }
    const taken = Date.now();
    await this.ready;
    return this.serial(async () => {
      try {
        const pic = await this.encode(image);
        const id = `p${taken.toString(36)}${(this.seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
        const last = this.sorted[0]?.taken ?? 0;
        const photo = clean({ ...meta, taken: meta.taken ?? Math.max(taken, last + 1), w: pic.w, h: pic.h }, id, d);
        const e: Entry = { meta: photo, bytes: pic.full.size + pic.thumb.size };
        const gone = evictions(this.held.values(), e, this.max, this.maxBytes);
        if (!gone) {
          console.warn('[phone] photo library is full of favourites');
          for (const f of this.refused) try { f(); } catch (err) { console.error('[phone]', err); }
          return null;
        }
        const dropped = await this.keep(e, pic, gone);
        for (const g of dropped) this.forget(g);
        this.held.set(id, e);
        this.cache.thumb.put(id, pic.thumb);
        this.cache.full.put(id, pic.full);
        this.emit();
        return photo;
      } catch (err) { console.warn('[phone] photo not saved', err); return null; }
    });
  }

  private async keep(e: Entry, { full, thumb }: Encoded, gone: string[]): Promise<string[]> {
    const body = { full, thumb }, shelf = this.shelf;
    if (!shelf) { this.loose.set(e.meta.id, body); return gone; }
    let drop = gone;
    for (let round = 0; ; round++) {
      try {
        await shelf.put(e, body, drop);
        return drop;
      } catch (err) {
        const spare = isQuota(err) && round < 3 ? oldestFirst(this.held.values()).filter((o) => !drop.includes(o.meta.id) && !this.loose.has(o.meta.id)) : [];
        if (!spare.length) {
          console.warn('[phone] photo kept for this session only', err);
          this.loose.set(e.meta.id, body);
          if (gone.length) shelf.drop(gone).catch(() => {});
          return gone;
        }
        drop = [...drop, ...spare.slice(0, Math.max(2, Math.ceil(spare.length / 8))).map((o) => o.meta.id)];
      }
    }
  }

  private forget(id: string) {
    this.held.delete(id); this.loose.delete(id);
    this.cache.thumb.drop(id); this.cache.full.drop(id);
  }

  async remove(id: string) {
    await this.ready;
    if (!this.held.has(id)) return;
    const stored = !this.loose.has(id);
    this.forget(id);
    this.emit();
    if (stored && this.shelf) await this.shelf.drop([id]).catch((e) => console.warn('[phone] photo not removed', e));
  }

  favorite(id: string, on: boolean) {
    const e = this.held.get(id);
    if (!e || e.meta.favorite === !!on) return;
    const next = { meta: { ...e.meta, favorite: !!on }, bytes: e.bytes };
    this.held.set(id, next);
    if (this.shelf && !this.loose.has(id)) this.shelf.mark(next).catch((err) => console.warn('[phone] favourite not saved', err));
    this.emit();
  }

  onChange(fn: () => void) { this.subs.add(fn); return () => { this.subs.delete(fn); }; }
}
