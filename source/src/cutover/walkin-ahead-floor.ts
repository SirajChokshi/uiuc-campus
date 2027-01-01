
import type { Haste } from '../core/hillclimb/walkin-ahead-host.ts';
import type { Any } from './api.ts';
import { keyOf, type Binder } from './walkin-ahead-bind.ts';

const COMPILING = 4;
const AGAIN = 0.5;

export interface FloorAsk {
  due?: number;
  hurry?: boolean;
  only?: (mesh: Any) => boolean;
  pipelines?: readonly Any[];
  post?: boolean;
}

export interface FloorJob {
  readonly done: Promise<boolean>;
  readonly ready: boolean;
  readonly left: number;
  readonly chars: number;
  due(seconds: number): void;
  hurry(): void;
  cancel(): void;
}

export interface FloorBinds {
  readonly usable: boolean;
  bind(root: Any | readonly Any[], o?: FloorAsk): FloorJob;
  known(pipeline: Any): boolean;
}

const none = (ok: boolean): FloorJob => ({ done: Promise.resolve(ok), ready: ok, left: 0, chars: 0, due() {}, hurry() {}, cancel() {} });

class Job implements FloorJob {
  readonly done: Promise<boolean>;
  ready = false;
  over = false;
  haste: Haste;
  eta: number;
  roots: Any[];
  ask: FloorAsk;
  private end!: (ok: boolean) => void;
  private B: Binder;
  private owing = new Set<Promise<void>>();
  private seen = new Set<string>();
  private age = 0;
  private look = 0;
  private waiting = false;
  private host: Floors;

  constructor(host: Floors, B: Binder, roots: Any[], ask: FloorAsk) {
    this.host = host; this.B = B; this.roots = roots; this.ask = ask;
    this.haste = ask.hurry ? 'now' : 'soon'; this.eta = ask.due ?? Infinity;
    this.done = new Promise((ok) => { this.end = ok; });
  }
  get chars() { return this.B.chars(this); }
  get left() { return this.over ? 0 : this.B.seconds(this) + (this.waiting ? 0.1 : 0); }
  due(s: number) { if (Number.isFinite(s)) this.eta = Math.max(0, s); }
  hurry() { if (this.haste !== 'now') { this.haste = 'now'; this.B.hurry(this, 'now'); } }
  cancel() { this.finish(false); }

  private owe(p: Promise<void> | null) {
    if (!p || this.owing.has(p)) return;
    this.owing.add(p);
    void p.then(() => this.owing.delete(p));
  }
  private add(p: Any, rc: Any) {
    const k = keyOf(p);
    if (this.seen.has(k)) return;
    this.seen.add(k);
    this.owe(this.B.pipe(p, this.haste, this, rc));
  }

  gather() {
    this.look = AGAIN;
    this.waiting = false;
    if (this.ask.post !== false) for (const p of [...this.B.resume(this.haste, this), ...this.B.adopt(0, this.haste, this)]) this.owe(p);
    for (const p of this.ask.pipelines ?? []) { if (this.host.compiled(p)) this.add(p, null); else if (p && !this.host.failed(p)) this.waiting = true; }
    for (const ro of this.host.find(this.roots, this.ask.only)) {
      const p = ro.pipeline;
      if (this.host.compiled(p)) this.add(p, ro.context); else if (!this.host.failed(p)) this.waiting = true;
    }
    if (this.ask.post !== false && this.B.compiling > 0) this.waiting = true;
  }

  step(dt: number) {
    if (this.over) return;
    this.age += dt; this.eta = Math.max(0, this.eta - dt);
    const waits = this.waiting && this.age < COMPILING;
    if ((this.look -= dt) <= 0 || (!this.owing.size && !waits)) {
      this.gather();
      if (!this.owing.size && !(this.waiting && this.age < COMPILING)) this.finish(true);
    }
  }

  finish(ok: boolean) {
    if (this.over) return;
    this.over = true; this.ready = ok;
    if (!ok) this.B.drop(this);
    this.owing.clear();
    this.end(ok);
  }
}

export class Floors implements FloorBinds {
  readonly stats = { jobs: 0, done: 0, cancelled: 0 };
  private r: Any;
  private B: Binder;
  private jobs: Job[] = [];
  private can: () => boolean;
  private target: () => Any;

  constructor(r: Any, B: Binder, can: () => boolean, target: () => Any) { this.r = r; this.B = B; this.can = can; this.target = target; }

  get usable() { return this.B.on && this.can(); }
  get busy() { return this.jobs.length > 0; }
  get soonest() { let d = Infinity; for (const j of this.jobs) d = Math.min(d, j.haste === 'now' ? 0 : j.eta); return d; }

  bind(root: Any | readonly Any[], o: FloorAsk = {}): FloorJob {
    if (!this.usable) return none(false);
    try {
      const j = new Job(this, this.B, (Array.isArray(root) ? root : [root]).filter(Boolean), o);
      j.gather();
      this.jobs.push(j); this.stats.jobs++;
      void j.done.then((ok) => { this.stats[ok ? 'done' : 'cancelled']++; });
      return j;
    } catch (e) { console.warn('[walkin] could not bind a floor', e); return none(false); }
  }
  known(p: Any) { return !p || this.B.known(p); }

  compiled(p: Any) { const be = this.r.backend; return !!p && be.has(p) && !!be.get(p).pipeline && !be.get(p).error; }
  failed(p: Any) { const be = this.r.backend; return !be.has(p) || !!be.get(p).error; }

  find(roots: Any[], only?: (m: Any) => boolean): Any[] {
    const all: Iterable<Any> | undefined = this.r._objects?._renderObjects, out: Any[] = [];
    if (!all || !roots.length) return out;
    const set = new Set(roots), rc = this.target();
    for (const ro of all) {
      if (!ro.pipeline || (rc && ro.context !== rc)) continue;
      let o = ro.object;
      while (o && !set.has(o)) o = o.parent;
      if (o && (!only || only(ro.object))) out.push(ro);
    }
    return out;
  }

  step(dt: number) {
    if (!this.jobs.length) return;
    for (const j of this.jobs) try { j.step(dt); } catch (e) { console.warn('[walkin] could not bind a floor', e); j.cancel(); }
    this.jobs = this.jobs.filter((j) => !j.over);
  }
  clear() { for (const j of this.jobs) j.cancel(); this.jobs = []; }
}
