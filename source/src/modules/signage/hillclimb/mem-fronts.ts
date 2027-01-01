


import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { FAITHFUL, bytesOf, fidelity } from '../../../core/slim/compress-gpu.ts';
import { Budget } from '../../../core/slim/kernel-pace.ts';
import { GUTTER } from '../kit/fill.ts';
import type { Cell, Cells, Held } from '../kit/pages.ts';
import { CELLS, GpuCoder, ROOM, roomFor, type Coder, type Errors } from './mem-fronts-gpu.ts';


type Any = any;
const T: Any = TSL;

const ROW = 32, DEEP = 24;
const MOST = 1 << 15, BACKLOG = 2;
const REST = 2000;
const SPREAD = 0.25;

const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
export const levelsOf = (w: number, h: number) => Math.log2(Math.min(w, h)) - 1;
const bytes = (size: number, layers: number, levels: number, blocks: boolean) => bytesOf({ width: size, height: size, layers, levels, srgb: false }, blocks);

export function judge(e: Errors, texels: number, glows: boolean) {
  const raw = fidelity(e.raw, texels, 15);
  return glows ? Math.min(raw, fidelity(e.lit, Math.max(e.shining, texels * SPREAD), 7)) : raw;
}

interface Entry {
  held: Owner;
  at: Cell | null;
  state: 'waiting' | 'coding' | 'plain' | 'coded' | 'gone';
  lights: (() => number[])[]; glow: number[] | null; judged: number[] | null;
  slots: number[];
}
type Owner = { cell: Cell; users: number };
type Room = Pick<Cells, 'take' | 'give'>;

export interface BlockOpts { open?: (device: Any) => Promise<Coder>; rest?: number }
let stand: BlockOpts = {};
export const standIn = (o: BlockOpts) => { stand = o; };

const watched = new WeakMap<object, Set<Any>>();
const hooked = new WeakSet<object>();
function watchGroups(B: Any, t: object) {
  const mine = new Set<Any>();
  watched.set(t, mine);
  if (hooked.has(B)) return mine;
  hooked.add(B);
  const bind = B.createBindings, unbind = B.deleteBindGroupData;
  B.createBindings = (g: Any, ...rest: Any[]) => {
    const out = bind.call(B, g, ...rest), list: Any[] = g.bindings;
    for (let i = 0; i < list.length; i++) if (list[i].isSampledTexture === true) watched.get(list[i].texture)?.add(g);
    return out;
  };
  B.deleteBindGroupData = (g: Any) => {
    for (const b of g.bindings as Any[]) if (b.isSampledTexture === true) watched.get(b.texture)?.delete(g);
    return unbind.call(B, g);
  };
  return mine;
}

function adopt(r: Any, t: THREE.DataArrayTexture, make: () => Any) {
  const be = r.backend, u = be.textureUtils, dev = be.device, create = u.createTexture;
  let made: Any = null;
  u.createTexture = function (x: Any, o: Any) {
    if (x !== t) return create.call(this, x, o);
    const own = Object.prototype.hasOwnProperty.call(dev, 'createTexture'), real = dev.createTexture;
    dev.createTexture = () => (made = real.call(dev, make()));
    try { return create.call(this, x, o); } finally { if (own) dev.createTexture = real; else delete dev.createTexture; }
  };
  t.source.dataReady = false;
  t.mipmapsAutoUpdate = false;
  t.needsUpdate = true;
  try { r.initTexture(t); } finally { u.createTexture = create; }
  const data = be.get(t);
  if (!data.texture) return null;
  if (data.texture !== made) { made?.destroy(); data.texture.destroy(); data.texture = made = dev.createTexture(make()); }
  return made;
}

export function keepAsBlocks(r: THREE.WebGPURenderer, t: THREE.DataArrayTexture, white: Cell, room: () => Room, o: BlockOpts = stand): Blocks | undefined {
  const R = r as Any, be = R.backend, dev = be?.device, u = be?.textureUtils, B = be?.bindingUtils;
  const { width: size, depth: layers } = t.image as { width: number; depth: number };
  if (!be?.isWebGPUBackend || !dev?.features?.has?.('texture-compression-bc') || size < 64 || size > 1024 || size & (size - 1)) return;
  if (!o.open && (typeof location === 'undefined' || new URLSearchParams(location.search).has('capture'))) return;
  if ([be.has, u?.createTexture, u?._generateMipmaps, B?.createBindings, B?.createBindGroup, B?.deleteBindGroupData].some((f) => typeof f !== 'function')) return;
  const blocks = adopt(R, t, () => ({ label: t.name, size: [size, size, layers], mipLevelCount: levelsOf(size, size), format: 'bc7-rgba-unorm', usage: 7 }));
  if (!blocks) { t.mipmapsAutoUpdate = true; return; }
  return new Blocks(R, t, blocks, white, room, o);
}

