import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetEntry, Assets } from '../../core/assets.ts';
import { counted, gathering } from '../../core/indoor-progress.ts';
import { mime, resolveUri } from '../../core/packs.ts';
import { within } from '../../core/together.ts';
import { beginTransfer, endTransfer } from '../../core/progress.ts';
import { FurnitureImages, dropImages, dropPooled, pooledImage } from './slim/carry-images.ts';
import type { Quality } from '../../core/types.ts';
import { readArch, type Arch } from './arch.ts';
import { furnitureAniso, sharpen } from './blur/surfaces-aniso.ts';
import { Matcher, type Ask, type Choice } from './match.ts';
import { Backoff, lane, later } from './retry.ts';
import { slimModel, unslimModel } from './slim/indoors.ts';
import { Spare } from './seamless/floor-spare.ts';
import { ModelPace, decodeFitted, fittedImages } from './seamless/floor-decode.ts';
import { Steady } from './popin/cull-steady.ts';
import { noteVertexAlpha } from './vertex-alpha.ts';
import { fittedTextures } from './ewperf/inmodels-fit.ts';

export interface Part { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; m: THREE.Matrix4 }
interface File3 { path: string; scene: Promise<THREE.Object3D | null>; refs: number; pics: Pic[] }
export interface Lod {
  until: number;
  parts: Part[]; level: number; files: File3[];
  state: 'idle' | 'queued' | 'loading' | 'done' | 'broken';
  fails?: Backoff;
}
export interface Model { c: Choice; lods: Lod[] }
export type Decode = (path: string, edge?: number) => Promise<THREE.Object3D | null>;
export interface Lean { trim(g: object): void; read(root: THREE.Object3D): void }

const RANGE: Record<Quality, [number, number, number, number]> = { low: [5, 14, 40, 40], medium: [8, 20, 70, 80], high: [10, 24, 90, 120], ultra: [16, 40, 140, 300] };
const EDGE = [1024, 512, 256];

type Pic = { width: number; height: number; close?: () => void };
const mats = (m: THREE.Material | THREE.Material[]) => (Array.isArray(m) ? m : [m]);
function meshes(root: THREE.Object3D) {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); });
  return out;
}
function textures(root: THREE.Object3D) {
  const out = new Set<THREE.Texture>();
  for (const q of new Set(meshes(root).flatMap((m) => mats(m.material)))) for (const v of Object.values(q)) if ((v as THREE.Texture | null)?.isTexture) out.add(v as THREE.Texture);
  return [...out];
}
const pictures = (ts: THREE.Texture[]) => [...new Set(ts.map((t) => t.image as Pic | null).filter((p): p is Pic => !!p))];
const weight = (pics: Iterable<Pic>) => { let n = 0; for (const p of pics) n += (p.width || 0) * (p.height || 0); return (n * 5.33) / 1048576; };

