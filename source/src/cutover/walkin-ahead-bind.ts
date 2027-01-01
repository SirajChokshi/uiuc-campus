

import { codeLength } from '../core/hillclimb/sweep/sweep-heap-shaders.ts';
import type { AheadPipe, Haste } from '../core/hillclimb/walkin-ahead-host.ts';
import type { Any } from './api.ts';
import type { DoorBinds } from './walkin-ahead-door.ts';

export const GUESS = 0.0015;
const CHEAP = 0.0001;
export const PACE: Record<Haste, { ms: number; ease: number; least: number }> = {
  later: { ms: 60, ease: 6, least: 150 },
  soon: { ms: 100, ease: 2.5, least: 60 },
  now: { ms: 250, ease: 0.4, least: 30 },
};
const FLOOR = 0.5;
export const BURST = 3000, SPAN = 5000;
const FREE = 1_500_000, MOST = 400_000;
const WORTH = 4000;
const PATIENCE = 4000;
const RANK: Record<Haste, number> = { now: 0, soon: 1, later: 2 };

interface Owed { key: string; p?: Any; adopted?: boolean;   spare?: boolean; chars: number; pipe: () => Any; colors: (string | null)[]; depth?: string; samples: number; haste: Haste; owner: object | null; done: Promise<void>; end: () => void }

interface Theirs { owed: { p: Any; chars: number; colors: (string | null)[]; depth?: string; samples: number; rank: number }[]; seen: Set<string>; busy: boolean; next: number; off?: boolean; stats: { left: number; k: number }; tick(resting: boolean): void; clear(): void; note?(ro: Any, job: Promise<unknown>): void; send?(batch: Theirs['owed']): boolean; byCode?: Map<string, Theirs['owed'][number]> }

export const keyOf = (p: Any) => `${p.vertexProgram?.id},${p.fragmentProgram?.id}`;

export class Binder {
  readonly stats = { bound: 0, k: 0, ms: 0, worst: 0, batches: 0, adopted: 0, spared: 0 };
  rate = GUESS;
  private measured = 0;
  private r: Any;
  private used = new Set<string>();
  private owed = new Map<string, Owed>();
  private flying = new Map<string, Promise<void>>();
  private busy = false;
  private next = 0;
  private passes = new Map<string, { d: Any; t: Any[] }>();
  private off = false;
  private theirs: Theirs | null = null;
  private coming = new Set<string>();
  quiet = false;
  due = Infinity;
  readonly spare = new Set<object>();
  private recent: [number, number][] = [];
  private now: () => number;

  constructor(r: Any, now: () => number = () => performance.now()) {
    this.r = r; this.now = now;
    const be = r?.backend;
    this.off = typeof be?.utils?.getCurrentColorFormats !== 'function' || typeof be?.device?.queue?.onSubmittedWorkDone !== 'function';
  }

  get on() { return !this.off; }
  get working() { return this.busy || this.owed.size > 0; }

  private shared: DoorBinds | null = null;
  share(b: DoorBinds) { this.shared = b; this.theirs = null; }
  get shares() { return !!this.shared; }
  get compiling() { return this.shared?.compiling ?? 0; }
  private hushed = false;
  hush(on: boolean) { this.quiet = on; if (this.shared?.pause && on !== this.hushed) { this.hushed = on; this.shared.pause(on); } }

  join(b: Any) {
    if (this.shared || this.theirs || !b || !(b.seen instanceof Set) || !Array.isArray(b.owed)) return;
    const B: Theirs = (this.theirs = b);
    const note = B.note?.bind(B), tick = B.tick.bind(B), clear = B.clear.bind(B), send = B.send?.bind(B);
    if (note) B.note = (ro, job) => {
      const n = B.seen.size;
      note(ro, job);
      if (B.seen.size === n || !ro.pipeline) return;
      const k = keyOf(ro.pipeline);
      this.coming.add(k);
      const over = () => { this.coming.delete(k); };
      Promise.resolve(job).then(over, over);
    };
    if (send) B.send = (batch) => {
      const left = batch.filter((o) => !this.used.has(keyOf(o.p)));
      const ok = left.length ? send(left) : true;
      if (ok) for (const o of left) this.used.add(keyOf(o.p));
      return ok;
    };
    B.tick = (resting) => {
      if (this.busy || this.quiet || this.owed.size) return;
      const was = B.owed.slice(), k = B.stats.k;
      tick(resting);
      if (!send && B.stats.k > k) for (const o of was) if (!B.owed.includes(o)) this.used.add(keyOf(o.p));
    };
    B.clear = () => {
      for (const o of B.owed) B.seen.delete(keyOf(o.p));
      clear();
    };
  }