export class Blocks {
  readonly stats = { coded: 0, plain: 0, waiting: 0, layers: 1, most: 1, saved: 0, worst: 99, grown: 0, shrunk: 0, failed: 0, cpuMs: 0 };
  readonly plain: THREE.DataArrayTexture;
  private r: Any; private be: Any; private dev: Any; private t: THREE.DataArrayTexture;
  private size: number; private depth: number; private levels: number; private full: number; private counted: number;
  private blocks: Any; private store: Any;
  private room: () => Room; private rooms: Room[] = [];
  private groups: Set<Any>;
  private cells = new Map<number, Entry>();
  private queue: Entry[] = [];
  private owed = 0;
  private touched = new Set<number>();
  private moving: Promise<void> | null = null;
  private table: THREE.DataTexture | null = null;
  private owner: (Entry | null)[] = [];
  private lo = Infinity; private hi = -1;
  private coder: Coder | null = null;
  private opened: Promise<void>;
  private running: Promise<void> | null = null;
  private budget = new Budget(performance.now(), MOST);
  private hurried = false; private off = false;
  private rest: number; private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(r: Any, t: THREE.DataArrayTexture, blocks: Any, white: Cell, room: () => Room, o: BlockOpts) {
    this.r = r; this.be = r.backend; this.dev = this.be.device; this.t = t; this.blocks = blocks; this.room = room; this.rest = o.rest ?? REST;
    const { width, depth } = t.image as { width: number; depth: number };
    this.size = width; this.depth = depth; this.levels = levelsOf(width, width);
    this.full = this.counted = r.info?.memoryMap?.get(t)?.size ?? bytes(width, depth, Math.log2(width) + 1, false);
    this.whiten(white);
    this.plain = Object.assign(new THREE.DataArrayTexture(new Uint8Array(0), width, width, 1), { name: `${t.name}.plain`, generateMipmaps: true, minFilter: t.minFilter, magFilter: t.magFilter, wrapS: t.wrapS, wrapT: t.wrapT, anisotropy: t.anisotropy }) as THREE.DataArrayTexture;
    this.groups = watchGroups(this.be.bindingUtils, this.plain);
    this.store = adopt(r, this.plain, () => this.shape(1));
    this.plain.onUpdate = () => this.mips();
    this.rooms.push(room());
    this.count();
    this.opened = (o.open ?? GpuCoder.open)(this.dev).then((c) => { this.coder = c; this.pump(); }, (err) => this.fail(err));
  }

  private shape(layers: number) { return { label: this.plain.name, size: [this.size, this.size, layers], mipLevelCount: this.levels, format: 'rgba8unorm', usage: 23 }; }
  private key(layer: number, x: number, y: number) { return (layer * this.size + y) * this.size + x; }

  private whiten(c: Cell) {
    const n = (c.w * c.h) / 16, w = new Uint32Array(n * 4);
    for (let i = 0; i < n; i++) w.set([0xffffffc0, 0xffffffff, 1, 0], i * 4);
    for (let l = 0; l < levelsOf(c.w, c.h); l++) {
      const W = c.w >> l, H = c.h >> l;
      this.dev.queue.writeTexture({ texture: this.blocks, mipLevel: l, origin: [c.x >> l, c.y >> l, c.layer] }, w, { offset: 0, bytesPerRow: W * 4, rowsPerImage: H / 4 }, [W, H, 1]);
    }
  }

  private entry(h: Owner) {
    const c = h.cell, k = this.key(c.layer, c.x, c.y);
    let e = this.cells.get(k);
    if (e?.held.cell === c) { e.held = h; return e; }
    if (e) this.drop(e);
    e = { held: h, at: null, state: 'waiting', lights: [], glow: null, judged: null, slots: [] };
    this.cells.set(k, e);
    return e;
  }

