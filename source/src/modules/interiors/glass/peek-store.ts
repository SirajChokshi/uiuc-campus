
import { STORE_CAP, overCap } from './peek-store-cap.ts';

const LAYOUT = 2;
const PATIENCE = 1500;

const KINDS = { Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array };
type Kind = keyof typeof KINDS;
type View = InstanceType<(typeof KINDS)[Kind]>;
type N = any;

export function packValue(v: unknown) {
  const parts: BlobPart[] = [], spans: [Kind, number, number][] = [];
  let at = 0;
  const walk = (x: N): N => {
    if (x === null || typeof x !== 'object') return x;
    if (ArrayBuffer.isView(x)) {
      const kind = x.constructor.name as Kind;
      if (!KINDS[kind]) throw new Error(`cannot keep ${kind}`);
      const a = x as View, pad = (8 - (at % 8)) % 8;
      if (pad) { parts.push(new Uint8Array(pad)); at += pad; }
      spans.push([kind, at, a.length]); parts.push(a as BlobPart); at += a.byteLength;
      return { $a: spans.length - 1 };
    }
    if (Array.isArray(x)) return x.map(walk);
    if (Object.getPrototypeOf(x) !== Object.prototype) throw new Error('cannot keep this value');
    const o: N = {};
    for (const k of Object.keys(x)) if (x[k] !== undefined) o[k] = walk(x[k]);
    return o;
  };
  const shape = walk(v);
  return { shape, spans, body: new Blob(parts) };
}

export function unpackValue<T>(shape: N, spans: [Kind, number, number][], body: ArrayBuffer): T {
  const walk = (x: N): N => {
    if (x === null || typeof x !== 'object') return x;
    if (Array.isArray(x)) return x.map(walk);
    if (typeof x.$a === 'number') { const [kind, at, n] = spans[x.$a]; return new KINDS[kind](body.slice(at, at + n * KINDS[kind].BYTES_PER_ELEMENT)); }
    const o: N = {};
    for (const k of Object.keys(x)) o[k] = walk(x[k]);
    return o;
  };
  return walk(shape);
}

export function buffersOf(v: N, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (v && typeof v === 'object') {
    if (ArrayBuffer.isView(v)) out.add(v.buffer as ArrayBuffer);
    else for (const k of Object.keys(v)) buffersOf(v[k], out);
  }
  return out;
}

export function stable(v: unknown) {
  return JSON.stringify(v, (_, x) => (x instanceof Map ? { $m: [...x] } : x instanceof Set ? { $s: [...x] } : typeof x === 'number' && !Number.isFinite(x) ? { $n: String(x) } : x));
}
export async function keyOf(v: unknown) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${LAYOUT}|${stable(v)}`)));
  return Array.from(d.subarray(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}

const through = (b: Blob, s: CompressionStream | DecompressionStream) => new Response(b.stream().pipeThrough(s as ReadableWritablePair<Uint8Array, Uint8Array>));

export interface Kept { key: string; bytes: number; used: number; deps: [string, string][] }
export interface Body { shape: N; spans: [Kind, number, number][]; data: Blob }
export interface Shelf {
  get(key: string): Promise<Kept | undefined>;
  body(key: string): Promise<Body | undefined>;
  put(k: Kept, b: Body): Promise<void>;
  touch(k: Kept): Promise<void>;
  drop(key: string): Promise<void>;
  all(): Promise<Kept[]>;
}

const asked = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const ended = (t: IDBTransaction) => new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });

export async function openShelf(db: IDBFactory = indexedDB): Promise<Shelf> {
  const open = db.open('commons-campus-views', 1);
  open.onupgradeneeded = () => { open.result.createObjectStore('kept', { keyPath: 'key' }); open.result.createObjectStore('body'); };
  const d = await asked(open);
  d.onversionchange = () => d.close();
  const both = (f: (k: IDBObjectStore, b: IDBObjectStore) => void) => { const t = d.transaction(['kept', 'body'], 'readwrite'); f(t.objectStore('kept'), t.objectStore('body')); return ended(t); };
  const one = (s: string) => d.transaction(s).objectStore(s);
  return {
    get: (key) => asked(one('kept').get(key)),
    body: (key) => asked(one('body').get(key)),
    put: (k, b) => both((K, B) => { K.put(k); B.put(b, k.key); }),
    touch: (k) => both((K) => { K.put(k); }),
    drop: (key) => both((K, B) => { K.delete(key); B.delete(key); }),
    all: () => asked(one('kept').getAll()),
  };
}

export type Stamps = (paths: string[]) => Promise<(string | undefined)[] | undefined>;

const soon = <T>(p: Promise<T>, ms: number) => new Promise<T | undefined>((ok) => {
  const t = setTimeout(() => ok(undefined), ms);
  p.then((v) => { clearTimeout(t); ok(v); }, () => { clearTimeout(t); ok(undefined); });
});

export class Store {
  private shelf: Promise<Shelf | undefined>;
  private cap: number;
  constructor(open: () => Promise<Shelf>, cap = STORE_CAP) { this.cap = cap; this.shelf = soon(Promise.resolve().then(open), PATIENCE); }

  async find<T>(key: string, stamps: Stamps): Promise<T | undefined> {
    const shelf = await this.shelf;
    if (!shelf) return undefined;
    const k = await soon(shelf.get(key), PATIENCE);
    if (!k) return undefined;
    const now = await stamps(k.deps.map((d) => d[0]));
    if (!now || now.some((s) => s === undefined)) return undefined;
    if (k.deps.some((d, i) => d[1] !== now[i])) { shelf.drop(key).catch(() => {}); return undefined; }
    const got = await soon((async () => {
      const b = await shelf.body(key);
      return b && unpackValue<T>(b.shape, b.spans, await through(b.data, new DecompressionStream('deflate-raw')).arrayBuffer());
    })(), PATIENCE * 2);
    if (got) shelf.touch({ ...k, used: Date.now() }).catch(() => {});
    else shelf.drop(key).catch(() => {});
    return got;
  }

  async keep(key: string, v: unknown, deps: [string, string][]) {
    try {
      const { shape, spans, body } = packValue(v), shelf = await this.shelf;
      if (!shelf) return;
      const data = await through(body, new CompressionStream('deflate-raw')).blob();
      if (data.size > this.cap) return;
      await shelf.put({ key, bytes: data.size, used: Date.now(), deps }, { shape, spans, data });
      for (const old of overCap(await shelf.all(), this.cap)) await shelf.drop(old);
    } catch {   }
  }
}
