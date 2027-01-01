import { filesDone, noteSource, sourcesOf, watching, type Work } from '../progress.ts';
import type { Downloads } from './fetch.ts';
import { LIMIT, Lane, PATIENCE, Queue, Stalled, cancelled, clock, raised, within, type Priority } from './queue.ts';

export interface Cost { texture: number; geometry: number }
export const KINDS = ['texture', 'geometry'] as const;
export type Kind = (typeof KINDS)[number];
export const zero = (): Cost => ({ texture: 0, geometry: 0 });
const add = (a: Cost, b: Cost, k = 1) => { a.texture += b.texture * k; a.geometry += b.geometry * k; };
const plus = (a: Cost, b: Cost): Cost => ({ texture: a.texture + b.texture, geometry: a.geometry + b.geometry });

export interface Part {
  id: object;
  name?: string;
  cost: Cost;
  free?(): void;
}
export interface Upload { bytes: number; run(): void }

export interface LoadScope {
  wanted(): boolean;
  signal: AbortSignal;
  priority(): Priority;
  read(path: string): Promise<Blob>;
}

export interface Loaded<T> {
  value: T;
  cost: Cost;
  parts?: Part[];
  free(): void;
  uploads?: Upload[];
  drawn?: { textures: Iterable<object>; later?: boolean };
}

export interface Resource<T = any> {
  key: string;
  group?: string;
  estimate: Cost;
  family?: string;
  stack?: { key: string; rank: number };
  load(scope: LoadScope): Promise<Loaded<T>>;
}

export type PriorityOf = Priority | (() => Priority);
export interface LeaseOptions {
  priority?: PriorityOf;
  optional?: boolean;
  deferrable?: boolean;
}

export interface Lease<T> {
  readonly key: string;
  readonly ready: Promise<T | null>;
  readonly value: T | null;
  readonly ended: boolean;
  setPriority(p: PriorityOf): void;
  release(): void;
}

export interface Shape { own: Cost; parts: { id: number; cost: Cost }[] }

export class Tally {
  readonly total: Cost;
  private parts = new Map<number, number>();
  private stacks = new Map<string, { r: Resource; bytes: number }[]>();
  constructor(start?: Cost) { this.total = start ? { ...start } : zero(); }
  private top(l: { r: Resource; bytes: number }[]) { let t: { r: Resource; bytes: number } | undefined; for (const x of l) if (!t || x.r.stack!.rank < t.r.stack!.rank) t = x; return t?.bytes ?? 0; }
  apply(r: Resource, s: Shape, d: 1 | -1) {
    if (r.stack) {
      let l = this.stacks.get(r.stack.key);
      if (!l) this.stacks.set(r.stack.key, (l = []));
      this.total.texture -= this.top(l);
      this.total.geometry += s.own.geometry * d;
      if (d > 0) l.push({ r, bytes: s.own.texture + s.parts.reduce((n, p) => n + p.cost.texture, 0) });
      else l.splice(l.findIndex((x) => x.r.key === r.key), 1);
      this.total.texture += this.top(l);
      return;
    }
    add(this.total, s.own, d);
    for (const p of s.parts) { const q = this.parts.get(p.id) ?? 0; this.parts.set(p.id, q + d); if ((d > 0 ? q : q - 1) === 0) add(this.total, p.cost, d); }
  }
}

interface Holder { pri: () => Priority; optional: boolean; deferrable: boolean; state: 0 | 1 | 2; settle(v: unknown): void }
interface Use { part: Part; refs: number; group: string; id: number }
interface Entry {
  res: Resource; group: string; state: 'queued' | 'loading' | 'uploading' | 'resident';
  holders: Set<Holder>; ctl: AbortController; stale: AbortController; reserved: Cost | null;
  loaded?: Loaded<unknown>; uses: Use[]; uploads: Upload[]; idleAt: number; merit: number; t0: number; left?: boolean;
}
interface Known { shape?: Shape; fails: number; retryAt: number; stalls?: number }

const LOW_WATER = 0.9;
const AHEAD_FILL = 0.8;
const asFn = (p: PriorityOf) => (typeof p === 'function' ? p : () => p);
const COOLING = [5, 15, 45, 120];

export interface MemoryOptions {
  budget: Cost;
  slots?: number;
  inflight?: number;
  uploadBytes?: number;
  uploadMs?: number;
  limit?: number;
}