  row(table: THREE.DataTexture, r: number, held: (Held | null)[], m: THREE.MeshStandardMaterial, strength: () => number, tint?: THREE.Color, shades?: ArrayLike<number>) {
    this.table = table;
    for (let k = 0; k < 4; k++) {
      const s = r * 4 + k, was = this.owner[s], h = held[k];
      if (was) { const i = was.slots.indexOf(s); if (i >= 0) was.slots.splice(i, 1); }
      this.owner[s] = null;
      if (!h) continue;
      const e = (this.owner[s] = this.entry(h));
      e.slots.push(s);
      if (k === 3 && (e.state === 'waiting' || e.state === 'coding')) {
        const top = shades ? [0, 0, 0] : [1, 1, 1];
        if (shades) for (let i = 0; i < shades.length; i++) top[i % 3] = Math.max(top[i % 3], shades[i]);
        const g = [m.emissive.r * (tint?.r ?? 1) * top[0], m.emissive.g * (tint?.g ?? 1) * top[1], m.emissive.b * (tint?.b ?? 1) * top[2]];
        e.lights.push(() => { const q = strength(); return g.map((v) => v * q); });
      }
      if (e.at) this.point(e, s);
    }
  }

  private point(e: Entry, s: number) {
    const D = this.table!.image.data as Float32Array, o = (s >> 2) * ROW, k = s & 3, c = e.at ?? e.held.cell;
    D[o + k * 4] = (c.x + GUTTER) / this.size; D[o + k * 4 + 1] = (c.y + GUTTER) / this.size;
    D[o + DEEP + k] = e.at ? -1 - c.layer : c.layer;
    this.lo = Math.min(this.lo, s >> 2); this.hi = Math.max(this.hi, s >> 2);
  }
  private repoint(e: Entry) { for (const s of e.slots) this.point(e, s); }

  private send() {
    if (this.hi < 0) return;
    const t = this.table!, d = this.be.has(t) ? this.be.get(t) : null;
    if (d?.texture && d.version > 0) this.dev.queue.writeTexture({ texture: d.texture, mipLevel: 0, origin: [0, this.lo, 0] }, t.image.data, { offset: this.lo * ROW * 4, bytesPerRow: ROW * 4, rowsPerImage: this.hi - this.lo + 1 }, [ROW / 4, this.hi - this.lo + 1, 1]);
    else t.needsUpdate = true;
    this.lo = Infinity; this.hi = -1;
  }

  readonly put = (px: Uint32Array, c: Cell) => {
    let t0 = performance.now();
    const had = this.cells.get(this.key(c.layer, c.x, c.y)), e = this.entry(had?.held.cell === c ? had.held : { cell: c, users: 1 }), at = (e.at = this.take(c.w, c.h));
    this.stats.cpuMs += performance.now() - t0;
    this.dev.queue.writeTexture({ texture: this.store, mipLevel: 0, origin: [at.x, at.y, at.layer] }, px, { offset: 0, bytesPerRow: c.w * 4, rowsPerImage: c.h }, [c.w, c.h, 1]);
    t0 = performance.now();
    if (!this.touched.size) this.plain.needsUpdate = true;
    this.touched.add(at.layer);
    this.repoint(e); this.send();
    if (this.off) { e.state = 'plain'; this.stats.plain++; } else {
      this.queue.push(e); this.owed += c.w * c.h; this.stats.waiting++;
      this.pump();
    }
    this.stats.cpuMs += performance.now() - t0;
  };

  private mips() {
    if (this.touched.size) this.be.textureUtils._generateMipmaps(this.store, null, this.touched);
    this.touched.clear();
  }

  private take(w: number, h: number): Cell {
    const find = () => {
      for (let i = 0; i < this.rooms.length; i++) { const c = this.rooms[i].take(w, h); if (c) { c.layer = i; return c; } }
    };
    let c = find();
    if (!c) { this.sweep(); c = find(); }
    if (c) return c;
    const n = this.rooms.length;
    const more = this.moving ? n : Math.max(1, n >> 2);
    this.resize(Math.max(n + 1, Math.min(n + more, this.depth)));
    this.stats.grown++;
    return find()!;
  }
  private give(e: Entry) { if (e.at) this.rooms[e.at.layer].give({ ...e.at, layer: 0 }); e.at = null; }

