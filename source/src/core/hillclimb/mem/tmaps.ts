


import type * as THREE from 'three/webgpu';
import { compressStats, compressTexture, shapeOf } from '../../slim/compress.ts';
import { FAITHFUL, bytesOf, type Shape } from '../../slim/compress-gpu.ts';
import { GpuCoder, spot, type Batch, type Coder } from './tmaps-gpu.ts';


type Any = any;
type Bytes = Uint8Array | Uint8ClampedArray;
export type Rect = [x: number, y: number, w: number, h: number];

export interface PiecesOpts {
  name: string;
  cells?: readonly Rect[];
  bar?: number;
  mask?: number;
}

export interface Pieces {
  note(x: number, y: number, w: number, h: number, layer?: number): void;
  take(x: number, y: number, w: number, h: number, layer: number, levels: readonly Bytes[]): boolean;
}

interface Piece { x: number; y: number; w: number; h: number; layer: number; levels?: readonly Bytes[] }
interface Stat { state: State; saved: number; pieces: number; late: number; worst: number }
type State = 'plain' | 'turning' | 'packed' | 'off';

export const tmapsStats = { saved: 0, refused: 0, restored: 0, failed: 0, cpuMs: 0, each: {} as Record<string, Stat> };

const CALM = 1 << 14, STEP = 16;

const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const side = (n: number, l: number) => Math.max(1, n >> l);
const cost = (w: number, h: number, levels: number) => { let n = 0; for (let l = 0; l < levels; l++) n += Math.ceil(side(w, l) / 64) * 16 * Math.ceil(side(h, l) / 4); return n; };

export function ownLevels(cells: readonly Rect[], w: number, h: number) {
  let bits = w | h;
  for (const c of cells) for (const v of c) bits |= v;
  let k = 0;
  while (k < 8 && !(bits % (4 << k)) && (4 << k) <= Math.min(w, h)) k++;
  return k;
}

export interface HostOpts { make?: (device: Any) => Promise<Coder>; quiet?: number; ready?: () => boolean; step?: number }

let host: Host | null = null;

export function attachTmaps(renderer: unknown, o: HostOpts = {}) {
  const r = renderer as Any, be = r?.backend, u = be?.textureUtils, B = be?.bindingUtils;
  host = null;
  if (!be?.isWebGPUBackend || !be.device?.features?.has?.('texture-compression-bc') || !r._textures?.has || typeof r.initTexture !== 'function') return false;
  if ([B?.createBindings, B?.createBindGroup, B?.deleteBindGroupData, u?.generateMipmaps, u?.destroyTexture, u?._generateMipmaps].some((f) => typeof f !== 'function')) return false;
  host = new Host(r, o);
  return true;
}

export async function settleTmaps() { await host?.settle(); }

export function pieces(t: THREE.Texture, o: PiecesOpts): Pieces | null { return host?.watch(t, o) ?? null; }

export function packFixed<T extends THREE.Texture>(t: T, mask = 15): T {
  compressTexture(t, { fixed: true, mask });
  return t;
}

class Host {
  readonly r: Any; readonly be: Any; readonly o: HostOpts;
  readonly live = new Map<Any, Packed>();
  hurried = false;
  private coder: Promise<Coder> | null = null;
  private line: Promise<void> = Promise.resolve();

  constructor(r: Any, o: HostOpts) {
    this.r = r; this.be = r.backend; this.o = o;
    const u = this.be.textureUtils, B = this.be.bindingUtils, live = this.live;
    const bind = B.createBindings, unbind = B.deleteBindGroupData, mips = u.generateMipmaps, down = u.destroyTexture;
    B.createBindings = (g: Any, ...rest: Any[]) => {
      const out = bind.call(B, g, ...rest);
      if (live.size) for (const b of g.bindings as Any[]) if (b.isSampledTexture === true) live.get(b.texture)?.groups.add(g);
      return out;
    };
    B.deleteBindGroupData = (g: Any) => { for (const p of live.values()) p.groups.delete(g); return unbind.call(B, g); };
    u.generateMipmaps = (t: Any, e?: Any) => (live.get(t)?.packed ? undefined : mips.call(u, t, e));
    u.destroyTexture = (t: Any, spare?: boolean) => { live.get(t)?.drop(); return down.call(u, t, spare); };
  }

  watch(t: THREE.Texture, o: PiecesOpts) {
    const { width, height } = t.image as { width: number; height: number };
    if ((width | height) & 3 || (o.cells && !ownLevels(o.cells, width, height))) return null;
    const p = new Packed(this, t, o);
    this.live.set(t, p);
    return p;
  }

  open() { return (this.coder ??= this.o.make ? this.o.make(this.be.device) : GpuCoder.open(this.be.device, (tex, enc) => this.be.textureUtils._generateMipmaps(tex, enc))); }

  queue(f: () => Promise<void>) { return (this.line = this.line.then(f)); }