  has(p: Any) { const k = keyOf(p); return this.owed.has(k) || this.flying.has(k); }
  paid(owner: object) { for (const o of this.owed.values()) if (o.owner === owner) return false; for (const o of this.sentFor) if (o === owner) return false; return true; }
  private sentFor: (object | null)[] = [];

  known(p: Any) {
    const k = keyOf(p);
    if (this.used.has(k)) return true;
    if (this.shared) return this.shared.known(p);
    const B = this.theirs;
    return !!B && B.seen.has(k) && !this.coming.has(k) && !this.owed.has(k) && !this.flying.has(k) && !B.owed.some((o) => keyOf(o.p) === k);
  }

  drew(p: Any) {
    const k = keyOf(p);
    this.used.add(k);
    const o = this.owed.get(k);
    if (o) { this.owed.delete(k); this.stats.spared++; o.end(); }
  }

  private gpu(p: Any) { const be = this.r.backend, d = be.has(p) ? be.get(p) : null; return d && !d.error ? d.pipeline : null; }

  want(ro: Any, haste: Haste, owner: object | null = null): Promise<void> | null { return ro?.pipeline ? this.pipe(ro.pipeline, haste, owner, ro.context) : null; }

  pipe(p: Any, haste: Haste, owner: object | null = null, rc: Any = null): Promise<void> | null {
    if (this.off || !p) return null;
    if (!owner && !rc) owner = this.rawFor;
    const k = keyOf(p), had = this.again(k, haste, owner);
    if (had !== undefined) return had;
    if (this.known(p)) return null;
    const fit = this.shared?.fit?.(p) ?? this.theirs?.byCode?.get(k);
    const chars = fit?.chars ?? codeLength(p.vertexProgram) + codeLength(p.fragmentProgram);
    if (chars < WORTH) return null;
    let colors: (string | null)[], depth: string | undefined, samples: number | undefined;
    if (fit) ({ colors, depth, samples } = fit);
    else if (rc) { const U = this.r.backend.utils; colors = Array.from(U.getCurrentColorFormats(rc)); depth = U.getCurrentDepthStencilFormat(rc) || undefined; samples = U.getSampleCountRenderContext(rc) || 1; }
    else return null;
    this.take(k);
    return this.add({ key: k, p, chars, pipe: () => this.gpu(p), colors, depth: depth || undefined, samples: samples || 1, haste, owner });
  }

   
  owner?: (gpu: Any) => Any;
  rawFor: object | null = null;
  raw(pipeline: Any, o: AheadPipe, haste: Haste): Promise<void> {
    if (this.off || !pipeline) return Promise.resolve();
    const of = o.of ?? this.owner?.(pipeline);
    if (of?.vertexProgram) return this.pipe(of, haste, this.rawFor) ?? Promise.resolve();
    let k = this.raws.get(pipeline);
    if (!k) this.raws.set(pipeline, (k = `raw${++this.count}`));
    if (this.used.has(k)) return Promise.resolve();
    return this.again(k, haste, this.rawFor) ?? this.add({ key: k, chars: o.chars ?? 20000, pipe: () => pipeline, colors: o.colors, depth: o.depth, samples: o.samples ?? 1, haste, owner: this.rawFor });
  }
  private raws = new WeakMap<object, string>();
  private count = 0;

