





import type { Any } from './api.ts';
import { HeldUploads, chromium } from '../core/held-uploads.ts';
import { fitOf, type Fit } from './bootd-pay.ts';

export const PIECE = 60_000;
export const LEAST = 30_000;
export const BIG = 150_000;
export const FREE = 300_000;
export const RECOVER = 150;
export const HOLD = 2500, PATIENCE = 8000;
export const STUCK = 10_000;
export const DRAIN = 20_000;
export const SPAN = 60_000;

export const guardOn = (params?: URLSearchParams | null) => {
  const p = params ?? (typeof location === 'undefined' ? null : new URLSearchParams(location.search));
  return p?.get('guard') !== '0' && new URLSearchParams(p?.get('eng') ?? '').get('guard') !== '0';
};

const APART = 250;

interface Item { pipe: Any; fit: Fit; w: number; ok: () => void; timer?: Any; gone?: boolean; sent?: boolean }
const ours = (d: Any) => typeof d?.label === 'string' && d.label.startsWith('renderPipeline_');

export class Guard {
  readonly stats = { paid: 0, k: 0, ms: 0, worst: 0, early: 0, gaveUp: 0, drainMs: 0, aside: 0 };
  limits = { hold: HOLD, patience: PATIENCE, stuck: STUCK, span: SPAN, drain: DRAIN, free: FREE };
  private passed = 0;
  private passedAt = 0;
  private dev: Any;
  private size = new WeakMap<object, number>();
  private print = new WeakMap<object, string>();
  private known = new Set<string>();
  private todo: Item[] = [];
  private flying = 0;
  private chars = 0;
  private passes = new Map<string, Any>();
  private textures: Any[] = [];
  private freed = -Infinity;
  private idle: (() => void)[] = [];
  private mine = false;
  private covering = false;
  private drawing = false;
  private until = Infinity;
  private off = false;
  private soon = false;

  constructor(dev: Any) {
    this.dev = dev;
    const self = this, make = dev.createShaderModule, ask = dev.createRenderPipelineAsync;
    dev.createShaderModule = function (this: Any, d: Any) {
      const m = make.call(this, d);
      if (m && !self.off && typeof d?.code === 'string' && /^(vertex|fragment)/.test(d.label ?? '')) {
        const c: string = d.code;
        let h = 0x811c9dc5;
        for (let i = 0; i < c.length; i += 13) h = Math.imul(h ^ c.charCodeAt(i), 0x01000193);
        self.size.set(m, c.length); self.print.set(m, `${h >>> 0}.${c.length}`);
      }
      return m;
    };
    dev.createRenderPipelineAsync = function (this: Any, d: Any) {
      const job = ask.call(this, d);
      if (!self.mine || self.off || !ours(d) || !job?.then) return job;
      const v = d.vertex?.module, f = d.fragment?.module;
      const w = (self.size.get(v) ?? 0) + (self.size.get(f) ?? 0);
      if (!w || (!self.covering && w < LEAST)) return job;
      let fit: Fit;
      try { fit = fitOf(d); } catch { return job; }
      if (!fit.depth && !fit.colors.some(Boolean)) return job;
      const key = `${self.print.get(v)}/${self.print.get(f)}/${fit.colors}`;
      if (self.known.has(key)) return job;
      self.known.add(key);
      return job.then((pipe: Any) => (pipe && typeof pipe === 'object' && !self.admits(w) ? self.pay(pipe, fit, w).then(() => pipe) : pipe));
    };
    dev.lost?.then?.(() => this.giveUp());
  }

  join(pipes: Any) {
    const P = pipes?.r?._pipelines;
    if (!pipes?.ok || typeof pipes.warm !== 'function' || typeof P?._getRenderPipeline !== 'function') return false;
    const self = this, get = P._getRenderPipeline, warm = pipes.warm;
    P._getRenderPipeline = function (this: Any, ro: Any, vs: Any, fs: Any, key: Any, promises: Any) {

      const ours = promises ? self.drawing : pipes.inMain;
      if (!ours || self.off || (!self.covering && performance.now() > self.until)) return get.call(this, ro, vs, fs, key, promises);
      self.mine = true;
      try { return get.call(this, ro, vs, fs, key, promises); } finally { self.mine = false; }
    };
    pipes.warm = async function (this: Any, draw: () => void) {
      self.covering = true; self.passed = 0;
      const first = self.until === Infinity;
      const inside = first ? () => { self.drawing = true; try { draw(); } finally { self.drawing = false; } } : draw;
      try { await warm.call(this, inside); } finally { self.covering = false; self.passed = 0; if (self.until === Infinity) self.until = performance.now() + self.limits.span; self.kick(); }
    };
    return true;
  }

