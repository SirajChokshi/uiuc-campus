import type * as THREE from 'three/webgpu';
import { compressStats, shapeOf } from '../../slim/compress.ts';
import { FAITHFUL, bytesOf, type Shape } from '../../slim/compress-gpu.ts';
import { Budget, STEP } from '../../slim/kernel-pace.ts';
import { GpuCoder, at, type Coder, type Judge, type Work } from './tlabel-gpu.ts';


type Any = any;
type Pixels = Uint8Array | Uint8ClampedArray;

export interface Reading {
  mask?: number;
  covered?: boolean;
  gain?: number;
}
export interface SheetOpts extends Reading {
  name: string;
  ownMips?: boolean;
  clear?: boolean;
  restored?: () => void;
}

interface Rect { x: number; y: number; w: number; h: number; judge: Judge; bar: number }
interface Late extends Rect { px: Pixels }

export const OWN = 3;
const GRID = 4 << (OWN - 1);
const QUIET = 2000, PATIENCE = 10000, MOST = 1 << 14, IDLE = 5000;

const stat = () => ({ state: 'plain', saved: 0, entries: 0, late: 0, worst: 99 });
export const labelStats = { saved: 0, entries: 0, late: 0, worst: 99, refused: 0, restored: 0, failed: 0, cpuMs: 0, each: {} as Record<string, ReturnType<typeof stat>> };

export const barFor = (gain = 1) => FAITHFUL + (gain > 1 ? (20 / 2.4) * Math.log10(gain) : 0);

const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const side = (n: number, l: number) => Math.max(1, n >> l);
const blocksIn = (w: number, h: number) => Math.ceil(w / 4) * Math.ceil(h / 4);
export function within(r: { x: number; y: number; w: number; h: number }, g: number, l = 0): [number, number, number, number] {
  const x = Math.floor(r.x / g) * g, y = Math.floor(r.y / g) * g;
  return [x >> l, y >> l, (Math.ceil((r.x + r.w) / g) * g - x) >> l, (Math.ceil((r.y + r.h) / g) * g - y) >> l];
}
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

interface Host {
  r: Any; be: Any; coder: Promise<Coder | null>; budget: Budget; quiet: number;
  line: Promise<void>; all: Map<Any, Sheet>;
  mips(t: Any): void;
  scratch: { tex: Any; w: number; h: number; layers: number; format: string; timer: ReturnType<typeof setTimeout> | null } | null;
}
let host: Host | null = null;

function follow(r: Any, coder: Promise<Coder | null>, quiet: number): Host {
  const be = r.backend, u = be.textureUtils, B = be.bindingUtils, all = new Map<Any, Sheet>();
  const mips = u.generateMipmaps, down = u.destroyTexture, bind = B.createBindings, unbind = B.deleteBindGroupData;
  u.generateMipmaps = (t: Any, e?: Any) => (all.get(t)?.packed ? undefined : mips.call(u, t, e));
  u.destroyTexture = (t: Any, spare?: boolean) => { all.get(t)?.lost(); return down.call(u, t, spare); };
  B.createBindings = (g: Any, ...rest: Any[]) => {
    const out = bind.call(B, g, ...rest);
    if (all.size) for (const b of g.bindings as Any[]) if (b.isSampledTexture === true) all.get(b.texture)?.groups.add(g);
    return out;
  };
  B.deleteBindGroupData = (g: Any) => {
    if (all.size) for (const b of g.bindings as Any[]) if (b.isSampledTexture === true) all.get(b.texture)?.groups.delete(g);
    return unbind.call(B, g);
  };
  return { r, be, coder, budget: new Budget(performance.now(), MOST), quiet, line: Promise.resolve(), all, mips: (t) => mips.call(u, t), scratch: null };
}

export function attachSheets(renderer: unknown, after: Promise<unknown>, make: (dev: Any) => Promise<Coder> = GpuCoder.open, quiet = QUIET) {
  const r = renderer as Any, be = r?.backend;
  if (!be?.isWebGPUBackend || [be.textureUtils?.generateMipmaps, be.textureUtils?.destroyTexture, be.bindingUtils?.createBindings, be.bindingUtils?.deleteBindGroupData].some((f) => typeof f !== 'function')) return;
  host = follow(r, after.then(() => make(be.device)).catch((err) => { labelStats.failed++; console.warn('[tlabel] off:', err); return null; }), quiet);
}

export const sheetRenderer = (): THREE.WebGPURenderer | null => host?.r ?? null;