export interface Resident { readonly res: Resource; readonly loaded?: Loaded<unknown>; readonly holders: { readonly size: number }; readonly idleAt: number; readonly merit: number; readonly uses: readonly { readonly part: Part; readonly refs: number }[] }

export class Memory {
  readonly budget: Cost;
  readonly used = zero();
  readonly reserved = zero();
  readonly stats = { loads: 0, reused: 0, evictions: 0, evictedBytes: 0, cancelled: 0,   stale: 0, refused: 0, failed: 0, stalled: 0, overruns: 0, peak: zero(),   latency: 1, worstUploadMs: 0 };
  readonly queue: Queue;
  uploadBytes: number;
  uploadMs: number;
  deferRefine = false;
  immediate = false;
  idleSeconds = 0;
  spare = 1;
  private swept = 0;
  private hurry = 0;
  private gauges = new Map<Work, WeakSet<Entry>>();
  private entries = new Map<string, Entry>();
  private known = new Map<string, Known>();
  private uses = new Map<object, Use>();
  private ids = new Map<string, number>();
  private live = new Set<number>();
  private nextId = 1;
  private uploading = new Set<Entry>();
  private limits = new Map<string, Partial<Cost>>();
  private fixed = new Map<string, Cost>();
  private family = new Map<string, { est: Cost; got: Cost }>();
  patience: number;
  private downloads?: Downloads;

  constructor(o: MemoryOptions, downloads?: Downloads) {
    this.budget = { ...o.budget };
    this.downloads = downloads;
    this.queue = new Queue({ slots: o.slots ?? 6, aheadSlots: 1, inflight: o.inflight ?? 128 << 20, patience: Math.min(PATIENCE, o.limit ?? LIMIT) });
    this.patience = o.limit ?? LIMIT;
    this.uploadBytes = o.uploadBytes ?? 16 << 20;
    this.uploadMs = o.uploadMs ?? 3;
  }

  limit(group: string, cap: Partial<Cost>) { this.limits.set(group, cap); this.enforce(zero(), group); }
  limitOf(group: string) { return this.limits.get(group); }

  pin(owner: string, c: Cost | null) { if (c) this.fixed.set(owner, { ...c }); else this.fixed.delete(owner); }
  pinned(group?: string): Cost {
    const c = zero();
    for (const [k, v] of this.fixed) if (group === undefined || k === group) add(c, v);
    return c;
  }

  setBudget(b: Partial<Cost>) { Object.assign(this.budget, b); this.enforce(zero()); }

  shape(r: Resource): Shape {
    const s = this.known.get(r.key)?.shape;
    if (s) return s;
    const f = r.family && this.family.get(r.family);
    if (!f) return { own: r.estimate, parts: [] };
    const k = (p: Kind) => (f.est[p] > 0 ? Math.min(6, Math.max(0.15, f.got[p] / f.est[p])) : 1);
    return { own: { texture: r.estimate.texture * k('texture'), geometry: r.estimate.geometry * k('geometry') }, parts: [] };
  }
  cost(r: Resource): Cost { const s = this.shape(r), c = { ...s.own }; for (const p of s.parts) add(c, p.cost); return c; }

  resident(key: string) { return this.entries.get(key)?.state === 'resident'; }
  kick() { this.queue.pump(); }
  broken(key: string) { return (this.known.get(key)?.retryAt ?? 0) > clock(); }