  async drain(before?: () => unknown) {
    const t0 = performance.now();
    let timer: Any;
    const all = (async () => {
      try { await before?.(); } catch {   }
      if (this.flying || this.todo.length) await new Promise<void>((ok) => this.idle.push(ok));
      await this.dev.queue.onSubmittedWorkDone();
    })().catch(() => {});
    await Promise.race([all, new Promise((ok) => { timer = setTimeout(ok, this.limits.drain); })]);
    clearTimeout(timer);
    this.stats.drainMs += Math.round(performance.now() - t0);
  }

  private admits(w: number) {
    if (this.off) return true;
    if (this.covering || w >= BIG || this.dev.__stallLane?.alone) return false;
    const now = performance.now();
    this.passed = Math.max(0, this.passed - (now - this.passedAt) * RECOVER);
    this.passedAt = now;
    if (this.passed + w > this.limits.free) return false;
    this.passed += w;
    return true;
  }

  private pay(pipe: Any, fit: Fit, w: number): Promise<void> {
    if (this.off) return Promise.resolve();
    return new Promise((ok) => {
      const x: Item = { pipe, fit, w, ok };
      const due = () => {
        if (x.gone) return;
        const now = performance.now(), wait = this.covering ? 0 : this.freed + APART - now;
        if (wait > 0) { x.timer = setTimeout(due, wait); x.timer?.unref?.(); return; }
        this.freed = now;
        this.free(x);
      };
      x.timer = setTimeout(due, this.covering ? this.limits.patience : this.limits.hold);
      x.timer?.unref?.();
      this.todo.push(x);
      this.kick();
    });
  }

  private free(x: Item) {
    if (x.gone) return;
    x.gone = true;
    const i = this.todo.indexOf(x);
    if (i >= 0) this.todo.splice(i, 1);
    if (!x.sent) this.stats.early++;
    x.ok();
    this.settle();
  }

  private giveUp() {
    if (this.off) return;
    this.off = true; this.stats.gaveUp = 1;
    for (const x of this.todo.splice(0)) { x.gone = true; clearTimeout(x.timer); x.ok(); }
    this.settle();
  }

  private kick() { if (!this.soon) { this.soon = true; queueMicrotask(() => { this.soon = false; this.pump(); }); } }

  private pump() {
    while (this.todo.length && !this.off && !this.flying) {
      const piece = [this.todo.shift()!];
      let w = piece[0].w;
      while (this.todo.length && w + this.todo[0].w <= PIECE) { w += this.todo[0].w; piece.push(this.todo.shift()!); }
      const lane = this.dev.__stallLane;
      if (!lane) { this.send(piece, w); continue; }
      this.flying++;
      lane.run(() => new Promise<void>((ok) => {
        this.flying--;
        const left = this.off ? [] : piece.filter((x) => !x.gone);
        for (const x of piece) if (!x.gone && this.off) { x.gone = true; clearTimeout(x.timer); x.ok(); }
        if (left.length) this.send(left, left.reduce((a, x) => a + x.w, 0), ok);
        else { ok(); this.pump(); }
      }), false).catch(() => {});
    }
    this.settle();
  }

