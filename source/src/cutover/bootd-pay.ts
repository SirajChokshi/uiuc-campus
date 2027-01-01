



import type { Any } from './api.ts';

export const PIECE = 12_000;
export const AHEAD = 120_000;
export const NARROW = 60_000;
export const RUSH = 300_000;
export const ASIDE = 1500;
export const HEAVY = 100_000;
export const ALONE = 40_000;
const ASKED = ['createRenderPipelineAsync', 'createComputePipelineAsync'];
export const LIGHT = 0.3;

export interface Fit { colors: (string | null)[]; depth?: string; samples: number }
export const fitOf = (d: Any): Fit => ({ colors: Array.from((d.fragment?.targets ?? []) as Any[], (t) => t?.format ?? null), depth: d.depthStencil?.format, samples: d.multisample?.count ?? 1 });

export const bootdOn = (params?: URLSearchParams | null) => (params ?? (typeof location === 'undefined' ? null : new URLSearchParams(location.search)))?.get('bootd') !== '0';

export type Rank = 0 | 1 | 2;
interface Item { pipe: Any; fit: Fit; w: number; rank: Rank; done?: (ms: number, ok: boolean) => void }

export class Payer {
  readonly stats = { paid: 0, k: 0, pieces: 0, ms: 0, failed: 0 };
  joined = false;
  wide: () => boolean = () => true;
  careful = false;
  heavy: ((done: Promise<unknown>) => void) | null = null;
  before: (() => Promise<() => void>) | null = null;
  private clearing = false;
  private cleared: (() => void) | null = null;
  may: (rank: Rank) => boolean = () => true;
  private dev: Any;
  private todo: Item[][] = [[], [], []];
  private seen = new WeakSet<object>();
  private passes = new Map<string, Any>();
  private textures: Any[] = [];
  private waits: { rank: Rank; ok: () => void }[] = [];
  private flying = [0, 0, 0];
  private load = 0;
  private since = 0;
  private chars = 0;
  private soon = false;
  private rush = false;
  private retry: Any = 0;
  private closed = false;

  private asked = 0;
  private asideAt = 0;
  private mine = false;
  private unhook: (() => void)[] = [];

  constructor(dev: Any) {
    this.dev = dev;
    Object.defineProperty(dev, '__bootd', { value: this, configurable: true });

    for (const k of ASKED) {
      const was = dev[k], own = Object.prototype.hasOwnProperty.call(dev, k), self = this;
      if (typeof was !== 'function') continue;
      const hook = function (this: Any, d: Any) {
        const job = was.call(this, d);
        if (!self.mine && !self.closed && job?.then) {
          if (!self.asked++) self.asideAt = performance.now();
          const end = () => { if (!--self.asked) self.kick(); };
          job.then(end, end);
        }
        return job;
      };
      dev[k] = hook;
      this.unhook.push(() => { if (dev[k] === hook) { if (own) dev[k] = was; else delete dev[k]; } });
    }
  }

  ours<T>(f: () => T): T { this.mine = true; try { return f(); } finally { this.mine = false; } }

  get busy() { return this.owes(0); }
  owes(rank: Rank) { return this.flying[rank] > 0 || this.todo[rank].length > 0; }
  get open() { return !this.closed; }

  add(pipe: Any, fit: Fit, w: number, done?: (ms: number, ok: boolean) => void, rank: Rank = 0): boolean {
    if (this.closed || !pipe || typeof pipe !== 'object') return false;
    if (this.seen.has(pipe)) { if (rank) return false; done?.(0, true); return true; }
    if (!fit.depth && !fit.colors.some(Boolean)) return false;
    this.seen.add(pipe);
    this.todo[rank].push({ pipe, fit, w: Math.max(1, w || 0), rank, done });
    this.kick();
    return true;
  }

  has(pipe: Any) { return this.seen.has(pipe); }

  kick() { if (!this.soon) { this.soon = true; queueMicrotask(() => { this.soon = false; this.pump(); }); } }

  idle(rank: Rank = 0): Promise<void> { return this.owes(rank) ? new Promise((ok) => this.waits.push({ rank, ok })) : Promise.resolve(); }
  drain(): Promise<void> { this.rush = true; this.pump(); return this.idle(); }

  drop(rank: Rank, each?: (pipe: Any) => void) {
    let n = 0;
    for (let r = rank; r < 3; r++) for (const i of this.todo[r].splice(0)) { this.seen.delete(i.pipe); each?.(i.pipe); n++; }
    this.settle();
    return n;
  }