  async settle() {
    this.hurried = true;
    try { await Promise.all([...this.live.values()].map((p) => p.idle())); } finally { this.hurried = false; }
  }
}

class Packed implements Pieces {
  readonly groups = new Set<Any>();
  private H: Host; private t: Any; private o: PiecesOpts; private stat: Stat;
  private known = new Map<string, Piece>();
  private owed: Piece[] = [];
  private unjudged = new Set<Piece>();
  private judging = new Set<Promise<void>>();
  private turning: Promise<void> | null = null;
  private touched = 0;
  private coder!: Coder; private shape!: Shape; private format = '';
  private blocks: Any = null;
  private deep = 0;

  constructor(H: Host, t: THREE.Texture, o: PiecesOpts) {
    this.H = H; this.t = t; this.o = o;
    this.stat = tmapsStats.each[o.name] = { state: 'plain', saved: 0, pieces: 0, late: 0, worst: 99 };
  }

  get packed() { return this.stat.state === 'packed'; }
  private get stopped() { return this.stat.state === 'off'; }
  private get grown() { return !!this.t.generateMipmaps; }
  private to(s: State) { this.stat.state = s; }
  async idle() { await this.turning; await Promise.all(this.judging); }

  private add(p: Piece) {
    const key = `${p.x},${p.y},${p.layer}`;
    if (!this.known.has(key)) this.known.set(key, { x: p.x, y: p.y, w: p.w, h: p.h, layer: p.layer });
  }

  note(x: number, y: number, w: number, h: number, layer = 0) {
    if (this.stat.state === 'off') return;
    const p = { x, y, w, h, layer };
    this.add(p);
    this.touched = performance.now();
    if (this.stat.state === 'turning') this.owed.push(p);
    else this.turning ??= this.soon();
  }

  private async soon() {
    const quiet = this.H.o.quiet ?? 2000;
    let turns = 0;
    const ready = this.H.o.ready ?? (() => compressStats.on && (!compressStats.waiting || ++turns > 15));
    do {
      await wait(this.H.hurried ? 0 : quiet);
      if (this.stat.state === 'off') return;
      if (!this.H.o.ready && compressStats.failed) { this.off(); return; }
    } while (!ready() || (!this.H.hurried && performance.now() - this.touched < quiet));
    await this.H.queue(() => this.turn().catch((err) => { this.fail(err); this.off(); }));
  }

  private fail(err: unknown) { tmapsStats.failed++; console.warn(`[tmaps] ${this.o.name}:`, err); }

  private run(f: (b: Batch) => void) {
    const t0 = performance.now(), b = this.coder.begin();
    f(b);
    const done = b.end();
    tmapsStats.cpuMs += performance.now() - t0;
    return done;
  }

  private judge(list: number[], late: boolean) {
    for (const db of list) {
      if (db < (this.o.bar ?? FAITHFUL)) return false;
      this.stat.worst = Math.min(this.stat.worst, db);
      this.stat.pieces++;
      if (late) this.stat.late++;
    }
    return true;
  }

  private code(b: Batch, src: Any, { x, y, w, h, layer }: Piece) {
    for (let l = 0; l < this.deep; l++) b.code(spot(src, l, layer, x >> l, y >> l), spot(this.blocks, l, layer, x >> l, y >> l), side(w, l), side(h, l), l ? undefined : this.o.mask ?? 15);
  }

  private async catchUp(raw: Any) {
    while (this.owed.length) {
      this.H.r.initTexture(this.t);
      let spent = 0, n = 0;
      while (n < this.owed.length && spent < CALM && n < 16) { const q = this.owed[n++]; spent += cost(q.w, q.h, this.deep); }
      const now = this.owed.splice(0, n);
      const db = await this.run((b) => { for (const q of now) this.code(b, raw, q); });
      if (this.stopped) return false;
      if (!this.judge(db, false)) { tmapsStats.refused++; this.off(); return false; }
      if (!this.H.hurried) await wait(this.H.o.step ?? STEP);
      if (this.stopped) return false;
    }
    return true;
  }

  private async turn() {
    if (this.stopped) return;
    const { r, be } = this.H, t = this.t;
    this.coder = await this.H.open();
    if (this.stopped) return;
    r.initTexture(t);
    const data = be.has(t) ? be.get(t) : null, desc = data?.textureDescriptorGPU, s = data?.texture && shapeOf(t, desc);
    if (!s) { this.off(); return; }
    this.shape = s; this.format = desc.format;
    const raw = data.texture, cells = this.o.cells;
    this.deep = cells ? Math.min(s.levels, ownLevels(cells, s.width, s.height)) : s.levels;
    this.blocks = this.coder.make(s.width, s.height, s.layers, s.levels, s.srgb ? 'bc7-rgba-unorm-srgb' : 'bc7-rgba-unorm', this.o.name);
    this.to('turning');
    this.owed = [...this.known.values()];
    if (!(await this.catchUp(raw))) return;
    if (this.deep < s.levels) {
      await this.run((b) => { for (let l = this.deep; l < s.levels; l++) b.code(spot(raw, l), spot(this.blocks, l), side(s.width, l), side(s.height, l)); });
      if (this.stopped || !(await this.catchUp(raw))) return;
    }
    this.to('packed');
    this.swap(this.blocks);
    this.stat.saved = bytesOf(s, false) - bytesOf(s, true);
    tmapsStats.saved += this.stat.saved;
    this.count(-this.stat.saved);
  }