  acquire<T>(res: Resource<T>, o: LeaseOptions = {}): Lease<T> {
    const pri = asFn(o.priority ?? { lane: Lane.refine, score: 0 });
    let done!: (v: T | null) => void;
    const ready = new Promise<T | null>((r) => (done = r));
    const h: Holder = { pri, optional: o.optional ?? pri().lane === Lane.ahead, deferrable: !!o.deferrable, state: 0, settle: (v) => { if (h.state === 0) { h.state = v === null ? 2 : 1; done(v as T | null); } } };
    let e = this.entries.get(res.key);
    if (!e) {
      if (this.broken(res.key)) h.settle(null);
      else {
        e = { res, group: res.group ?? 'other', state: 'queued', holders: new Set(), ctl: new AbortController(), stale: new AbortController(), reserved: null, uses: [], uploads: [], idleAt: 0, merit: 0, t0: clock() };
        this.entries.set(res.key, e);
        this.schedule(e);
      }
    } else if (e.state === 'resident') { this.stats.reused++; h.settle(e.loaded!.value); }
    const entry = e;
    entry?.holders.add(h);
    if (entry) this.rehold(entry);
    return {
      key: res.key, ready,
      get value() { return h.state === 1 ? (entry!.loaded!.value as T) : null; },
      get ended() { return h.state === 2; },
      setPriority: (p) => { h.pri = asFn(p); },
      release: () => {
        if (!entry?.holders.delete(h)) return;
        h.settle(null); h.state = 2;
        if (entry.holders.size) return;
        entry.merit = (3 - h.pri().lane); entry.left = true;
        this.rehold(entry);
        if (entry.state === 'resident') { entry.idleAt = clock(); this.enforce(zero(), entry.group); this.capSpare(); return; }
        queueMicrotask(() => {
          if (entry.holders.size) return;
          if (entry.state === 'queued') this.drop(entry);
          else if (entry.state === 'loading') { this.stats.stale++; entry.stale.abort(); }
          else if (entry.state === 'uploading') this.publish(entry, true);
        });
      },
    };
  }

  private allowed(e: Entry, p: Priority) {
    if (!this.deferRefine || p.lane <= Lane.fill) return true;
    for (const h of e.holders) if (!h.deferrable) return true;
    return false;
  }
  private schedule(e: Entry) {
    const c = this.cost(e.res);
    this.queue.run(() => this.priority(e), () => this.load(e), { signal: e.ctl.signal, allow: (p) => this.allowed(e, p), size: c.texture + c.geometry })
      .catch((err) => { if (!e.ctl.signal.aborted) { console.warn('[stream]', err); this.drop(e); } });
  }

  private priority(e: Entry): Priority {
    let best: Priority | undefined;
    for (const h of e.holders) { const q = h.pri(); best = best ? raised(best, q) : { ...q }; }
    return best ?? { lane: Lane.ahead, score: -1e9 };
  }

  private close(e: Entry) {
    if (this.entries.get(e.res.key) === e) this.entries.delete(e.res.key);
    if (e.reserved) { add(this.reserved, e.reserved, -1); e.reserved = null; }
    for (const h of e.holders) { h.settle(null); h.state = 2; }
    e.holders.clear();
  }
  private drop(e: Entry) { this.stats.cancelled++; this.close(e); e.ctl.abort(); }

  held(filter?: (e: { key: string; group: string }) => boolean): Cost {
    const t = new Tally(filter ? undefined : this.pinned());
    for (const e of this.entries.values()) if (e.holders.size && (!filter || filter({ key: e.res.key, group: e.group }))) t.apply(e.res, this.shape(e.res), 1);
    return t.total;
  }

  private stacks = new Map<string, Entry[]>();
  private topOf(l: Entry[]) {
    const r = (e: Entry) => e.res.stack!.rank + (e.holders.size ? 0 : 1e6);
    return l.reduce<Entry | undefined>((a, b) => (!a || r(b) < r(a) ? b : a), undefined);
  }
  private charged = new Map<string, number>();
  private recharge(key: string, l: Entry[]) {
    const now = this.topOf(l)?.loaded!.cost.texture ?? 0;
    this.used.texture += now - (this.charged.get(key) ?? 0);
    if (l.length) this.charged.set(key, now); else this.charged.delete(key);
  }
  private rehold(e: Entry) { const k = e.res.stack?.key, l = k !== undefined ? this.stacks.get(k) : undefined; if (l) this.recharge(k!, l); }
  private charge(e: Entry, d: 1 | -1) {
    const c = e.loaded!.cost, key = e.res.stack?.key;
    if (key === undefined) { add(this.used, c, d); return; }
    const l = this.stacks.get(key) ?? [];
    this.used.geometry += c.geometry * d;
    if (d > 0) l.push(e); else l.splice(l.indexOf(e), 1);
    if (l.length) this.stacks.set(key, l); else this.stacks.delete(key);
    this.recharge(key, l);
  }