  private drop(e: Entry) {
    const c = e.held.cell;
    this.cells.delete(this.key(c.layer, c.x, c.y));
    if (e.state === 'coded') this.stats.coded--;
    else if (e.state === 'plain') this.stats.plain--;
    else if (e.at) { this.stats.waiting--; if (e.state === 'waiting') this.owed -= c.w * c.h; }
    for (const s of e.slots) this.owner[s] = null;
    e.slots = []; e.lights = []; e.state = 'gone';
    this.give(e);
  }
  private sweep(outside = false) { for (const e of this.cells.values()) if (e.held.users <= 0 || (outside && !e.slots.length)) this.drop(e); }

  private resize(n: number) {
    const to = this.dev.createTexture(this.shape(n)), enc = this.dev.createCommandEncoder({ label: 'signage.blocks' });
    for (let l = 0; l < this.levels; l++) enc.copyTextureToTexture({ texture: this.store, mipLevel: l }, { texture: to, mipLevel: l }, [this.size >> l, this.size >> l, this.rooms.length]);
    this.dev.queue.submit([enc.finish()]);
    const done = () => { if (this.moving === moved) this.moving = null; };
    const moved: Promise<void> = (this.moving = Promise.resolve(this.dev.queue.onSubmittedWorkDone?.()).then(done, done));
    while (this.rooms.length < n) this.rooms.push(this.room());
    this.swap(to);
  }

  private shrink() {
    this.sweep(true);
    const kept = [...this.cells.values()].filter((e) => e.at).sort((a, b) => b.at!.w * b.at!.h - a.at!.w * a.at!.h);
    const area = kept.reduce((s, e) => s + e.at!.w * e.at!.h, 0), least = Math.max(1, Math.ceil(area / (this.size * this.size)));
    if (least >= this.rooms.length) return;
    const rooms: Room[] = [], moves: [Entry, Cell][] = [];
    for (const e of kept) {
      let c: Cell | undefined;
      for (let i = 0; !c; i++) {
        if (i === this.rooms.length - 1) return;
        rooms[i] ??= this.room();
        c = rooms[i].take(e.at!.w, e.at!.h);
        if (c) c.layer = i;
      }
      moves.push([e, c]);
    }
    if (!rooms.length) rooms.push(this.room());
    this.mips();
    const to = this.dev.createTexture(this.shape(rooms.length)), enc = this.dev.createCommandEncoder({ label: 'signage.blocks' });
    for (const [e, c] of moves) {
      const a = e.at!;
      for (let l = 0; l < levelsOf(c.w, c.h); l++) enc.copyTextureToTexture({ texture: this.store, mipLevel: l, origin: [a.x >> l, a.y >> l, a.layer] }, { texture: to, mipLevel: l, origin: [c.x >> l, c.y >> l, c.layer] }, [c.w >> l, c.h >> l, 1]);
      e.at = c; this.repoint(e);
    }
    this.dev.queue.submit([enc.finish()]);
    this.send();
    this.rooms = rooms;
    this.swap(to);
    this.stats.shrunk++;
  }

  private swap(to: Any) {
    const be = this.be, t = this.plain, data = be.get(t), from = this.store, maps = this.r._textures;
    this.store = data.texture = to;
    for (const k in data) if (k.startsWith('view-')) data[k] = undefined;
    for (const g of (maps?.has?.(t) && maps.get(t).bindGroups) || []) this.groups.add(g);
    for (const g of this.groups) {
      const d = be.has(g) ? be.get(g) : null, list: Any[] = g.bindings;
      if (!d?.layout) { this.groups.delete(g); continue; }
      d.groups = undefined; d.versions = undefined;
      if (!list.some((b) => b.isSampledTexture && b.texture === t)) { this.groups.delete(g); continue; }
      if (list.every((b) => !b.isSampledTexture || (b.texture && be.has(b.texture) && (be.get(b.texture).texture || be.get(b.texture).externalTexture)))) d.group = be.bindingUtils.createBindGroup(g, d.layout.layoutGPU);
    }
    from.destroy();
    this.count();
  }

  private count() {
    const n = this.rooms.length;
    this.stats.layers = n; this.stats.most = Math.max(this.stats.most, n);
    const now = bytes(this.size, this.depth, this.levels, true) + bytes(this.size, n, this.levels, false);
    this.stats.saved = this.full - now;
    const info = this.r.info, m = info?.memoryMap?.get(this.t), p = info?.memoryMap?.get(this.plain);
    if (p?.size) { info.memory.total -= p.size; info.memory.texturesSize -= p.size; p.size = 0; }
    if (!m) return;
    const d = now - this.counted;
    m.size += d; info.memory.total += d; info.memory.texturesSize += d;
    this.counted = now;
  }