export function packSheet(t: THREE.Texture, o: SheetOpts): Sheet | null {
  const { width, height } = t.image as { width: number; height: number };
  if (!host || (width | height) % GRID || width * height < 256 * 256) return null;
  const s = new Sheet(host, t, o);
  host.all.set(t, s);
  return s;
}

function scratchFor(H: Host, coder: Coder, w: number, h: number, format: string) {
  let s = H.scratch;
  if (!s || s.w < w || s.h < h || s.format !== format) {
    const same = s?.format === format;
    const W = Math.max(w, same ? s!.w : 0, 512), T = Math.max(h, same ? s!.h : 0, 128);
    s?.tex.destroy();
    if (s?.timer) clearTimeout(s.timer);
    const layers = Math.max(1, Math.min(4, Math.floor((1 << 19) / (W * T))));
    s = H.scratch = { tex: coder.make(W, T, layers, OWN + 1, format, 'tlabel.scratch'), w: W, h: T, layers, format, timer: null };
  }
  if (s.timer) clearTimeout(s.timer);
  const mine = s;
  s.timer = setTimeout(() => { mine.tex.destroy(); if (H.scratch === mine) H.scratch = null; }, IDLE);
  (s.timer as Any).unref?.();
  return s;
}

export class Sheet {
  readonly groups = new Set<Any>();
  private H: Host; private t: Any; private o: SheetOpts; private name: string;
  private state: 'plain' | 'turning' | 'packed' | 'off' = 'plain';
  private stat = stat();
  private coder!: Coder; private shape!: Shape; private format = '';
  private known: Rect[] = []; private owed: Rect[] = [];
  private raw: Any = null; private blocks: Any = null; private tail: Any = null;
  private queue: Late[] = []; private unjudged = new Set<Late[]>();
  private touched = 0; private era = 0; private started = false;

  constructor(H: Host, t: Any, o: SheetOpts) {
    this.H = H; this.t = t; this.o = o; this.name = o.name;
    for (let i = 2; labelStats.each[this.name]; i++) this.name = `${o.name}.${i}`;
    labelStats.each[this.name] = this.stat;
  }

  get packed() { return this.state === 'packed'; }
  private to(s: Sheet['state']) { this.state = this.stat.state = s; }

  write(x: number, y: number, w: number, h: number, px: Pixels, how: Reading = this.o): boolean {
    if (this.state === 'off') return false;
    const r: Rect = { x, y, w, h, judge: { mask: how.mask ?? this.o.mask ?? 15, covered: how.covered ?? this.o.covered ?? false }, bar: barFor(how.gain ?? this.o.gain) };
    if (this.state === 'packed') { this.queue.push({ ...r, px }); return true; }
    this.known = this.known.filter((q) => !overlap(q, r));
    this.known.push(r);
    if (this.state === 'turning') { this.owed = this.owed.filter((q) => !overlap(q, r)); this.owed.push(r); }
    this.touched = performance.now();
    this.start();
    return false;
  }

  start() {
    if (this.started || this.state !== 'plain') return;
    this.started = true;
    void this.soon();
  }

  flush() {
    if (this.state === 'packed') {
      try { this.submit(); } catch (err) { this.fail(err); }
    } else if (!this.o.ownMips) {
      this.t.needsUpdate = true;
      this.H.r.initTexture(this.t);
    }
  }

  lost() {
    this.era++;
    this.release(false);
    this.known = []; this.queue = []; this.unjudged.clear(); this.started = false;
    if (this.state !== 'off') this.to('plain');
  }

  dispose() { this.lost(); this.to('off'); this.H.all.delete(this.t); delete labelStats.each[this.name]; }

  private async soon() {
    const H = this.H, era = this.era, coder = await H.coder;
    if (era !== this.era) return;
    if (!coder) { this.stop(); return; }
    this.coder = coder;
    const t0 = performance.now();
    const busy = () => performance.now() - this.touched < H.quiet || (H.quiet > 0 && compressStats.waiting > 0);
    do await wait(H.quiet); while (era === this.era && busy() && performance.now() - t0 < PATIENCE);
    await (H.line = H.line.then(async () => {
      if (era !== this.era || this.state !== 'plain') return;
      try { await this.turn(era); } catch (err) { labelStats.failed++; console.warn(`[tlabel] ${this.name}:`, err); if (era === this.era && !this.packed) this.stop(); }
    }));
  }

  private stop() { this.release(true); this.to('off'); this.known = []; }