  private inGroup(g: string): Cost {
    const c = this.pinned(g);
    for (const e of this.entries.values()) if (e.group === g) {
      if (e.loaded) { c.geometry += e.loaded.cost.geometry; if (!e.res.stack) c.texture += e.loaded.cost.texture; }
      if (e.reserved) add(c, e.reserved);
    }
    for (const l of this.stacks.values()) { const t = this.topOf(l)!; if (t.group === g) c.texture += t.loaded!.cost.texture; }
    for (const u of this.uses.values()) if (u.group === g) add(c, u.part.cost);
    return c;
  }

  private async load(e: Entry) {
    if (e.ctl.signal.aborted) return;
    const need = { ...this.shape(e.res).own };
    for (const p of this.shape(e.res).parts) if (!this.live.has(p.id)) add(need, p.cost);
    const under = e.res.stack && this.stacks.get(e.res.stack.key);
    if (under) need.texture = Math.max(0, need.texture - (this.topOf(under)?.loaded!.cost.texture ?? 0));
    if ([...e.holders].every((h) => h.optional)) {
      const fill = this.priority(e).lane === Lane.ahead ? AHEAD_FILL : 1, self = (x: { key: string }) => x.key !== e.res.key;
      const all = plus(this.held(self), this.pinned()), mine = plus(this.held((x) => self(x) && x.group === e.group), this.pinned(e.group)), cap = this.limits.get(e.group);
      if (KINDS.some((k) => need[k] > 0 && (all[k] + need[k] > this.budget[k] * fill || mine[k] + need[k] > (cap?.[k] ?? Infinity) * fill))) { this.stats.refused++; this.close(e); return; }
    }
    this.enforce(need, e.group);
    e.state = 'loading'; e.reserved = need; add(this.reserved, need);
    const priority = () => this.priority(e);
    let got: Loaded<unknown>;
    if (e.stale.signal.aborted) e.stale = new AbortController();
    const stale = e.stale, signal = stale.signal;
    let given = false;
    e.left = false;
    try {
      const work = e.res.load({ wanted: () => !given && e.holders.size > 0, signal, priority, read: (path) => (watching() && noteSource(signal, path), this.downloads ? this.downloads.read(path, { priority, signal }) : Promise.reject(new Error('no downloads'))) });
      got = await within(work, this.patience * 2 ** Math.min(2, this.known.get(e.res.key)?.stalls ?? 0), e.res.key, () => { given = true; stale.abort(); }, (l) => l.free());
    } catch (err) {
      if (cancelled(err) && !e.holders.size) { this.drop(e); return; }
      if (cancelled(err) && e.left) { add(this.reserved, need, -1); e.reserved = null; e.state = 'queued'; this.schedule(e); return; }
      const k: Known = this.known.get(e.res.key) ?? { fails: 0, retryAt: 0 };
      if (err instanceof Stalled) { k.stalls = (k.stalls ?? 0) + 1; this.stats.stalled++; }
      k.retryAt = clock() + COOLING[Math.min(COOLING.length - 1, k.fails++)];
      this.known.set(e.res.key, k);
      this.stats.failed++;
      console.warn(`[stream] ${e.res.key}`, err);
      this.close(e);
      return;
    }
    add(this.reserved, need, -1); e.reserved = null;
    if (e.res.stack && got.parts?.length) {
      const own = { ...got.cost }, seen = new Set<object>();
      for (const p of got.parts) if (!seen.has(p.id)) { seen.add(p.id); add(own, p.cost); }
      got = { ...got, cost: own, parts: [] };
    }
    e.loaded = got;
    this.charge(e, 1);
    const shape: Shape = { own: { ...got.cost }, parts: [] }, full = { ...got.cost };
    for (const part of got.parts ?? []) {
      let u = this.uses.get(part.id);
      if (u && e.uses.includes(u)) continue;
      if (!u) {
        let id = part.name ? this.ids.get(part.name) : undefined;
        if (!id) { id = this.nextId++; if (part.name) { if (this.ids.size >= this.sweepIds) this.forgetIds(); this.ids.set(part.name, id); } }
        this.uses.set(part.id, (u = { part, refs: 0, group: e.group, id })); add(this.used, part.cost); this.live.add(id);
      }
      u.refs++; e.uses.push(u);
      shape.parts.push({ id: u.id, cost: u.part.cost }); add(full, u.part.cost);
    }
    for (const k of KINDS) this.stats.peak[k] = Math.max(this.stats.peak[k], this.used[k]);
    this.stats.loads++;
    if (e.res.family && !this.known.get(e.res.key)?.shape) {
      const f = this.family.get(e.res.family) ?? { est: zero(), got: zero() };
      add(f.est, e.res.estimate); add(f.got, full);
      this.family.set(e.res.family, f);
    }
    this.known.set(e.res.key, { shape, fails: 0, retryAt: 0 });
    e.uploads = [...(got.uploads ?? [])];
    if (!e.holders.size) this.publish(e, true);
    else if (e.uploads.length && !this.immediate && !this.hurry) { e.state = 'uploading'; this.uploading.add(e); }
    else this.publish(e);
    if (!this.enforce(zero(), e.group)) this.stats.overruns++;
  }

