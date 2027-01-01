import type * as THREE from 'three/webgpu';
import { sendHeld, uploadsSettled } from '../../held-uploads.ts';
import { compressStats, compressor, shapeOf } from '../../slim/compress.ts';
import { FAITHFUL, bytesOf, type Shape, type Use } from '../../slim/compress-gpu.ts';
import { Budget, STEP } from '../../slim/kernel-pace.ts';
import { GpuCoder, type Batch, type Coder, type Spot } from './ldrevisit-atlas-gpu.ts';


type Any = any;

export type Send = (tex: Any, x: number, y: number, layer: number) => void;
interface Rect { x: number; y: number; w: number; h: number; layer: number }
interface Late extends Rect { send: Send }

export interface AtlasOpts {
  name: string;
  mask?: number;
  covered?: boolean;
}

export const atlasStats = { saved: 0, pieces: 0, late: 0, worst: 99, refused: 0, restored: 0, failed: 0, cpuMs: 0, each: {} as Record<string, { state: string; saved: number; pieces: number; late: number; worst: number }> };

const QUIET = 2000, PATIENCE = 12000;
const MOST = 1 << 15;
const SCRATCH = 1 << 19;

const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const side = (n: number, l: number) => Math.max(1, n >> l);
const blocksIn = (w: number, h: number) => Math.ceil(w / 4) * Math.ceil(h / 4);
const spot = (tex: Any, level = 0, layer = 0, x = 0, y = 0): Spot => ({ tex, level, layer, x, y });
const grown = (r: Rect, g: number) => [Math.floor(r.x / g) * g, Math.floor(r.y / g) * g, Math.ceil((r.x + r.w) / g) * g, Math.ceil((r.y + r.h) / g) * g];

export function ownLevels(w: number, h: number, levels: number) {
  for (let k = 3; k >= 1; k--) if (levels > k && !((w | h) % (4 << k))) return k;
  return 0;
}

export function gaps(rects: number[][], w: number, h: number): number[][] {
  const ys = [...new Set([0, h, ...rects.flatMap((r) => [r[1], r[3]])])].sort((a, b) => a - b), out: number[][] = [];
  const byX = [...rects].sort((a, b) => a[0] - b[0]);
  for (let i = 0; i + 1 < ys.length; i++) {
    const y0 = ys[i], y1 = ys[i + 1];
    let x = 0;
    for (const r of byX) {
      if (r[1] > y0 || r[3] < y1) continue;
      if (r[0] > x) out.push([x, y0, r[0], y1]);
      x = Math.max(x, r[2]);
    }
    if (x < w) out.push([x, y0, w, y1]);
  }
  return out;
}

function crowded(list: Rect[]) {
  const g = list.map((q) => grown(q, 4)).sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length && g[j][0] < g[i][2]; j++) if (g[j][1] < g[i][3] && g[i][1] < g[j][3]) return true;
  return false;
}

interface Host {
  r: Any; be: Any; groups: ReadonlySet<Any>;
  coder: Promise<Coder | null>;
  budget: Budget; hurried: boolean; quiet: number;
  line: Promise<void>;
  all: Map<Any, Atlas>;
  mips(t: Any): void;
}
let host: Host | null = null;

function follow(r: Any, groups: ReadonlySet<Any>, coder: Promise<Coder | null>, quiet: number): Host {
  const be = r.backend, u = be.textureUtils, all = new Map<Any, Atlas>();
  const mips = u.generateMipmaps, down = u.destroyTexture;
  u.generateMipmaps = (t: Any, e?: Any) => (all.get(t)?.packed ? undefined : mips.call(u, t, e));
  u.destroyTexture = (t: Any, spare?: boolean) => { all.get(t)?.lost(); return down.call(u, t, spare); };
  return { r, be, groups, coder, budget: new Budget(performance.now(), MOST), hurried: false, quiet, line: Promise.resolve(), all, mips: (t) => mips.call(u, t) };
}

