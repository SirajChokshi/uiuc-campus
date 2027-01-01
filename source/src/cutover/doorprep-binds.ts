import { codeLength } from '../core/hillclimb/sweep/sweep-heap-shaders.ts';
import type { Any } from './api.ts';



export interface Owed {
  pipeline: Any;
  gpu: GPURenderPipeline;
  chars: number;
  colors: (string | null)[];
  depth?: string;
  samples: number;
  rank: number;
  kind?: string;
}

export interface Binds {
  known(pipeline: Any): boolean;
  take(pipeline: Any): void;
  owed(): Owed[];
  mark(pipeline: Any): void;
  pause(on: boolean): void;
  fit(pipeline: Any): Owed | null;
  readonly busy: boolean;
  readonly compiling: number;
}

interface Entry { key: string; p: Any; chars: number; colors: (string | null)[]; depth?: string; samples: number; rank: number; kind?: string; indoor: boolean; taken: boolean; flying: boolean }

const USED = 'doorprepUsed';
const keyOf = (p: Any) => `${p.vertexProgram?.id},${p.fragmentProgram?.id}`;
const isPipe = (p: Any) => !!p && !!p.vertexProgram;

interface Due { p: Any; chars: number; colors: (string | null)[]; depth?: string; samples: number; rank: number; kind?: string }
interface Theirs {
  on: boolean; rank: number; kind?: string; owed: Due[]; seen: Set<string>; busy: boolean; stats: { bound: number; left: number };
  tick(resting: boolean): void; send?(batch: Due[]): boolean; want?(p: Any, rank: number): void; owes?(rank: number): boolean; drain?(rank: number, until?: number): Promise<void>;
}

export class Ledger implements Binds {
  readonly stats = { noted: 0, drawn: 0, marked: 0, taken: 0, bound: 0 };
  private r: Any = null;
  private used = new Set<string>();
  private open = new Map<string, Entry>();
  private fits = new WeakMap<object, Entry>();
  private theirs: Theirs | null = null;
  private paused = false;
  private rankOf: (ro: Any) => number | null = () => null;
  private on = false;
  private drawing = false;
  sync: (() => void) | null = null;

  watch(r: Any, rankOf: (ro: Any) => number | null) {
    const be = r?.backend, pipes = r?._pipelines, U = be?.utils;
    if (this.on || typeof be?.createRenderPipeline !== 'function' || typeof pipes?.updateForRender !== 'function' || typeof U?.getCurrentColorFormats !== 'function') return false;
    this.r = r; this.rankOf = rankOf; this.on = true;
    for (const p of pipes.caches?.values?.() ?? []) if (isPipe(p)) { this.used.add(keyOf(p)); p[USED] = true; }
    const self = this, make = be.createRenderPipeline, update = pipes.updateForRender, draw = be.draw;
    be.createRenderPipeline = function (ro: Any, promises: Any) {
      const n = promises?.length ?? 0, out = make.call(this, ro, promises);
      self.note(ro, promises && promises.length > n ? promises[promises.length - 1] : null);
      return out;
    };
    pipes.updateForRender = function (ro: Any) {
      self.drawing = true;
      try { update.call(this, ro); } finally { self.drawing = false; }
      const p = ro.pipeline;
      if (p !== null && p !== undefined && p[USED] !== true) {
        if (be.draw !== draw && r._handleObjectFunction !== r._renderObjectDirect) return;
        const d = be.get(p);
        if (d.pipeline && !d.error) { p[USED] = true; if (self.use(p)) self.stats.drawn++; }
      }
    };
    return true;
  }

  join(b: Any) {
    if (!this.on || !b || b === this.theirs || !Array.isArray(b.owed) || !(b.seen instanceof Set) || typeof b.tick !== 'function') return;
    const B: Theirs = (this.theirs = b), tick = B.tick, { send, want, owes, drain } = B;
    for (const o of B.owed) this.adopt(o);
    if (send) {
      B.send = (batch) => {
        const left = batch.filter((o) => this.free(o.p));
        if (!left.length) { B.stats.left = B.owed.length; return true; }
        const ok = send.call(B, left);
        if (ok) for (const o of left) if (this.gpu(o.p) && this.use(o.p)) this.stats.bound++;
        return ok;
      };
      B.tick = (resting) => { if (this.paused || !B.owed.length) return; this.sift(); tick.call(B, resting); };
      if (want) B.want = (p, rank) => { const e = isPipe(p) ? this.open.get(keyOf(p)) : undefined; if (e && rank < e.rank) e.rank = rank; want.call(B, p, rank); };
      if (owes) B.owes = (rank) => { this.sift(); return owes.call(B, rank); };
      if (drain) B.drain = (rank, until) => { this.sift(); return drain.call(B, rank, until); };
      return;
    }
    B.tick = (resting: boolean) => {
      if (this.paused) return;
      if (!B.owed.length) return tick.call(B, resting);
      this.sift();
      const was = B.owed.slice(), n = B.stats.bound;
      tick.call(B, resting);
      if (B.owed.length === was.length || B.stats.bound === n) return;
      const left = new Set(B.owed);
      for (const o of was) if (!left.has(o) && this.use(o.p)) this.stats.bound++;
    };
  }