  take(x: number, y: number, w: number, h: number, layer: number, levels: readonly Bytes[]) {
    if (!this.packed) { this.note(x, y, w, h, layer); return false; }
    const p: Piece = { x, y, w, h, layer, levels };
    this.add(p);
    this.unjudged.add(p);
    try {
      const j: Promise<void> = this.late(p).then((db) => {
        if (!this.packed) return;
        if (!this.judge(db, true)) { this.restore(); return; }
        this.unjudged.delete(p);
      }, (err) => this.lost(err)).finally(() => this.judging.delete(j));
      this.judging.add(j);
    } catch (err) { this.lost(err); }
    return true;
  }

  private lost(err: unknown) { if (!this.packed) return; this.fail(err); this.restore(); }

  private late({ x, y, w, h, layer, levels }: Piece) {
    const d = this.deep, one = this.coder.make(w, h, 1, d, this.format, this.o.name);
    for (let l = 0; l < Math.min(d, levels!.length); l++) this.coder.write(spot(one, l), levels![l], w >> l, h >> l);
    const done = this.run((b) => {
      if (this.grown && d > 1) b.shrink(one);
      for (let l = 0; l < d; l++) b.code(spot(one, l), spot(this.blocks, l, layer, x >> l, y >> l), side(w, l), side(h, l), l ? undefined : this.o.mask ?? 15);
    });
    one.destroy();
    return done;
  }

  private restore() {
    const s = this.shape, data = this.H.be.get(this.t), raw = this.H.be.device.createTexture(data.textureDescriptorGPU);
    const layers = this.o.cells ? [0] : [...this.known.values()].map((p) => p.layer);
    for (let i = 0; i < layers.length; i += 32) {
      this.run((b) => {
        for (const z of layers.slice(i, i + 32)) for (let l = 0; l < (this.grown ? 1 : s.levels); l++) b.unpack(spot(this.blocks, l, z), spot(raw, l, z), side(s.width, l), side(s.height, l));
      }).catch(() => {});
    }
    for (const p of this.unjudged) p.levels!.forEach((px, l) => { if (l < s.levels) this.coder.write(spot(raw, l, p.layer, p.x >> l, p.y >> l), px, p.w >> l, p.h >> l); });
    this.swap(raw);
    this.unsave();
    this.blocks = null;
    tmapsStats.restored++;
    this.off();
    if (this.grown) { data.mipmapLayers?.clear?.(); this.H.be.textureUtils.generateMipmaps(this.t); }
  }

  private unsave() {
    if (!this.stat.saved) return;
    this.count(this.stat.saved);
    tmapsStats.saved -= this.stat.saved; this.stat.saved = 0;
  }

  private off() {
    this.to('off');
    this.blocks?.destroy(); this.blocks = null;
    this.known.clear(); this.unjudged.clear(); this.groups.clear(); this.owed = [];
    this.H.live.delete(this.t);
  }

  drop() {
    if (this.packed) { tmapsStats.saved -= this.stat.saved; this.stat.saved = 0; this.blocks = null; }
    this.off();
  }

  private count(delta: number) {
    const info = this.H.r.info, m = info?.memoryMap?.get(this.t);
    if (!m) return;
    m.size += delta; info.memory.total += delta; info.memory.texturesSize += delta;
  }

  private swap(to: Any) {
    const { be, r } = this.H, t = this.t, data = be.get(t), from = data.texture;
    data.texture = to;
    for (const key in data) if (key.startsWith('view-')) data[key] = undefined;
    for (const g of (r._textures.has(t) && r._textures.get(t).bindGroups) || []) this.groups.add(g);
    for (const g of this.groups) {
      const d = be.has(g) ? be.get(g) : null, list: Any[] = g.bindings;
      if (!d?.layout) { this.groups.delete(g); continue; }
      d.groups = undefined; d.versions = undefined;
      if (!list.some((b) => b.isSampledTexture && b.texture === t)) { this.groups.delete(g); continue; }
      if (list.every((b) => !b.isSampledTexture || (b.texture && be.has(b.texture) && (be.get(b.texture).texture || be.get(b.texture).externalTexture)))) d.group = be.bindingUtils.createBindGroup(g, d.layout.layoutGPU);
    }
    from.destroy();
  }
}