export function hostAtlases(r: Any, coder: Coder, groups: ReadonlySet<Any> = new Set()) { host = follow(r, groups, Promise.resolve(coder), 0); }

export async function settleAtlases() {
  if (!host) return;
  host.hurried = true;
  try { await Promise.all([...host.all.values()].map((a) => a.settled())); } finally { host.hurried = false; }
}

export function packAtlas(t: THREE.Texture, o: AtlasOpts): Atlas | null {
  if (!host) {
    const c = compressor()?.shared();
    if (!c) return null;
    host = follow(c.r, c.groups, c.ready.then((ok) => (ok ? GpuCoder.open(c.r.backend.device) : null)).catch((err) => { atlasStats.failed++; console.warn('[atlas] off:', err); return null; }), QUIET);
  }
  const a = new Atlas(host, t, o);
  host.all.set(t, a);
  return a;
}

export class Atlas {
  private H: Host; private t: Any; private use: Use; private name: string;
  private state: 'plain' | 'turning' | 'packed' | 'off' = 'plain';
  private stat = { state: 'plain', saved: 0, pieces: 0, late: 0, worst: 99 };
  private coder!: Coder; private shape!: Shape; private format = '';
  private known = new Map<number, Rect>(); private owed = new Set<number>();
  private blocks: Any = null; private raw: Any = null;
  private k = 0;
  private tail: Any = null;
  private scratch: Any = null; private stage: Any = null; private slots = 0; private sw = 0; private sh = 0;
  private queue: Late[] = []; private unjudged: Late[][] = []; private stale = false;
  private touched = 0; private turning: Promise<void>; private judging = new Set<Promise<void>>();
  private era = 0;

  constructor(H: Host, t: Any, o: AtlasOpts) {
    this.H = H; this.t = t; this.name = o.name;
    this.use = { mask: o.mask ?? 15, apart: Infinity, covered: o.covered ?? false };
    for (let i = 2; atlasStats.each[this.name]; i++) this.name = `${o.name}.${i}`;
    atlasStats.each[this.name] = this.stat;
    this.turning = this.soon();
  }

  get packed() { return this.state === 'packed'; }
  private to(s: Atlas['state']) { this.state = this.stat.state = s; }
  private key(x: number, y: number, layer: number) { return layer * 2 ** 32 + y * 65536 + x; }

  saw(x: number, y: number, w: number, h: number, layer = 0) { this.known.set(this.key(x, y, layer), { x, y, w, h, layer }); }

  put(x: number, y: number, w: number, h: number, layer: number, send: Send): boolean {
    if (this.state === 'off') return false;
    if (this.state === 'packed') {
      try { this.take({ x, y, w, h, layer, send }); return true; } catch (err) { this.fail(err); return false; }
    }
    const k = this.key(x, y, layer);
    this.known.set(k, { x, y, w, h, layer });
    this.touched = performance.now();
    if (this.state === 'turning') this.owed.add(k);
    return false;
  }

  flush() {
    if (this.state !== 'packed') return;
    try { this.submit(true); } catch (err) { this.fail(err); }
  }

  async settled() { await this.turning; await Promise.all(this.judging); }

  lost() {
    this.era++;
    this.release(false);
    this.queue = []; this.unjudged = [];
    if (this.state === 'off') return;
    this.to('plain');
    this.turning = this.soon();
  }

  private async soon() {
    const H = this.H, era = this.era, coder = await H.coder;
    if (!coder) { this.to('off'); return; }
    this.coder = coder;
    const t0 = performance.now();
    let turns = 0;
    while (!H.hurried && era === this.era) {
      await wait(H.quiet);
      const now = performance.now();
      if (now - t0 > PATIENCE) break;
      if (now - this.touched >= H.quiet && (!compressStats.waiting || ++turns > 5)) break;
    }
    await uploadsSettled();
    await (H.line = H.line.then(async () => {
      if (era !== this.era || this.state !== 'plain') return;
      try { await this.turn(era); } catch (err) { atlasStats.failed++; console.warn(`[atlas] ${this.name}:`, err); if (era === this.era && !this.packed) this.stop(); }
    }));
  }