  private release(destroy: boolean) {
    if (destroy) this.blocks?.destroy();
    this.tail?.destroy();
    this.blocks = this.tail = this.raw = null;
    this.owed = [];
    labelStats.saved -= this.stat.saved; this.stat.saved = 0;
  }

  private run(f: (w: Work) => void): Promise<number[]> {
    const t0 = performance.now(), w = this.coder.begin();
    try { f(w); } catch (err) { w.end().catch(() => {}); throw err; }
    const done = w.end();
    labelStats.cpuMs += performance.now() - t0;
    return done;
  }

  private judge(db: number[], list: Rect[], late: boolean) {
    let ok = true;
    db.forEach((d, i) => {
      if (d < list[i].bar) { ok = false; return; }
      this.stat.worst = Math.min(this.stat.worst, d); labelStats.worst = Math.min(labelStats.worst, d);
      if (late) { this.stat.late++; labelStats.late++; } else { this.stat.entries++; labelStats.entries++; }
    });
    return ok;
  }

  private async turn(era: number) {
    const { r, be } = this.H, t = this.t;
    if (!t.version) t.needsUpdate = true;
    r.initTexture(t);
    const data = be.has(t) ? be.get(t) : null, desc = data?.textureDescriptorGPU, s = data?.texture && shapeOf(t, desc);
    if (!s || s.layers !== 1 || s.levels <= OWN || (desc.usage & 16) === 0) { this.stop(); return; }
    this.shape = s; this.format = desc.format; this.raw = data.texture;
    this.blocks = this.coder.make(s.width, s.height, 1, s.levels, s.srgb ? 'bc7-rgba-unorm-srgb' : 'bc7-rgba-unorm', this.name);
    this.to('turning');
    this.owed = [...this.known];
    type Step = { cost: number; r?: Rect; go(w: Work): void };
    const code = (l: number, [x, y, w, h]: number[], q?: Rect): Step => ({ cost: blocksIn(w, h), r: q, go: (k) => k.code(at(this.raw, l, x, y), at(this.blocks, l, x, y), w, h, q?.judge) });
    const whole = (l: number, out: Step[]) => {
      const w = s.width >> l, h = s.height >> l, rows = Math.max(4, Math.floor(MOST / (w / 4)) * 4);
      for (let y = 0; y < h; y += rows) out.push(code(l, [0, y, w, Math.min(rows, h - y)]));
    };
    let steps: Step[] = [];
    for (let l = this.o.clear ? 1 : 0; l < OWN; l++) whole(l, steps);
    for (let first = true; steps.length || this.owed.length; first = false) {
      for (const q of this.owed) {
        steps.push(code(0, within(q, 4), q));
        if (!first) for (let l = 1; l < OWN; l++) steps.push(code(l, within(q, 4 << l, l)));
      }
      this.owed = [];
      for (let i = 0; i < steps.length;) {
        const B = this.H.budget, d = this.H.quiet ? B.delay(performance.now(), MOST) : 0;
        if (d > 0) await wait(Math.max(d, 1));
        if (era !== this.era) return;
        r.initTexture(t);
        const room = Math.max(B.allow(performance.now()), 2048), list: Rect[] = [];
        let n = 0;
        const db = await this.run((w) => {
          for (; i < steps.length && (!n || n + steps[i].cost <= room) && w.fits(8); i++) { steps[i].go(w); n += steps[i].cost; if (steps[i].r) list.push(steps[i].r!); }
        });
        B.spend(n);
        if (era !== this.era) return;
        if (!this.judge(db, list, false)) { labelStats.refused++; this.stop(); return; }
        if (this.H.quiet) await wait(STEP / 4);
      }
      steps = [];
    }
    if (era !== this.era) return;
    r.initTexture(t);
    const tail = { ...s, width: s.width >> OWN, height: s.height >> OWN, levels: s.levels - OWN };
    this.tail = this.coder.make(tail.width, tail.height, 1, tail.levels, this.format, `${this.name}.tail`);
    this.run((w) => {
      for (let l = 0; l < tail.levels; l++) w.copy(at(this.raw, OWN + l), at(this.tail, l), side(tail.width, l), side(tail.height, l));
      this.codeTail(w);
    }).catch((err) => { if (era === this.era && this.packed) this.fail(err); });
    this.known = [];
    this.to('packed');
    this.swap(this.blocks);
    this.raw = null;
    this.stat.saved = bytesOf(s, false) - bytesOf(s, true) - bytesOf(tail, false);
    labelStats.saved += this.stat.saved;
    this.count(-this.stat.saved);
  }