  private publish(e: Entry, skip = false) {
    if (!skip) for (const u of e.uploads) this.upload(e, u);
    e.uploads = []; e.state = 'resident'; this.uploading.delete(e);
    this.stats.latency += (Math.min(15, clock() - e.t0) - this.stats.latency) * 0.1;
    for (const h of [...e.holders]) h.settle(e.loaded!.value);
    if (!e.holders.size) { e.idleAt = clock(); this.enforce(zero(), e.group); this.capSpare(); }
  }
  private upload(e: Entry, u: Upload) { try { u.run(); } catch (err) { console.warn(`[stream] upload ${e.res.key}`, err); } }

  update(all = this.immediate || this.hurry > 0) {
    if (this.idleSeconds && clock() - this.swept > 5) {
      const t = (this.swept = clock());
      for (const e of this.entries.values()) if (e.state === 'resident' && !e.holders.size && t - e.idleAt > this.idleSeconds) this.evict(e);
    }
    if (!this.uploading.size) return;
    const t = performance.now();
    let bytes = 0;
    const list = [...this.uploading].map((e) => ({ e, p: this.priority(e) })).sort((a, b) => a.p.lane - b.p.lane || b.p.score - a.p.score);
    out: for (const { e } of list) {
      while (e.uploads.length) {
        if (!all && bytes && (bytes >= this.uploadBytes || performance.now() - t > this.uploadMs)) break out;
        const u = e.uploads.shift()!;
        bytes += Math.max(1, u.bytes);
        this.upload(e, u);
      }
      this.publish(e);
    }
    if (!all) this.stats.worstUploadMs = Math.max(this.stats.worstUploadMs, performance.now() - t);
  }

  get pending() {
    let n = 0;
    for (const e of this.entries.values()) if (e.state !== 'resident') for (const h of e.holders) if (h.pri().lane !== Lane.ahead && this.allowed(e, h.pri())) { n++; break; }
    return n;
  }

  measure(work: Work) {
    if (!this.gauges.has(work)) this.gauges.set(work, new WeakSet());
    this.count();
  }
  unmeasure(work: Work) { this.gauges.delete(work); }
  private count() {
    if (!this.gauges.size) return;
    for (const e of this.entries.values()) {
      if (e.state === 'resident' || ![...e.holders].some((h) => h.pri().lane !== Lane.ahead && this.allowed(e, h.pri()))) continue;
      for (const [work, seen] of this.gauges) {
        if (seen.has(e)) continue;
        seen.add(e);
        const c = this.cost(e.res), k = work.part(1 + Math.sqrt(Math.min(64, (c.texture + c.geometry) / 1048576)));
        k.follow(() => {
          if (e.state === 'resident' || e.ctl.signal.aborted || !e.holders.size) { k.end(); return 1; }
          if (e.state !== 'loading') return e.state === 'uploading' ? 0.95 : 0;
          const files = sourcesOf(e.res) ?? sourcesOf(e.stale.signal);
          return files ? 0.85 * filesDone(files) : 0;
        });
      }
    }
  }

  async settle(ms = 20000) {
    const end = performance.now() + ms, tick = () => new Promise((r) => setTimeout(r, this.pending ? 10 : 0));
    this.hurry++;
    try {
      do { this.update(true); this.count(); await tick(); } while (this.pending && performance.now() < end);
    } finally { this.hurry--; }
  }

  private over(need: Cost, total: Cost, cap: Partial<Cost>, f: number) {
    return KINDS.filter((k) => (need[k] > 0 || total[k] > 0) && cap[k] !== undefined && total[k] + need[k] > cap[k]! * f);
  }