  private pass({ colors, depth, samples }: Fit) {
    const key = `${colors}|${depth}|${samples}`;
    let p = this.passes.get(key);
    if (!p) {
      const view = (format: string) => { const t = this.dev.createTexture({ label: 'bootd', size: [1, 1], format, sampleCount: samples, usage: 0x10 }); this.textures.push(t); return t.createView(); };
      p = { label: 'bootd', colorAttachments: colors.map((f) => (f ? { view: view(f), loadOp: 'clear', storeOp: 'discard' } : null)) };
      if (depth) {
        const a: Any = (p.depthStencilAttachment = { view: view(depth) });
        if (depth !== 'stencil8') Object.assign(a, { depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 });
        if (depth.includes('stencil')) Object.assign(a, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
      }
      this.passes.set(key, p);
    }
    return p;
  }

  private next(): Item[] | null {
    if (this.todo[0].length) return this.todo[0];
    if (this.closed) return null;
    for (const r of [1, 2] as Rank[]) {
      if (!this.todo[r].length) continue;
      if (r === 2 && this.flying[0] + this.flying[1] + this.flying[2]) return null;
      if (!this.may(r)) {
        this.retry ||= setTimeout(() => { this.retry = 0; this.pump(); }, 50);
        return null;
      }
      return this.todo[r];
    }
    return null;
  }

  private pump() {
    const most = this.rush ? RUSH : this.wide() ? AHEAD : NARROW;
    if (this.asked && !this.rush && !this.closed && (this.todo[0].length || this.todo[1].length || this.todo[2].length)) {
      const left = this.asideAt + ASIDE - performance.now();
      if (left > 0) { this.retry ||= setTimeout(() => { this.retry = 0; this.pump(); }, left); this.settle(); return; }
    }
    for (let q = this.next(); q; q = this.next()) {
      const flying = this.flying[0] + this.flying[1] + this.flying[2];
      if (flying && (!this.closed || this.careful) && this.load + q[0].w > most) break;
      if (flying && this.careful && (this.load >= ALONE || q[0].w >= ALONE)) break;
      if (this.before && q === this.todo[0] && q[0].w >= HEAVY && !this.cleared) {
        if (!this.clearing) {
          this.clearing = true;
          const go = (end: () => void) => { this.clearing = false; this.cleared = end; this.pump(); if (this.cleared) { this.cleared(); this.cleared = null; } };
          this.before().then(go, () => go(() => {}));
        }
        break;
      }
      const piece = [q.shift()!];
      let w = piece[0].w;
      while (q.length && w + q[0].w <= PIECE) { w += q[0].w; piece.push(q.shift()!); }
      this.send(piece, w);
      if (this.cleared) { this.cleared(); this.cleared = null; }
    }
    this.settle();
  }

  private send(piece: Item[], w: number) {
    const dev = this.dev, t0 = performance.now(), rank = piece[0].rank;
    let done: Promise<unknown>;
    try {
      dev.pushErrorScope('validation');
      try {
        const enc = dev.createCommandEncoder({ label: 'bootd' });
        for (const i of piece) { const p = enc.beginRenderPass(this.pass(i.fit)); p.setPipeline(i.pipe); p.end(); }
        dev.queue.submit([enc.finish()]);
      } finally { dev.popErrorScope().catch(() => null); }
      done = dev.queue.onSubmittedWorkDone();
    } catch { this.stats.failed += piece.length; for (const i of piece) i.done?.(0, false); return; }
    if (!this.load) this.since = t0;
    this.flying[rank]++; this.load += w;
    if (this.heavy && !rank && this.load >= HEAVY) this.heavy(done);
    const end = (ok: boolean) => {
      const now = performance.now(), ms = Math.round(now - Math.max(t0, this.since));
      this.since = now;
      this.flying[rank]--; this.load = this.flying[0] + this.flying[1] + this.flying[2] ? this.load - w : 0;
      if (ok) { this.stats.paid += piece.length; this.stats.pieces++; this.chars += w; this.stats.k = Math.round(this.chars / 1000); this.stats.ms += ms; }
      else this.stats.failed += piece.length;
      for (const i of piece) i.done?.(Math.round((ms * i.w) / w), ok);
      this.pump();
    };
    done.then(() => end(true), () => end(false));
  }

  private settle() {
    if (!this.owes(0)) this.rush = false;
    if (this.waits.length) {
      const due = this.waits.filter((x) => !this.owes(x.rank));
      if (due.length) { this.waits = this.waits.filter((x) => this.owes(x.rank)); for (const x of due) x.ok(); }
    }
    if (!this.load && this.textures.length) { for (const t of this.textures.splice(0)) t.destroy(); this.passes.clear(); }
  }

  close() {
    if (this.closed) return;
    this.drop(1);
    this.closed = true;
    clearTimeout(this.retry); this.retry = 0;
    if (this.dev.__bootd === this) delete this.dev.__bootd;
    for (const f of this.unhook.splice(0)) f();
    this.pump();
  }
}