  private stop() { this.release(true); this.to('off'); this.known.clear(); }

  private release(destroy: boolean) {
    if (destroy) this.blocks?.destroy();
    this.tail?.destroy(); this.scratch?.destroy(); this.stage?.destroy();
    this.blocks = this.tail = this.scratch = this.stage = this.raw = null;
    this.sw = this.sh = this.slots = 0; this.stale = false; this.owed.clear();
    atlasStats.saved -= this.stat.saved; this.stat.saved = 0;
  }

  private run(f: (b: Batch) => void): Promise<number[]> {
    const t0 = performance.now(), b = this.coder.begin();
    try { f(b); } catch (err) { b.drop(); throw err; }
    const done = b.end();
    atlasStats.cpuMs += performance.now() - t0;
    return done;
  }

  private judge(db: number[], late: boolean) {
    let ok = true;
    for (const d of db) {
      if (d < FAITHFUL) { ok = false; continue; }
      this.stat.worst = Math.min(this.stat.worst, d); atlasStats.worst = Math.min(atlasStats.worst, d);
      if (late) { this.stat.late++; atlasStats.late++; } else { this.stat.pieces++; atlasStats.pieces++; }
    }
    return ok;
  }

  private async turn(era: number) {
    const { r, be } = this.H, t = this.t;
    if (!t.version) t.needsUpdate = true;
    r.initTexture(t);
    const data = be.has(t) ? be.get(t) : null, desc = data?.textureDescriptorGPU, s = data?.texture && shapeOf(t, desc);
    const whole = !!t.isDataArrayTexture;
    this.k = s && !whole ? ownLevels(s.width, s.height, s.levels) : 0;
    if (!s || (!whole && !this.k) || (desc.usage & 16) === 0 || (whole && (s.width & (s.width - 1) || s.height & (s.height - 1)))) { this.stop(); return; }
    this.shape = s; this.format = desc.format; this.raw = data.texture;
    sendHeld(this.raw);
    this.blocks = this.coder.make(s.width, s.height, s.layers, s.levels, s.srgb ? 'bc7-rgba-unorm-srgb' : 'bc7-rgba-unorm', this.name);
    this.to('turning');
    for (const k of this.known.keys()) this.owed.add(k);
    let first = !whole;
    for (;;) {
      r.initTexture(t);
      if (era !== this.era) return;
      if (!first && !this.owed.size) break;
      if (!whole && crowded([...this.known.values()])) { this.stop(); return; }
      const work: ((b: Batch) => number)[] = [], cost: number[] = [];
      const add = (level: number, layer: number, x: number, y: number, w: number, h: number, judged: boolean) => {
        const rows = Math.max(4, Math.floor(MOST / Math.ceil(w / 4)) * 4);
        for (let at = 0; at < h; at += judged ? h : rows) {
          const n = judged ? h : Math.min(rows, h - at);
          work.push((b) => b.code(spot(this.raw, level, layer, x, y + at), spot(this.blocks, level, layer, x, y + at), w, n, this.use, judged));
          cost.push(blocksIn(w, n));
        }
      };
      if (first) for (const [x0, y0, x1, y1] of gaps([...this.known.values()].map((q) => grown(q, 4)), s.width, s.height)) add(0, 0, x0, y0, x1 - x0, y1 - y0, false);
      for (const k of this.owed) {
        const q = this.known.get(k)!;
        if (whole) for (let l = 0; l < s.levels; l++) add(l, q.layer, 0, 0, side(s.width, l), side(s.height, l), !l);
        else {
          const [x0, y0, x1, y1] = grown(q, 4);
          add(0, 0, x0, y0, x1 - x0, y1 - y0, true);
          if (!first) for (let l = 1; l < this.k; l++) { const [a, b, c, d] = grown(q, 4 << l); add(l, 0, a >> l, b >> l, (c - a) >> l, (d - b) >> l, false); }
        }
      }
      if (first) for (let l = 1; l < this.k; l++) add(l, 0, 0, 0, s.width >> l, s.height >> l, false);
      first = false; this.owed.clear();
      for (let i = 0; i < work.length;) {
        const B = this.H.budget;
        if (!this.H.hurried) { const d = B.delay(performance.now(), MOST); if (d > 0) await wait(Math.max(d, 1)); }
        if (era !== this.era) return;
        const room = this.H.hurried ? MOST * 2 : Math.max(B.allow(performance.now()), 1024);
        let n = 0;
        const db = await this.run((b) => { for (let j = 0; i < work.length && j < 200 && (!n || n + cost[i] <= room); i++, j++) n += work[i](b); });
        B.spend(n);
        if (era !== this.era) return;
        if (!this.judge(db, false)) { atlasStats.refused++; this.stop(); return; }
        if (!this.H.hurried) await wait(STEP / 4);
      }
    }
    if (!whole) {
      const k = this.k, w = s.width >> k, h = s.height >> k;
      this.tail = this.coder.make(w, h, 1, s.levels - k, this.format, `${this.name}.tail`);
      const done = this.run((b) => {
        for (let l = k; l < s.levels; l++) b.copy(spot(this.raw, l), spot(this.tail, l - k), side(s.width, l), side(s.height, l));
        this.codeTail(b);
      });
      done.catch((err) => { if (era === this.era && this.packed) this.fail(err); });
    }
    this.to('packed');
    this.swap(this.blocks);
    this.raw = null;
    const kept = whole ? 0 : bytesOf({ ...s, width: s.width >> this.k, height: s.height >> this.k, levels: s.levels - this.k }, false);
    this.stat.saved = bytesOf(s, false) - bytesOf(s, true) - kept;
    atlasStats.saved += this.stat.saved;
    this.count(-this.stat.saved);
  }