async function shrink(root: THREE.Object3D, edge: number) {
  if (typeof createImageBitmap === 'undefined') return;
  const ts = textures(root);
  await Promise.all(pictures(ts).map(async (p) => {
    const k = edge / Math.max(p.width, p.height);
    if (!p.close || !(k < 1) || sharedPics.has(p)) return;
    const small = await createImageBitmap(p as ImageBitmap, { resizeWidth: Math.round(p.width * k), resizeHeight: Math.round(p.height * k), resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).catch(() => null);
    if (!small) return;
    for (const t of ts) if (t.image === p) { t.image = small; t.needsUpdate = true; }
    p.close();
  }));
}

function free(root: THREE.Object3D) {
  unslimModel(root);
  const ts = textures(root);
  for (const t of ts) t.dispose();
  for (const p of pictures(ts)) if (!sharedPics.has(p)) p.close?.();
  releases.get(root)?.();
  for (const m of meshes(root)) { m.geometry.dispose(); for (const q of mats(m.material)) q.dispose(); }
}

export class Library {
  readonly match: Matcher;
  readonly models = new Map<string, Model>();
  readonly arch: Arch[];
  readonly fineCalls: number;
  version = 0;
  readonly chosen = new Map<string, Choice>();
  private loading = new Map<string, Promise<void>>();
  private files = new Map<string, File3>();
  private held = new Set<string>();
  private lent = new Set<Lod>();
  private fine: Lod[] = [];
  private showing = new Set<Lod>();
  private fresh = new Set<Lod>();
  private full = false;
  readonly steady = new Steady({
    fine: () => this.fine, allowance: () => this.range[3],
    free: (l) => !this.showing.has(l) && !this.lent.has(l) && !this.fresh.has(l),
    weigh: (list) => weight(new Set([...list].flatMap((l) => l.files.flatMap((f) => f.pics)))),
    wake: () => { this.version++; },
  });
  private waiting: { m: Model; l: Lod }[] = [];
  private busy = 0;
  private range: [number, number, number, number];
  private decode: Decode;
  private aniso: number;
  private pace: ModelPace | null = null;
  readonly spare: Spare;

  constructor(assets: Assets, quality: Quality, decode?: Decode, lean?: Lean) {
    this.range = RANGE[quality] ?? RANGE.medium; this.fineCalls = this.range[2]; this.aniso = furnitureAniso(quality);
    this.match = new Matcher(assets?.entries?.values() ?? []);
    this.arch = [...(assets?.entries?.values() ?? [])].map(readArch).filter((a): a is Arch => !!a);
    this.spare = new Spare({
      has: (k) => this.models.has(k) || this.broken.has(k) || !this.chosen.has(k), held: (k) => this.held.has(k), load: (k) => this.fetch(k) ?? Promise.resolve(), sweep: () => this.sweep(),
      weight: () => weight(new Set([...this.models].flatMap(([k, m]) => (this.held.has(k) ? [] : m.lods.flatMap((l) => l.files.flatMap((f) => f.pics)))))),
    }, quality);
    if (decode) this.decode = decode;
    else {
      this.decode = modelReader(assets, (this.pace = new ModelPace()), lean);
    }
  }

  private images: FurnitureImages | null = null;
  keepOnGpu(renderer: unknown) { this.images = FurnitureImages.on(renderer, { textures, shared: sharedPics, free }); }
  readable(items: readonly { model?: string }[]) { return this.images?.reads(items, (k) => this.models.get(k)?.lods.flatMap((l) => l.files.map((f) => f.scene)) ?? []); }

  own(spare: boolean) { return [...this.models].filter(([k, m]) => this.held.has(k) !== spare && !m.lods.some((l) => this.lent.has(l))).map(([, m]) => m); }
  dropSpare() { this.spare.clear(); this.sweep(); }

  get resident() { return weight(new Set([...this.files.values()].flatMap((f) => f.pics))); }

  choose(kind: string, src: string, ask: Ask) {
    const c = this.match.choose(kind, src, ask);
    if (c) this.chosen.set(c.key, c);
    return c;
  }

  kitKey(a: Arch) {
    const key = `${a.e.id}|trim`;
    if (!this.chosen.has(key)) this.chosen.set(key, { key, e: a.e, turn: 0, repeat: 1, def: { size: a.size, ghost: true } });
    return key;
  }

  private later: string[] = [];
  private streaming = 0;
  settled: Promise<void> = Promise.resolve();
  private flushed: () => void = () => {};
  readonly broken = new Set<string>();
  private fails = new Map<string, Backoff>();

  forgive() { for (const [k, f] of this.fails) if (f.due) this.broken.delete(k); }

  use(keys: Iterable<string | undefined>, first?: Iterable<string | undefined>, gently = false) {
    const want = this.keys(keys), now = first ? this.keys(first) : want;
    this.held = new Set(want);
    for (const w of this.waiting) w.l.state = 'idle';
    this.waiting = []; this.showing.clear(); this.steady.reset();
    if (want.length) this.spare.pause(); else this.spare.clear();
    this.sweep();
    this.flushed();
    this.settled = new Promise((r) => (this.flushed = r));
    const urgent = new Set(now), mine = (this.later = want.filter((k) => !urgent.has(k) && !this.models.has(k)));
    const ready = this.add(now);
    if (first && !gently) void this.pace?.hurry(ready);
    return ready.then(() => { if (this.later === mine) this.stream(); });
  }
  private sweep() {
    for (const [k, m] of this.models) {
      if (this.held.has(k)) continue;
      const last = m.lods[m.lods.length - 1], keep = this.spare.has(k) || m.lods.some((l) => this.lent.has(l));
      for (const l of m.lods) if (l.state === 'done' && !(keep && l === last)) this.evict(l);
      if (!keep) this.models.delete(k);
    }
    this.fine = this.fine.filter((l) => l.state === 'done');
  }
  private stream() {
    while (this.streaming < 4 && this.later.length) {
      const k = this.later.shift()!;
      this.streaming++;
      lane(this.add([k]), () => { this.streaming--; this.stream(); });
    }
    if (!this.streaming && !this.later.length) this.flushed();
  }

  async add(keys: Iterable<string | undefined>) {
    await Promise.all(this.keys(keys).map((k) => { this.held.add(k); return this.fetch(k); }));
  }
  private fetch(k: string) {
    const c = this.chosen.get(k);
    if (!c || this.models.has(k)) return;
    let p = this.loading.get(k);
    if (!p) this.loading.set(k, (p = this.build(c).catch(() => null).then((m) => {
      this.loading.delete(k);
      if (!m) {
        this.broken.add(k);
        let f = this.fails.get(k);
        if (!f) this.fails.set(k, (f = new Backoff()));
        f.fail();
        return;
      }
      this.fails.delete(k);
      if (this.held.has(k) || this.spare.has(k)) this.models.set(k, m);
      else for (const l of m.lods) this.evict(l);
    })));
    return gathering() ? counted(p, [c.e, c.top].map((e) => e && pathOf(e, levelsOf(c.e).at(-1)!))) : p;
  }
  private keys(keys: Iterable<string | undefined>) { return [...new Set(keys)].filter((k): k is string => !!k); }

  lend(key: string): { m: Model; parts: Part[] } | undefined {
    const m = this.models.get(key), l = m?.lods.find((q) => q.parts.length);
    if (m && !this.held.has(key) && !m.lods.some((q) => this.lent.has(q))) return undefined;
    if (!m || !l) return undefined;
    this.lent.add(l);
    return { m, parts: l.parts };
  }

  show(now: Set<Lod>) {
    this.showing = now; this.fresh.clear(); this.steady.shown();
    if (now.size) this.fine = [...this.fine.filter((l) => !now.has(l)), ...this.fine.filter((l) => now.has(l))];
  }

  refine(m: Model, i: number) {
    const l = m.lods[i];
    if (!l || l.state !== 'idle' || !this.held.has(m.c.key)) return;
    const steady = this.steady.on;
    if (!this.steady.admit(l)) { if (i + 1 < m.lods.length - 1 && m.lods[i + 1].state === 'idle') { this.steady.stand(m.lods[i + 1], l); this.refine(m, i + 1); } return; }
    if (this.full && !steady && this.fine.every((q) => this.showing.has(q) || this.lent.has(q) || this.fresh.has(q))) return;
    l.state = 'queued'; this.waiting.push({ m, l });
    this.pump();
  }
  private pump() {
    while (this.busy < 6 && this.waiting.length) {
      const { m, l } = this.waiting.shift()!;
      this.busy++; l.state = 'loading';
      lane(this.level(m.c, l).catch(() => false).then((ok) => {
        if (!ok) {
          l.state = 'broken';
          later((l.fails ??= new Backoff()).fail(), () => { if (l.state === 'broken') { l.state = 'idle'; this.version++; } });
        }
        else if (this.models.get(m.c.key) !== m || !this.held.has(m.c.key)) { l.state = 'done'; this.evict(l); }
        else { l.state = 'done'; l.fails?.clear(); this.fine.push(l); this.fresh.add(l); this.trim(); }
        this.version++;
      }), () => { this.busy--; this.pump(); });
    }
  }
  private trim() {
    const total = () => weight(new Set(this.fine.flatMap((l) => l.files.flatMap((f) => f.pics))));
    const o = this.steady.order(), cap = o?.cap ?? this.range[3];
    while (total() > cap) {
      const old = o ? o.list.shift() : this.fine.find((l) => !this.showing.has(l) && !this.lent.has(l) && !this.fresh.has(l));
      if (!old) break;
      this.steady.dropped(old, weight(new Set(old.files.flatMap((f) => f.pics))));
      this.evict(old); this.fine = this.fine.filter((l) => l !== old);
    }
    this.full = total() > cap;
  }

  private evict(l: Lod) {
    if (this.lent.has(l)) return;
    for (const f of l.files) this.unhold(f);
    this.fresh.delete(l);
    l.files = []; l.parts = []; l.state = 'idle'; this.full = false;
  }
  private hold(e: AssetEntry, level: number): File3 {
    const path = pathOf(e, level);
    let f = this.files.get(path);
    if (!f) {
      const made = { path, refs: 0, pics: [] as Pic[] } as File3, edge = EDGE[Math.min(level, EDGE.length - 1)];
      made.scene = Promise.resolve().then(() => this.decode(path, edge)).then(async (root) => {
        if (root) { await shrink(root, edge); const ts = textures(root); sharpen(ts, this.aniso); made.pics = this.images ? this.images.take(root, async () => { const r = await this.decode(path, edge); if (r) await shrink(r, edge); return r; }) : pictures(ts); }
        return root;
      }).catch((err) => { console.warn(`asset ${e.id}`, err); return null; });
      this.files.set(path, (f = made));
    }
    f.refs++;
    return f;
  }
  private unhold(f: File3) {
    if (--f.refs > 0) return;
    this.files.delete(f.path);
    void f.scene.then((root) => { if (root) { dropImages(root); free(root); } });
  }

  private async build(c: Choice): Promise<Model | null> {
    const have = levelsOf(c.e);
    const k = c.key.endsWith('|trim') && !(c.def.size[1] > 2.4 && /column|pilaster/.test(String((c.e.extra?.kit as { role?: unknown } | undefined)?.role ?? c.e.id))) ? 0.6 : 1;
    const lods: Lod[] = have.map((level, i) => ({ level, until: i === have.length - 1 ? Infinity : this.range[Math.min(level, 1)] * k, parts: [], files: [], state: 'idle' }));
    while (lods.length) {
      const last = lods[lods.length - 1];
      last.until = Infinity;
      if (await this.level(c, last)) { last.state = 'done'; return { c, lods }; }
      lods.pop();
    }
    return null;
  }
  private async level(c: Choice, l: Lod) {
    const parts: Part[] = [], files: File3[] = [], turn = new THREE.Matrix4().makeRotationY(c.turn);
    const get = (e: AssetEntry) => { const f = this.hold(e, l.level); files.push(f); return f.scene.then(slimModel); };
    try {
      const base = place(c.e, await get(c.e), parts, turn, c.repeat, c.lift ?? 0);
      if (base && (!c.top || place(c.top, await get(c.top), parts, turn, 1, base.y)) && parts.length) { if (this.images) await this.images.ready(c.key, files); l.parts = parts; l.files = files; return true; }
    } catch {   }
    for (const f of files) this.unhold(f);
    return false;
  }
}

interface Shared { pic: Promise<THREE.Texture>; refs: number }
const sharedPics = new WeakSet<object>(), releases = new WeakMap<THREE.Object3D, () => void>();

function modelReader(assets: Pick<Assets, 'fetch'>, pace: ModelPace, lean?: Lean): (path: string, edge?: number) => Promise<THREE.Object3D> {
  const pool = new Map<string, Shared>(), plain = new Map<number, GLTFLoader>();
  const plainFor = (edge: number) => { let l = plain.get(edge); if (!l) plain.set(edge, (l = new GLTFLoader().register(fittedImages(edge)))); return l; };
  const parse = async (l: GLTFLoader, data: ArrayBuffer | object) => { await pace.turn(); return (await pace.charge(() => l.parseAsync(data as ArrayBuffer, ''))).scene; };
  const bytes = async (p: string) => { const r = await assets.fetch(p); if (!r.ok) throw new Error(`${r.status} ${p}`); return r.arrayBuffer(); };
  const image = async (p: string, edge: number) => {
    const fit = await fittedTextures()?.find(p, edge);
    const img = (fit && (await decodeFitted(fit, mime(p), edge).catch(() => null))) || (await decodeFitted(await bytes(p), mime(p), edge));
    const t = new THREE.Texture(img); t.needsUpdate = true;
    return t;
  };
  const read = async (path: string, edge: number, t?: { files: string[]; open: boolean }, uses?: (file: string) => void) => {
    if (path.endsWith('.gltf')) void fittedTextures()?.open();
    const data = await bytes(path);
    if (!path.endsWith('.gltf')) return parse(plainFor(edge), data);
    const g = JSON.parse(new TextDecoder().decode(data)) as { buffers?: { uri?: string }[]; images?: { uri?: string; mimeType?: string }[] };
    lean?.trim(g);
    const outside = (d: { uri?: string }): d is { uri: string; mimeType?: string } => !!d.uri && !d.uri.startsWith('data:');
    const buffers = new Map<number, ArrayBuffer>(), took: string[] = [], files = new Map<number, string>();
    if (t) {
      t.open = false;
      for (const d of (g.buffers ?? []).filter(outside)) t.files.push(resolveUri(path, d.uri));
      for (const d of (g.images ?? []).filter(outside)) { const p = resolveUri(path, d.uri); if (!pool.has(`${edge}|${p}`)) t.files.push(p); }
    }
    const drop = (k: string) => {
      const s = pool.get(k);
      if (!s || --s.refs > 0) return;
      pool.delete(k); dropPooled(s);
      void s.pic.then((t) => { t.dispose(); (t.image as Pic).close?.(); }, () => {});
    };
    const loader = new GLTFLoader().register(fittedImages(edge, buffers));
    loader.register((parser) => {
      const P = parser as unknown as { sourceCache: (Promise<THREE.Texture> | undefined)[]; loadImageSource(i: number, l: unknown): Promise<THREE.Texture> }, orig = P.loadImageSource.bind(P);
      P.loadImageSource = (i, via) => {
        const k = files.get(i);
        if (!k) return orig(i, via);
        const had = P.sourceCache[i];
        if (had) return had.then((t) => t.clone());
        const p = k.slice(k.indexOf('|') + 1), s = pool.get(k)!;
        const made = s.pic.then((t) => { const c = t.clone(); c.userData.mimeType = mime(p); pooledImage(s, t, () => image(p, edge)); return c; });
        P.sourceCache[i] = made;
        return made;
      };
      return { name: 'COMMONS_shared_images' };
    });
    try {
      const got = Promise.all((g.buffers ?? []).map(async (d, i) => { if (outside(d)) { uses?.(resolveUri(path, d.uri)); buffers.set(i, await bytes(resolveUri(path, d.uri))); } }));
      got.catch(() => {});
      (g.images ?? []).forEach((d, i) => {
        if (!outside(d)) return;
        const k = `${edge}|${resolveUri(path, d.uri)}`;
        let s = pool.get(k);
        if (!s) pool.set(k, (s = { refs: 0, pic: image(resolveUri(path, d.uri), edge) }));
        s.refs++; took.push(k); files.set(i, k);
      });
      const [, held] = await Promise.all([got, Promise.all(took.map((k) => pool.get(k)!.pic))]);
      for (const t of held) sharedPics.add(t.image as object);
      const scene = await parse(loader, g);
      if (took.length) releases.set(scene, () => took.splice(0).forEach(drop));
      return scene;
    } catch (err) { took.splice(0).forEach(drop); throw err; }
  };
  const fetchOne = (path: string, edge = Infinity) => {
    const t = path.endsWith('.gltf') ? beginTransfer(path) : undefined;
    const go = (at: string, uses: (file: string) => void) => read(at, edge, t, uses), drop = (o: THREE.Object3D) => releases.get(o)?.();
    return t ? within(path, go, drop).finally(() => endTransfer(path, t)) : within(path, go, drop);
  };
  const coarse = EDGE[EDGE.length - 1];
  return lean ? (path) => fetchOne(path, coarse).then(async (root) => { await shrink(root, coarse); lean.read(root); return root; }) : fetchOne;
}
const pathOf = (e: AssetEntry, level: number) => e.lods?.filter((l) => l.path && l.level <= level).pop()?.path ?? e.path;
function levelsOf(e: AssetEntry) {
  const have = [...new Set((e.lods ?? []).filter((l) => l.path).map((l) => l.level))].sort((a, b) => a - b).slice(0, 3);
  return have.length ? have : [0];
}

function place(e: AssetEntry, root: THREE.Object3D | null, out: Part[], turn: THREE.Matrix4, n: number, lift: number) {
  if (!root) return null;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  if (!(size.x > 0)) return null;
  const want = e.scale?.size_m, k = new THREE.Vector3(1, 1, 1);
  if (want) k.set(want[0] / size.x, size.y > 0.02 ? want[1] / size.y : 1, size.z > 0.02 ? want[2] / size.z : 1);
  const real = size.clone().multiply(k);
  const fix = new THREE.Matrix4().makeScale(k.x, k.y, k.z).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z));
  for (const m of meshes(root)) {
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) continue;
    m.geometry.userData.shared = true; noteVertexAlpha(m);
    for (const q of mats(m.material)) q.userData.weather = false;
    for (let i = 0; i < n; i++) out.push({ geo: m.geometry, mat: m.material, m: turn.clone().multiply(new THREE.Matrix4().makeTranslation((i - (n - 1) / 2) * real.x, lift, 0)).multiply(fix).multiply(m.matrixWorld) });
  }
  return real;
}