  private pass({ colors, depth, samples }: Fit) {
    const key = `${colors}|${depth}|${samples}`;
    let p = this.passes.get(key);
    if (!p) {
      const view = (format: string) => { const t = this.dev.createTexture({ label: 'guard', size: [1, 1], format, sampleCount: samples, usage: 0x10 }); this.textures.push(t); return t.createView(); };
      p = { label: 'guard', colorAttachments: colors.map((f) => (f ? { view: view(f), loadOp: 'clear', storeOp: 'discard' } : null)) };
      if (depth) {
        const a: Any = (p.depthStencilAttachment = { view: view(depth) });
        if (depth !== 'stencil8') Object.assign(a, { depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 });
        if (depth.includes('stencil')) Object.assign(a, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
      }
      this.passes.set(key, p);
    }
    return p;
  }

  private hand(x: Item) { clearTimeout(x.timer); if (!x.gone) { x.gone = true; x.ok(); } }

  private send(piece: Item[], w: number, after?: () => void) {
    for (const x of piece) x.sent = true;
    const dev = this.dev, t0 = performance.now();
    let done: Promise<unknown>;
    try {
      dev.pushErrorScope('validation');
      try {
        const enc = dev.createCommandEncoder({ label: 'guard' });
        for (const x of piece) { const p = enc.beginRenderPass(this.pass(x.fit)); p.setPipeline(x.pipe); p.end(); }
        dev.queue.submit([enc.finish()]);
      } finally { dev.popErrorScope().catch(() => null); }
      done = dev.queue.onSubmittedWorkDone();
    } catch { for (const x of piece) this.hand(x); after?.(); return; }
    this.flying++;
    let over = false;
    const end = (fine: boolean) => {
      if (over) return;
      over = true; clearTimeout(dog);
      this.flying--;
      if (fine) {
        const ms = Math.round(performance.now() - t0);
        this.stats.paid += piece.length; this.chars += w; this.stats.k = Math.round(this.chars / 1000); this.stats.ms += ms;
        if (ms > this.stats.worst) this.stats.worst = ms;
      }
      for (const x of piece) this.hand(x);
      after?.();
      this.pump();
    };
    const dog: Any = setTimeout(() => { this.giveUp(); end(false); }, this.limits.stuck);
    dog?.unref?.();
    done.then(() => end(true), () => end(false));
  }

  private settle() {
    if (this.flying || this.todo.length) return;
    for (const t of this.textures.splice(0)) t.destroy();
    this.passes.clear();
    for (const f of this.idle.splice(0)) f();
  }
}

export interface Encoder { hold(on: boolean): void;   settle(): Promise<void> }

function encoderLine(): Encoder {
  let ch: Any = null, beat: Any = 0, seen = false, n = 0;
  const asks = new Map<number, () => void>();
  let waits: (() => void)[] = [];
  const say = (hold: number, ask = 0) => { try { ch?.postMessage({ hold, ask }); } catch {   } };
  try {
    ch = new BroadcastChannel('stall-enc'); ch.unref?.();
    ch.onmessage = ({ data }: Any) => {
      if (data?.idle) { for (const f of waits.splice(0)) f(); return; }
      const f = asks.get(data?.ack);
      if (!f) return;
      asks.delete(data.ack);
      if (data.busy) waits.push(f); else f();
    };
    const st: Any = new BroadcastChannel('first2-enc'); st.unref?.();
    st.onmessage = () => { seen = true; };
  } catch { ch = null; }
  return {
    hold(on) {
      clearInterval(beat); beat = 0;
      if (on) { say(1); beat = setInterval(() => say(1), 1000); beat?.unref?.(); } else say(0);
    },
    settle() {
      if (!ch || !seen) return Promise.resolve();
      return new Promise((ok) => {
        const id = ++n;
        const done = () => { clearTimeout(t); clearTimeout(u); asks.delete(id); waits = waits.filter((f) => f !== done); ok(); };
        const u = setTimeout(() => { if (asks.has(id)) { seen = false; done(); } }, 150);
        const t = setTimeout(done, YIELD);
        asks.set(id, done);
        say(1, id);
      });
    },
  };
}

export const SLOW = 500;
export const YIELD = 1000;

export class Aside {
  limit = STUCK;
  private flying = 0;
  private enc: Encoder;
  private stats: { aside: number };
  private uploads: HeldUploads | null = null;
  private sure = false;
  private exact = false;
  allowed: () => boolean = chromium;

  constructor(stats: { aside: number } = { aside: 0 }, enc = encoderLine()) { this.stats = stats; this.enc = enc; }

  private adopt(backend: Any, own?: HeldUploads | null) {
    if (this.uploads || !this.allowed()) return;
    const usual = own ?? new HeldUploads(backend);
    if (usual.usable) { this.uploads = usual; this.sure = true; }
    else {
      const u = new HeldUploads(backend, true);
      if (!u.usable) return;
      u.lent = true; this.uploads = u;
    }
    void this.uploads.faithful().then((ok) => { this.exact = ok; });
  }

  open(backend: Any) {
    this.adopt(backend);
    if (this.uploads) { this.uploads.exactOnly = true; this.uploads.stay(); }
  }

  join(pipes: Any) {
    if (!pipes?.ok || !pipes.async) return;
    this.adopt(pipes.r?.backend, pipes.uploads);
    if (this.uploads) this.uploads.exactOnly = false;
  }

  before = async (): Promise<() => void> => {
    let end!: () => void;
    this.enter(new Promise<void>((ok) => { end = ok; }), false);
    await this.enc.settle();
    return end;
  };

  paying = (done: Promise<unknown>) => this.enter(done, true);

  private enter(done: Promise<unknown>, paid: boolean) {
    const t0 = performance.now();
    if (paid) this.stats.aside++;
    if (!this.flying++) this.enc.hold(true);
    let timer: Any;
    const over = new Promise<void>((ok) => {
      timer = setTimeout(ok, this.limit); timer?.unref?.();
      done.then(() => { if (paid && performance.now() - t0 >= SLOW) this.sure = true; ok(); }, () => ok());
    }).then(() => { clearTimeout(timer); if (!--this.flying) this.enc.hold(false); });
    if (this.sure && this.exact) this.uploads?.behind(over);
  }
}