  private codeTail(b: Batch) {
    const s = this.shape;
    for (let l = this.k; l < s.levels; l++) b.code(spot(this.tail, l - this.k), spot(this.blocks, l), side(s.width, l), side(s.height, l), this.use, false);
  }

  private window(q: Rect) { return this.k ? grown(q, 4 << (this.k - 1)) : [0, 0, this.shape.width, this.shape.height]; }

  private take(q: Late) {
    const key = this.key(q.x, q.y, q.layer);
    if (!this.known.has(key)) {
      this.known.set(key, { x: q.x, y: q.y, w: q.w, h: q.h, layer: q.layer });
      if (this.k && crowded([...this.known.values()])) throw new Error('pieces share blocks');
    }
    const [x0, y0, x1, y1] = this.window(q);
    let w = x1 - x0, h = y1 - y0;
    if (w > this.sw || h > this.sh) {
      this.submit(false);
      this.scratch?.destroy(); this.stage?.destroy();
      if (this.k) for (const o of this.known.values()) { const [a, b, c, d] = this.window(o); w = Math.max(w, c - a); h = Math.max(h, d - b); }
      this.sw = Math.max(w, this.sw); this.sh = Math.max(h, this.sh);
      this.slots = Math.max(1, Math.min(8, Math.floor(SCRATCH / (this.sw * this.sh * (this.k ? 2 : 1)))));
      this.scratch = this.coder.make(this.sw, this.sh, this.slots, this.k ? this.k + 1 : this.shape.levels, this.format, `${this.name}.scratch`);
      if (this.k) this.stage = this.coder.make(this.sw, this.sh, this.slots, 1, this.format, `${this.name}.stage`);
    } else if (this.queue.length === this.slots) this.submit(false);
    const into = this.k ? this.stage : this.scratch;
    q.send(into, 0, 0, this.queue.length);
    sendHeld(into);
    this.queue.push(q);
  }