  adopt(rank: number, haste: Haste, owner: object | null = null): Promise<void>[] {
    const out: Promise<void>[] = [];
    if (this.off) return out;
    const list: { p: Any; chars: number; colors: (string | null)[]; depth?: string; samples?: number; rank: number }[] =
      this.shared ? this.shared.owed().filter((q) => q.rank <= rank).map((q) => ({ ...q, p: q.pipeline })) : (this.theirs?.owed ?? []).filter((q) => q.rank <= rank);
    for (const o of list) {
      const k = keyOf(o.p);
      if (o.chars < WORTH / 4 || this.used.has(k) || this.owed.has(k) || this.flying.has(k)) continue;
      this.take(k);
      this.stats.adopted++;
      out.push(this.add({ key: k, p: o.p, chars: o.chars, pipe: () => this.gpu(o.p), colors: o.colors, depth: o.depth || undefined, samples: o.samples || 1, haste, owner, adopted: true }));
    }
    return out;
  }

  private take(k: string) {
    const B = this.theirs;
    if (!B) return;
    const i = B.owed.findIndex((o) => keyOf(o.p) === k);
    if (i >= 0) { B.owed.splice(i, 1); B.stats.left = B.owed.length; }
    B.seen.add(k);
  }

  private again(k: string, haste: Haste, owner: object | null): Promise<void> | undefined {
    const f = this.flying.get(k);
    if (f) return f;
    const o = this.owed.get(k);
    if (!o) return undefined;
    if (o.spare && !(owner && this.spare.has(owner))) { o.spare = false; o.owner = owner; o.haste = haste; }
    else if (!o.spare && owner && this.spare.has(owner)) return o.done;
    else if (RANK[haste] < RANK[o.haste]) { o.haste = haste; o.owner = owner; }
    else if (o.owner !== owner && o.owner) o.owner = null;
    return o.done;
  }

  private add(q: Omit<Owed, 'done' | 'end'>) {
    let end!: () => void;
    const done = new Promise<void>((ok) => { end = ok; });
    this.owed.set(q.key, { ...q, spare: !!q.owner && this.spare.has(q.owner), done, end });
    return done;
  }

  hurry(owner: object, haste: Haste) { for (const o of this.owed.values()) if (o.owner === owner) o.haste = haste; }
  defer(owner: object) { for (const o of this.owed.values()) if (o.owner === owner) { o.spare = true; o.haste = 'later'; } }

  drop(owner: object) { for (const o of [...this.owed.values()]) if (o.owner === owner) this.forget(o); }
  private forget(o: Owed) {
    this.owed.delete(o.key); this.theirs?.seen.delete(o.key); o.end();
    if (o.adopted && this.theirs) this.parked.set(o.key, o);
  }
  private parked = new Map<string, Owed>();
  resume(haste: Haste, owner: object): Promise<void>[] {
    const out: Promise<void>[] = [];
    for (const [k, o] of this.parked) {
      if (this.used.has(k) || !o.pipe()) continue;
      this.take(k);
      out.push(this.again(k, haste, owner) ?? this.add({ key: k, p: o.p, chars: o.chars, pipe: o.pipe, colors: o.colors, depth: o.depth, samples: o.samples, haste, owner, adopted: true }));
    }
    this.parked.clear();
    return out;
  }

  chars(owner?: object) { let n = 0; for (const o of this.owed.values()) if (!owner || o.owner === owner) n += o.chars; return n; }

  seconds(owner?: object) { return (this.chars(owner) * this.rate * (1 + PACE.now.ease)) / 1000; }
  owedSeconds() { let n = 0; for (const o of this.owed.values()) if (!o.spare && o.haste !== 'later') n += o.chars; return (n * this.rate * (1 + PACE.now.ease)) / 1000; }
  lately() { const t = this.now(); while (this.recent.length && t - this.recent[0][0] > SPAN) this.recent.shift(); let n = 0; for (const [, ms] of this.recent) n += ms; return n; }