  private codeTail(w: Work) {
    const s = this.shape;
    for (let l = OWN; l < s.levels; l++) w.code(at(this.tail, l - OWN), at(this.blocks, l), side(s.width, l), side(s.height, l));
  }

  private submit() {
    if (!this.queue.length) return;
    const all = this.queue.splice(0);
    this.unjudged.add(all);
    let W = 0, T = 0;
    for (const q of all) { const [, , w, h] = within(q, GRID); W = Math.max(W, w); T = Math.max(T, h); }
    const S = scratchFor(this.H, this.coder, W, T, this.format);
    for (let i = 0; i < all.length;) {
      const part: Late[] = [];
      while (i < all.length && part.length < S.layers) {
        const q = all[i], [x, y, w, h] = within(q, GRID), box = { ...q, x, y, w, h };
        if (part.some((p) => { const [a, b, c, d] = within(p, GRID); return overlap(box, { ...p, x: a, y: b, w: c, h: d }); })) break;
        part.push(q); i++;
      }
      this.unjudged.add(part);
      const last = i === all.length;
      part.forEach((q, n) => { const [x, y] = within(q, GRID); this.coder.write(at(S.tex, 0, q.x - x, q.y - y, n), q.px, q.w, q.h); });
      const done = this.run((k) => {
        part.forEach((q, n) => {
          const [x, y, w, h] = within(q, GRID);
          const lend = (a: number, b: number, c: number, d: number) => { if (c > 0 && d > 0) k.unpack(at(this.blocks, 0, a, b), at(S.tex, 0, a - x, b - y, n), c, d); };
          lend(x, y, w, q.y - y); lend(x, q.y + q.h, w, y + h - q.y - q.h);
          lend(x, q.y, q.x - x, q.h); lend(q.x + q.w, q.y, x + w - q.x - q.w, q.h);
          for (let l = 1; l <= OWN; l++) k.halve(at(S.tex, l, 0, 0, n), w >> l, h >> l);
          for (let l = 0; l < OWN; l++) {
            const [a, b, c, d] = within(q, 4 << l, l);
            k.code(at(S.tex, l, a - (x >> l), b - (y >> l), n), at(this.blocks, l, a, b), c, d, l ? undefined : q.judge);
          }
          const [a, b, c, d] = within(q, 1 << OWN, OWN);
          k.copy(at(S.tex, OWN, a - (x >> OWN), b - (y >> OWN), n), at(this.tail, 0, a, b), c, d);
        });
        if (last) {
          const s = this.shape;
          for (let l = OWN + 1; l < s.levels; l++) k.halve(at(this.tail, l - OWN), side(s.width, l), side(s.height, l));
          this.codeTail(k);
        }
      });
      const era = this.era;
      done.then((db) => {
        if (era !== this.era || !this.packed) return;
        if (this.judge(db, part, true)) this.unjudged.delete(part); else this.restore();
      }, (err) => { if (era === this.era && this.packed) this.fail(err); });
    }
    this.unjudged.delete(all);
  }

  private fail(err: unknown) {
    labelStats.failed++; console.warn(`[tlabel] ${this.name}:`, err);
    if (this.packed) this.restore();
  }

  private restore() {
    const s = this.shape, data = this.H.be.get(this.t), raw = this.H.be.device.createTexture(data.textureDescriptorGPU);
    this.run((w) => w.unpack(at(this.blocks), at(raw), s.width, s.height)).catch(() => {});
    for (const q of [...[...this.unjudged].flat(), ...this.queue]) this.coder.write(at(raw, 0, q.x, q.y), q.px, q.w, q.h);
    this.queue = []; this.unjudged.clear();
    this.count(this.stat.saved);
    this.to('off');
    this.swap(raw);
    this.release(false);
    labelStats.restored++;
    this.H.mips(this.t);
    this.o.restored?.();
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
    for (const g of (r._textures?.has?.(t) && r._textures.get(t).bindGroups) || []) this.groups.add(g);
    for (const g of this.groups) {
      const d = be.has(g) ? be.get(g) : null, list: Any[] = g.bindings;
      if (!d?.layout) { this.groups.delete(g); continue; }
      if (d.groups !== undefined) { d.groups = undefined; d.versions = undefined; }
      if (!list.some((b) => b.isSampledTexture && b.texture === t)) continue;
      if (list.every((b) => !b.isSampledTexture || (b.texture && be.has(b.texture) && (be.get(b.texture).texture || be.get(b.texture).externalTexture)))) d.group = be.bindingUtils.createBindGroup(g, d.layout.layoutGPU);
    }
    from.destroy();
  }
}