  private submit(last: boolean) {
    const list = this.queue, s = this.shape, k = this.k;
    if (!list.length && !(last && this.stale)) return;
    this.queue = [];
    this.unjudged.push(list);
    const done = this.run((b) => {
      list.forEach((q, i) => {
        const S = this.scratch;
        if (!k) {
          for (let l = 1; l < s.levels; l++) b.shrink(S, l, i, 0, 0, side(s.width, l), side(s.height, l));
          for (let l = 0; l < s.levels; l++) b.code(spot(S, l, i), spot(this.blocks, l, q.layer), side(s.width, l), side(s.height, l), this.use, !l);
          return;
        }

        const [x0, y0, x1, y1] = this.window(q), w = x1 - x0, h = y1 - y0;
        if (w !== q.w || h !== q.h) b.unpack(spot(this.blocks, 0, 0, x0, y0), spot(S, 0, i), w, h);
        b.copy(spot(this.stage, 0, i), spot(S, 0, i, q.x - x0, q.y - y0), q.w, q.h);
        for (let l = 1; l <= k; l++) b.shrink(S, l, i, 0, 0, w >> l, h >> l);
        for (let l = 0; l < k; l++) {
          const [a, c, d, e] = grown(q, 4 << l);
          b.code(spot(S, l, i, (a - x0) >> l, (c - y0) >> l), spot(this.blocks, l, 0, a >> l, c >> l), (d - a) >> l, (e - c) >> l, this.use, !l);
        }
        const [a, c, d, e] = grown(q, 1 << k);
        b.copy(spot(S, k, i, (a - x0) >> k, (c - y0) >> k), spot(this.tail, 0, 0, a >> k, c >> k), (d - a) >> k, (e - c) >> k);
        this.stale = true;
      });
      if (last && this.stale) {
        for (let l = k + 1; l < s.levels; l++) b.shrink(this.tail, l - k, 0, 0, 0, side(s.width, l), side(s.height, l));
        this.codeTail(b);
        this.stale = false;
      }
    });
    const era = this.era;
    const p: Promise<void> = done.then((db) => {
      if (era !== this.era || !this.packed) return;
      if (!this.judge(db, true)) { this.restore(); return; }
      this.unjudged.splice(this.unjudged.indexOf(list), 1);
    }, (err) => { if (era === this.era && this.packed) this.fail(err); }).finally(() => this.judging.delete(p));
    this.judging.add(p);
  }

  private fail(err: unknown) {
    atlasStats.failed++; console.warn(`[atlas] ${this.name}:`, err);
    this.restore();
  }

  private restore() {
    const s = this.shape, data = this.H.be.get(this.t), raw = this.H.be.device.createTexture(data.textureDescriptorGPU);
    const layers = this.k ? [0] : [...new Set([...this.known.values()].map((q) => q.layer))];
    for (let i = 0; i < layers.length; i += 64) {
      this.run((b) => { for (const l of layers.slice(i, i + 64)) b.unpack(spot(this.blocks, 0, l), spot(raw, 0, l), s.width, s.height); }).catch(() => {});
    }
    for (const q of [...this.unjudged.flat(), ...this.queue]) q.send(raw, q.x, q.y, q.layer);
    this.queue = []; this.unjudged = [];
    this.count(this.stat.saved);
    this.to('off');
    this.swap(raw);
    this.release(false);
    this.known.clear();
    atlasStats.restored++;
    if (s.levels > 1) { data.mipmapLayers?.clear?.(); this.H.mips(this.t); }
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
    const groups = new Set<Any>((r._textures?.has?.(t) && r._textures.get(t).bindGroups) || []);
    for (const g of this.H.groups) groups.add(g);
    for (const g of groups) {
      const d = be.has(g) ? be.get(g) : null, list: Any[] = g.bindings;
      if (!d?.layout) continue;
      if (d.groups !== undefined) { d.groups = undefined; d.versions = undefined; }
      if (!list.some((b) => b.isSampledTexture && b.texture === t)) continue;
      if (list.every((b) => !b.isSampledTexture || (b.texture && be.has(b.texture) && (be.get(b.texture).texture || be.get(b.texture).externalTexture)))) d.group = be.bindingUtils.createBindGroup(g, d.layout.layoutGPU);
    }
    from.destroy();
  }
}