  private adopt(o: Theirs['owed'][number]) {
    const key = keyOf(o.p), had = this.open.get(key);
    if (had) { if (!had.indoor || o.rank < had.rank) { had.indoor = true; had.rank = o.rank; } return; }
    if (this.used.has(key)) { this.used.delete(key); o.p[USED] = false; }
    const e: Entry = { key, p: o.p, chars: o.chars, colors: o.colors, depth: o.depth, samples: o.samples, rank: o.rank, kind: o.kind, indoor: true, taken: false, flying: false };
    this.open.set(key, e); this.fits.set(o.p, e);
  }

  private note(ro: Any, job: Promise<unknown> | null) {
    const p = ro.pipeline, rc = ro.context;
    if (!isPipe(p) || !rc) return;
    if (!this.theirs) this.sync?.();
    const key = keyOf(p), U = this.r.backend.utils, B = this.theirs;
    const rank = B?.on ? B.rank : this.drawing ? null : this.rankOf(ro);
    let colors: (string | null)[], depth: string | undefined, samples: number;
    try { colors = Array.from(U.getCurrentColorFormats(rc)); depth = U.getCurrentDepthStencilFormat(rc) || undefined; samples = U.getSampleCountRenderContext(rc) || 1; } catch { return; }
    const e: Entry = { key, p, chars: codeLength(p.vertexProgram) + codeLength(p.fragmentProgram), colors, depth, samples, rank: rank ?? 2, kind: B?.on ? B.kind : undefined, indoor: rank !== null, taken: false, flying: !!job };
    this.fits.set(p, e);
    if (job) { const done = () => { e.flying = false; }; Promise.resolve(job).then(done, done); }
    if (this.used.has(key)) { p[USED] = true; return; }
    const had = this.open.get(key);
    if (had) {
      if (e.indoor && (!had.indoor || e.rank < had.rank)) { had.indoor = true; had.rank = e.rank; }
      if (!this.r.backend.has(had.p) || this.r.backend.get(had.p).error) { e.indoor ||= had.indoor; e.rank = Math.min(e.rank, had.rank); e.taken = had.taken; this.open.set(key, e); }
      return;
    }
    this.open.set(key, e);
    if (e.indoor) this.stats.noted++;
  }

  private use(p: Any) {
    const key = keyOf(p);
    p[USED] = true;
    const e = this.open.get(key);
    if (e) { this.open.delete(key); if (e.indoor) this.theirs?.seen.add(key); }
    if (this.used.has(key)) return false;
    this.used.add(key);
    return true;
  }

  private free(p: Any) { const k = keyOf(p); return !this.used.has(k) && !this.open.get(k)?.taken; }

  private sift() {
    const B = this.theirs;
    if (!B?.owed.length) return;
    let w = 0;
    for (const o of B.owed) if (this.free(o.p)) B.owed[w++] = o;
    if (w !== B.owed.length) { B.owed.length = w; B.stats.left = w; }
  }

  private gpu(p: Any): GPURenderPipeline | null {
    const be = this.r.backend;
    if (!be.has(p)) return null;
    const d = be.get(p);
    return d.error ? null : d.pipeline ?? null;
  }

  private out(e: Entry, p: Any, gpu: GPURenderPipeline): Owed {
    return { pipeline: p, gpu, chars: e.chars, colors: e.colors, ...(e.depth ? { depth: e.depth } : {}), samples: e.samples, rank: e.rank, ...(e.kind ? { kind: e.kind } : {}) };
  }

  known(p: Any) {
    if (!this.on) return true;
    return isPipe(p) && (p[USED] === true || this.used.has(keyOf(p)));
  }

  take(p: Any) {
    if (!this.on || !isPipe(p)) return;
    const key = keyOf(p), e = this.open.get(key);
    if (e && !e.taken) { e.taken = true; this.stats.taken++; }
    this.theirs?.seen.add(key);
    this.sift();
  }

  owed() {
    const list: Owed[] = [];
    this.sync?.();
    for (const e of this.open.values()) {
      if (!e.indoor || e.taken || e.flying) continue;
      const g = this.gpu(e.p);
      if (g) list.push(this.out(e, e.p, g));
      else this.open.delete(e.key);
    }
    return list.sort((a, b) => a.rank - b.rank);
  }

  mark(p: Any) {
    if (!this.on || !isPipe(p)) return;
    if (this.use(p)) this.stats.marked++;
    this.sift();
  }

  pause(on: boolean) { this.paused = !!on; }

  fit(p: Any) {
    if (!this.on || !isPipe(p)) return null;
    const e = this.fits.get(p) ?? this.open.get(keyOf(p)), g = e && this.gpu(p);
    return e && g ? this.out(e, p, g) : null;
  }

  get busy() { return !!this.theirs?.busy; }

  get compiling() {
    let n = 0;
    for (const e of this.open.values()) if (e.indoor && e.flying && !e.taken && e.rank <= 1) n++;
    return n;
  }
}

export const ledger = new Ledger();
