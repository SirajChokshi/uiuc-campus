

import * as THREE from 'three/webgpu';
import { GLTFLoader, type GLTF, type GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import { imageBlob } from '../slim/texpath-files.ts';
import { namedAhead, type EarlyPlan } from './tripload-caps.ts';
import { hurryDecodes, tripPool } from './tripload-decode.ts';
import { tripsOf, type TripFiles, type TripNet } from './tripload-net.ts';


type Any = any;
interface Link { uri?: string }

export interface TripAsk {
  extra?: string[];
  shape?(scene: THREE.Object3D): void;
  begun?(): void;
  material?(m: THREE.Material): void;
  geometry?(g: THREE.BufferGeometry[]): void;
}

export const tripStats = { loads: 0, ahead: 0, failed: 0 };

const asks = new Map<string, TripAsk>();
const byFiles = new WeakMap<object, TripLoad>();
const coming = new WeakMap<object, Map<string, Promise<Blob>>>();

export async function keepDescriptions(library: object | undefined, paths: string[]) {
  const net = tripsOf(library);
  if (net) for (const p of paths) await net.keep(p);
}
export function readAhead(library: object | undefined, path: string, extra: string[] = []) {
  const t = tripsOf(library)?.begin(path, extra, namedAhead(path));
  if (t) tripPool()?.warm();
  return !!t;
}
export const bytesAhead = (library: object | undefined, path: string, file: string) => tripsOf(library)?.of(path)?.bytes(file);
export const allAhead = (library: object | undefined, path: string) => !!tripsOf(library)?.of(path)?.here;
export function dropAhead(library: object | undefined, path: string) {
  const t = tripsOf(library)?.of(path);
  if (t && !t.claimed) t.end();
}

export function askTrip(path: string, ask: TripAsk) {
  asks.set(path, ask);
  queueMicrotask(() => { if (asks.get(path) === ask) asks.delete(path); });
  return () => { if (asks.get(path) === ask) asks.delete(path); };
}

export function claimTrip(library: object | undefined, path: string, files: object, hold: { late: boolean; load: { signal: AbortSignal } } | null): TripLoad | undefined {
  const ask = asks.get(path), net = ask && hold && !hold.late && /\.gltf$/i.test(path) ? tripsOf(library) : undefined;
  if (!ask || !net) return;
  asks.delete(path);
  if (net.of(path)) tripStats.ahead++;
  const got = net.begin(path, ask.extra, namedAhead(path));
  if (!got) return;
  got.claim();
  const t = new TripLoad(library!, net, got, ask, hold!.load.signal);
  byFiles.set(files, t);
  tripStats.loads++;
  return t;
}
export const tripOf = (files: object) => byFiles.get(files);
export const comingImage = (library: object, path: string) => coming.get(library)?.get(path);

const tell = (f: () => void) => { try { f(); } catch (e) { console.warn('[tripload]', e); } };

export class TripLoad {
  plan?: EarlyPlan;
  private library: object; private net: TripNet; private files: TripFiles; private ask: TripAsk; private signal: AbortSignal;
  private calm: () => void;
  private mine: string[] = [];
  private buffers: (Promise<ArrayBuffer> | undefined)[] = [];
  private doc = '';
  private over = false;

  constructor(library: object, net: TripNet, files: TripFiles, ask: TripAsk, signal: AbortSignal) {
    this.library = library; this.net = net; this.files = files; this.ask = ask; this.signal = signal;
    this.calm = hurryDecodes(files.path);
  }

  async text(usual: () => Promise<ArrayBuffer>) { return (this.net.kept(this.files.path) ?? await this.net.keep(this.files.path))?.text ?? new TextDecoder().decode(await usual()); }

  begin(g: Any, text: string, files: Map<string, string>, usual: (p: string) => Promise<ArrayBuffer>, type: (b: ArrayBuffer, p: string) => string) {
    const path = this.files.path, linked = (d: Link) => !!d.uri && !d.uri.startsWith('data:');
    let all = coming.get(this.library);
    if (!all) coming.set(this.library, (all = new Map()));
    const name = (d: Link) => {
      const p = this.net.host.resolve(path, d.uri!);
      let uri = `packed:${p}`;
      for (let n = 1; files.has(uri); n++) uri = `packed${n}:${p}`;
      d.uri = uri; files.set(uri, p);
      return p;
    };
    const named = this.net.named(path, g);
    this.buffers = ((g.buffers ?? []) as Link[]).map((d) => {
      if (!linked(d)) return undefined;
      const p = name(d), b = this.files.read(p, () => usual(p));
      b.catch(() => {});
      return b;
    });
    for (const d of (g.images ?? []) as Link[]) {
      if (!linked(d)) continue;
      const p = name(d);
      if (all.has(p)) continue;
      const b = this.files.read(p, () => usual(p)).then((bytes) => imageBlob(new Uint8Array(bytes), type(bytes, p)));
      b.catch(() => {});
      all.set(p, b); this.mine.push(p);
    }
    const shaped = Promise.all(this.buffers);
    shaped.catch(() => {});
    this.plan = { path, text, named, shaped, lengths: [...named.buffers, ...named.images].map((f) => this.net.entry(f)?.[2] ?? 0) };
    this.doc = JSON.stringify(g);
    this.pending = Promise.all([...this.buffers, ...this.mine.map((p) => all!.get(p))]);
    this.pending.catch(() => {});
  }
  private pending: Promise<unknown> = Promise.resolve();

  static suits(g: Any) { return Array.isArray(g.images) && g.images.length > 0 && g.images.every((d: Any) => d.bufferView === undefined && typeof d.uri === 'string' && d.uri && !d.uri.startsWith('data:')); }

  async parse(loader: GLTFLoader): Promise<GLTF> {
    loader.register((parser) => this.serve(parser));
    const parsed = loader.parseAsync(this.doc, '');
    parsed.catch(() => {});
    await this.pending;
    this.signal.throwIfAborted();
    return parsed;
  }

  private serve(parser: GLTFParser) {
    const P = parser as Any, ask = this.ask, fetchBuffer = P.loadBuffer.bind(P);
    P.loadBuffer = (i: number) => this.buffers[i] ?? fetchBuffer(i);
    if (typeof P.textureLoader?.isImageBitmapLoader !== 'boolean' || !P.textureLoader.isImageBitmapLoader) {
      const via = P.textureLoader, load = via.load.bind(via);
      via.load = (url: string, ok: (t: unknown) => void, mid: unknown, no: (e: unknown) => void) => {
        const m = /^packed\d*:(.*)$/.exec(url), b = m && comingImage(this.library, m[1]);
        if (!b) return load(url, ok, mid, no);
        b.then((blob) => { const real = URL.createObjectURL(blob); this.urls.push(real); load(real, ok, mid, no); }, no);
      };
    }
    const live = () => !this.over && !this.signal.aborted;
    if (ask.geometry) {
      const make = P.loadGeometries.bind(P);
      P.loadGeometries = (prims: unknown) => { const r: Promise<THREE.BufferGeometry[]> = make(prims); r.then((g) => { if (live()) tell(() => ask.geometry!(g)); }, () => {}); return r; };
    }
    if (ask.material) {
      const get = P.getDependency.bind(P), seen = new Set<number>();
      P.getDependency = (type: string, i: number) => {
        const r = get(type, i);
        if (type === 'material' && !seen.has(i)) { seen.add(i); r.then((m: THREE.Material) => { if (live() && m) tell(() => ask.material!(m)); }, () => {}); }
        return r;
      };
    }
    return {
      name: 'COMMONS_tripload',
      beforeRoot: () => { if (ask.begun) tell(ask.begun); if (ask.shape) this.shape(P).then((s) => { if (live()) tell(() => ask.shape!(s)); }, (e) => console.warn('[tripload]', e)); return null; },
    };
  }
  private urls: string[] = [];

  private async shape(P: Any): Promise<THREE.Object3D> {
    await this.plan!.shaped;
    const L = new GLTFLoader();
    L.register((parser) => {
      const Q = parser as Any;
      Q.loadBuffer = (i: number) => P.getDependency('buffer', i);
      Q.loadGeometries = (prims: unknown) => P.loadGeometries(prims);
      Q.loadImageSource = () => Promise.resolve(new THREE.Texture());
      return { name: 'COMMONS_tripload_shape' };
    });
    return (await L.parseAsync(this.doc, '')).scene;
  }

  end(ok: boolean) {
    if (this.over) return;
    this.over = true;
    if (!ok) tripStats.failed++;
    this.calm(); this.files.end();
    const all = coming.get(this.library);
    for (const p of this.mine) all?.delete(p);
    for (const u of this.urls) URL.revokeObjectURL(u);
    this.buffers = []; this.doc = '';
  }
}