  tick() {
    if (this.off || this.busy || !this.owed.size || this.theirs?.busy || this.shared?.busy) return;
    const t = this.now();
    let top: Haste = 'later', spare = true;
    for (const o of this.owed.values()) {
      if (RANK[o.haste] < RANK[top]) { top = o.haste; spare = !!o.spare; }
      else if (o.haste === top && !o.spare) spare = false;
    }
    if (t < this.next && !(top === 'now' && this.last !== 'now')) return;
    const P = PACE[top], cheap = this.rate < CHEAP;
    if (!cheap && top !== 'now' && this.lately() > BURST) return;
    const most = cheap ? FREE : Math.min(MOST, P.ms / this.rate), batch: Owed[] = [];
    let chars = 0;
    for (const o of this.owed.values()) {
      if (o.haste !== top || !!o.spare !== spare) continue;
      if (this.used.has(o.key) || (o.p && this.shared?.known(o.p))) { this.owed.delete(o.key); this.used.add(o.key); this.stats.spared++; o.end(); continue; }
      if (batch.length && chars + o.chars > most) break;
      batch.push(o); chars += o.chars;
    }
    this.last = top;
    if (!batch.length) return;
    const dev = this.r.backend.device;
    let sent = 0;
    try {
      const enc = dev.createCommandEncoder({ label: 'walkin.bind' });
      for (const o of batch) {
        this.owed.delete(o.key);
        const pipe = o.pipe();
        if (!pipe) { this.theirs?.seen.delete(o.key); o.end(); continue; }
        const pass = enc.beginRenderPass(this.pass(o));
        pass.setPipeline(pipe); pass.end();
        this.flying.set(o.key, o.done); this.used.add(o.key); this.sentFor.push(o.owner);
        if (o.p && this.shared) { this.shared.take(o.p); this.shared.mark(o.p); }
        this.stats.bound++; sent += o.chars;
      }
      dev.queue.submit([enc.finish()]);
    } catch (e) {
      console.warn('[walkin] first binds off', e);
      this.off = true;
      for (const o of [...batch, ...this.owed.values()]) o.end();
      this.owed.clear(); this.flying.clear(); this.sentFor = [];
      return;
    }
    this.busy = true; this.stats.k += sent / 1000; this.stats.batches++;
    let over = false, timer: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      if (over) return;
      over = true; clearTimeout(timer);
      const took = this.now() - t;
      this.busy = false; this.stats.ms += took; this.stats.worst = Math.max(this.stats.worst, took);
      this.learn(sent, took);
      if (this.rate >= CHEAP) this.recent.push([this.now(), Math.min(took, sent * this.rate * 1.5)]);
      this.sentFor = [];
      for (const o of batch) { this.flying.delete(o.key); o.end(); }
      this.next = this.now() + this.pause(top, took);
      if (!this.owed.size) this.free();
    };
    timer = setTimeout(done, PATIENCE);
    (timer as Any)?.unref?.();
    try { dev.queue.onSubmittedWorkDone().then(done, done); } catch { done(); }
  }
  private last: Haste = 'later';

  pause(h: Haste, took: number) {
    const P = PACE[h];
    if (this.rate < CHEAP) return 0;
    let ease = P.ease;
    if (h !== 'now' && Number.isFinite(this.due)) {
      const owed = this.chars() * this.rate, room = this.due * 1000 * 0.8 - owed;
      if (owed > 0) ease = Math.max(FLOOR, Math.min(ease, room / owed));
    }
    return Math.max(ease < 1 ? 0 : P.least, Math.min(took, 600) * ease);
  }

  private learn(chars: number, took: number) {
    if (chars < 15000) return;
    const r = Math.min(GUESS * 2, Math.max(0.00002, (took - 12) / chars));
    this.rate = this.measured++ ? this.rate * 0.7 + r * 0.3 : r;
  }

  private pass({ colors, depth, samples }: Owed) {
    const key = `${colors}|${depth}|${samples}`;
    let e = this.passes.get(key);
    if (e) return e.d;
    const t: Any[] = [], view = (format: string) => { const x = this.r.backend.device.createTexture({ size: [1, 1], format, sampleCount: samples, usage: 0x10 }); t.push(x); return x.createView(); };
    const d: Any = { colorAttachments: colors.map((f) => (f ? { view: view(f), loadOp: 'clear', storeOp: 'discard' } : null)) };
    if (depth) {
      d.depthStencilAttachment = { view: view(depth), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 };
      if (/stencil/.test(depth)) Object.assign(d.depthStencilAttachment, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
    }
    this.passes.set(key, (e = { d, t }));
    return d;
  }

  private free() { for (const e of this.passes.values()) for (const t of e.t) t.destroy(); this.passes.clear(); }

  clear() {
    for (const o of [...this.owed.values()]) this.forget(o); this.hush(false); this.due = Infinity;
    if (!this.busy) this.free();
  }
}