  private enforce(need: Cost, group?: string) {
    let ok = true;
    const sweep = (measure: () => Cost, charge: (e: Entry) => Cost, cap: Partial<Cost>, mine: (e: Entry) => boolean) => {
      const total = measure();
      if (!this.over(need, total, cap, 1).length) return;
      const now = clock(), idle = [...this.entries.values()].filter((e) => e.state === 'resident' && !e.holders.size && mine(e));
      const heat = (e: Entry) => e.idleAt - now + e.merit * 3;
      idle.sort((a, b) => heat(a) - heat(b));
      for (const e of idle) {
        const full = this.over(need, measure(), cap, LOW_WATER);
        if (!full.length) break;
        const c = charge(e);
        if (full.some((k) => c[k] > 0)) this.evict(e);
      }
      if (this.over(need, measure(), cap, 1).length) ok = false;
    };
    const cap = group !== undefined ? this.limits.get(group) : undefined;
    if (cap) sweep(() => this.inGroup(group!), (e) => this.cost(e.res), cap, (e) => e.group === group);
    sweep(() => plus(plus(this.used, this.reserved), this.pinned()), (e) => this.cost(e.res), this.budget, () => true);
    return ok;
  }

  private capSpare() {
    if (this.spare >= 1) return;
    const idle = [...this.entries.values()].filter((e) => e.state === 'resident' && !e.holders.size).map((e) => ({ e, c: this.cost(e.res) }));
    const sum = zero();
    for (const { c } of idle) add(sum, c);
    const over = () => KINDS.filter((k) => sum[k] > this.budget[k] * this.spare);
    if (!over().length) return;
    const heat = (e: Entry) => e.idleAt + e.merit * 3;
    for (const { e, c } of idle.sort((a, b) => heat(a.e) - heat(b.e))) {
      const full = over();
      if (!full.length) break;
      if (full.some((k) => c[k] > 0)) { this.evict(e); add(sum, c, -1); }
    }
  }

  private evict(e: Entry) {
    const l = e.loaded!, before = this.used.texture + this.used.geometry;
    this.entries.delete(e.res.key);
    this.charge(e, -1);
    e.loaded = undefined;
    try { l.free(); } catch (err) { console.warn(`[stream] free ${e.res.key}`, err); }
    for (const u of e.uses) if (--u.refs === 0) { this.uses.delete(u.part.id); this.live.delete(u.id); add(this.used, u.part.cost, -1); u.part.free?.(); }
    e.uses = [];
    this.stats.evictions++;
    this.stats.evictedBytes += before - this.used.texture - this.used.geometry;
  }

  private sweepIds = 1024;
  private forgetIds() {
    const used = new Set(this.live);
    for (const k of this.known.values()) for (const p of k.shape?.parts ?? []) used.add(p.id);
    for (const [name, id] of this.ids) if (!used.has(id)) this.ids.delete(name);
    this.sweepIds = Math.max(1024, this.ids.size * 2);
  }

  *residents(): Iterable<Resident> { for (const e of this.entries.values()) if (e.state === 'resident') yield e; }
  residentOf(key: string): Resident | undefined { const e = this.entries.get(key); return e?.state === 'resident' ? e : undefined; }
  free(key: string) { const e = this.entries.get(key); if (e?.state !== 'resident' || e.holders.size) return false; this.evict(e); return true; }

  trim() { for (const e of [...this.entries.values()]) if (e.state === 'resident' && !e.holders.size) this.evict(e); }

  report() {
    let resident = 0, idle = 0;
    for (const e of this.entries.values()) if (e.state === 'resident') { resident++; if (!e.holders.size) idle++; }
    const groups: Record<string, Cost & { limit?: Partial<Cost> }> = {};
    for (const g of new Set([...this.limits.keys(), ...this.fixed.keys(), ...[...this.entries.values()].map((e) => e.group)])) groups[g] = { ...this.inGroup(g), limit: this.limits.get(g) };
    return { budget: { ...this.budget }, used: plus(this.used, this.pinned()), reserved: { ...this.reserved }, held: this.held(), resident, idle, pending: this.pending, queued: this.queue.backlog, active: this.queue.active, groups, ...this.stats, peak: { ...this.stats.peak } };
  }
}