  async settle() {
    await this.opened;
    this.hurried = true;
    try { while (this.running) await this.running; } finally { this.hurried = false; }
    clearTimeout(this.timer);
    if (!this.running) this.shrink();
  }

  private pump() {
    if (this.running || !this.coder || this.off || !this.queue.length) return;
    clearTimeout(this.timer);
    this.running = this.drain().catch((err) => this.fail(err)).finally(() => {
      this.running = null;
      if (this.queue.length && !this.off) this.pump();
      else if (!this.hurried) this.timer = setTimeout(() => { if (!this.running) this.shrink(); }, this.rest);
    });
  }

  private async drain() {
    await wait(0);
    const B = this.budget, page = this.size * this.size;
    while (this.queue.length) {
      const rush = this.hurried || this.owed > BACKLOG * page;
      if (!rush) { const d = B.delay(performance.now(), MOST); if (d > 0) { await wait(d); continue; } }
      const t0 = performance.now();
      this.mips(); this.sweep(true);
      const room = rush ? ROOM : Math.min(ROOM, Math.max(B.allow(performance.now()), 4096) * 1.5);
      const batch: Entry[] = [];
      let used = 0;
      while (this.queue.length && batch.length < CELLS) {
        const e = this.queue[0], c = e.held.cell;
        if (e.state !== 'waiting') { this.queue.shift(); continue; }
        const need = roomFor(c.w, c.h, levelsOf(c.w, c.h));
        if (batch.length && used + need > room) break;
        this.queue.shift(); used += need; this.owed -= c.w * c.h;
        for (const f of e.lights.splice(0)) { const g = f(); if (Math.max(...g) > 0) e.glow = e.glow ? e.glow.map((v, i) => Math.max(v, g[i])) : g; }
        e.state = 'coding'; e.judged = e.glow;
        batch.push(e);
      }
      if (!batch.length) continue;
      const done = this.coder!.code(this.store, this.blocks, batch.map((e) => ({ from: e.at!, to: e.held.cell, levels: levelsOf(e.held.cell.w, e.held.cell.h), glow: e.judged })));
      B.spend(used);
      this.stats.cpuMs += performance.now() - t0;
      let got: Errors[];
      try { got = await done; } catch (err) { this.queue.unshift(...batch); throw err; }
      const t1 = performance.now();
      batch.forEach((e, i) => this.decide(e, got[i]));
      this.send();
      this.stats.cpuMs += performance.now() - t1;
    }
  }

  private decide(e: Entry, err: Errors) {
    if (e.state === 'gone') return;
    if (e.held.users <= 0) { this.drop(e); return; }
    const c = e.held.cell, n = c.w * c.h;
    if (e.lights.length) { e.state = 'waiting'; this.queue.push(e); this.owed += n; return; }
    this.stats.waiting--;
    const db = judge(err, n, !!e.judged);
    if (db >= FAITHFUL) {
      e.state = 'coded'; this.give(e); this.repoint(e);
      this.stats.coded++; this.stats.worst = Math.min(this.stats.worst, db);
    } else { e.state = 'plain'; this.stats.plain++; }
  }

  private fail(err: unknown) {
    console.warn('[signage] blocks off:', err);
    this.off = true; this.stats.failed++;
    for (const e of this.queue.splice(0)) if (e.state !== 'gone') { e.state = 'plain'; e.lights = []; this.stats.plain++; }
    this.stats.waiting = 0; this.owed = 0;
  }

  sample(tab: Any, q: { at: Any; gx: Any; gy: Any }, layer: Any): Any {
    return T.Fn(() => {
      const at = q.at.toVar(), gx = q.gx.toVar(), gy = q.gy.toVar(), z = T.int(T.round(layer)).toVar(), out = T.vec4().toVar();
      T.If(z.greaterThanEqual(0), () => { out.assign(tab.sample(at).depth(z).grad(gx, gy)); })
        .Else(() => { out.assign(T.texture(this.plain, at).depth(T.int(-1).sub(z)).grad(gx, gy)); });
      return out;
    })().toVar();
  }
}
