


import { ahead as walkin } from '../core/hillclimb/walkin-ahead-host.ts';
import { covered } from '../core/warmup.ts';
import { cut, type Any } from './api.ts';

export const MOST = 4;
export const AHEAD = 3;
export const STUCK = 8000;
export const STRAYS = 2;
export const GAP = 30;

const LIVE = 0, SOON = 1, LATER = 2;
type Rank = typeof LIVE | typeof SOON | typeof LATER;
const INDOOR = /^(door|inlight|inmask|instreet|inreuse|inroom|infeat|inside|walkin|homes|exitwarm)/;
const STAGE = /portal\.(stage|light)/;

interface Job { rank: Rank; indoor: boolean; at: number; run: () => void; pipe?: Any; stage?: boolean; always?: boolean; hurried?: boolean; beside?: boolean; asked: Rank }

export const asking = { room: false, beside: false };

export const binder = {
  none: 2.8,
  paced: () => false,
  order: (_p: Any): number => 2.8,
  always: () => false,
  hurry: (_ps: Any[]) => {},
  beside: (_ps: Any[]) => {},
  outdoors: () => false,
  resume: () => {},
  joined: () => {},
  failed: (e: unknown) => { console.warn('[stall]', e); },
};

export function followBinder(q: Any, B: Any) {
  const compiling = q.compiling, drain = B.drain, owes = B.owes, note = B.note, lend = q.lend, forHome = q.forHome, homeward = q.homeward;
  const flightOf = new Map<Any, Promise<unknown>>();
  let draining = 0, resting = true;
  const held = new Map<Any, Promise<unknown>>();
  const owedNow = () => {
    const ps = [...flightOf.keys()], os = ps.map((p) => q.owed(p)), was = B.owed;
    let set: Set<Any> | null = null;
    if (typeof q.due === 'function') {
      B.owed = os.filter(Boolean);
      try { set = new Set(q.due()); } finally { B.owed = was; }
    }
    return new Set(ps.filter((_, i) => os[i] && (set ? set.has(os[i]) : os[i].here === true || os[i].ib === 0)));
  };
  const hurry = () => {
    const ps = [...owedNow()];
    for (const p of ps) { const f = held.get(p); if (f) { held.delete(p); B.flight.add(f); } }
    if (ps.length) binder.hurry(ps);
  };
  const track = (p: Any, had: Set<unknown>) => {
    if (B.flight.size === had.size) return;
    const f = [...B.flight].find((x) => !had.has(x));
    if (!f) return;
    flightOf.set(p, f);
    const end = () => { if (flightOf.get(p) === f) flightOf.delete(p); };
    f.then(end, end);
    if (draining) queueMicrotask(() => {
      if (!draining) return;
      if (!owedNow().has(p) && B.flight.delete(f)) held.set(p, f);
      hurry();
    });
  };
  const tracked = <T>(p: Any, f: () => T) => {
    const had = new Set<unknown>(B.flight);
    try { return f(); } finally { track(p, had); }
  };
  B.note = function (this: Any, ro: Any, ...a: Any[]) { return tracked(ro?.pipeline, () => note.call(this, ro, ...a)); };
  if (typeof lend === 'function') q.lend = (ro: Any, ...a: Any[]) => tracked(ro?.pipeline, () => lend.call(q, ro, ...a));
  if (typeof forHome === 'function') q.forHome = (ro: Any, ...a: Any[]) => tracked(ro?.pipeline, () => forHome.call(q, ro, ...a));

  q.compiling = () => !binder.paced() && compiling();
  const tick = q.tick;
  if (typeof tick === 'function') q.tick = (still: boolean, ...a: Any[]) => { resting = still; return tick.call(q, still, ...a); };
  binder.always = () => B.on === true && (q.now === 0 || (q.now === null && B.rank === 0));
  binder.order = (p) => {
    const o = q.owed(p);
    if (!o) return binder.none;
    if (o.here) return 0;
    if (o.p !== p) return binder.none;
    const at = o.ib ?? 4, m = resting ? (q.moment === 'walk' ? 'door' : q.moment) : q.moment === 'rest' ? 'stroll' : q.moment === 'door' ? 'walk' : q.moment;
    if (typeof q.may === 'function' && !q.may(o, m, 0)) return (o.of?.deref ? o.of.deref() : o.of) !== undefined ? 2.6 : 4 + at / 10;
    if (o.home && at > 2.5) return o.home === 2 ? 1.5 : 3;
    const turn = q.first && typeof q.turn === 'function' ? q.turn(o) : 0;
    return turn > 0 && turn < 5 ? 1 + turn / 10 : turn === 5 ? Math.max(at, 1.4) : at;
  };

  const aside = () => {
    if (!binder.paced() || !q.housed?.() || draining) return () => {};
    q.claim?.();
    const ps = owedNow();
    for (const [p, f] of flightOf) if (!ps.has(p) && B.flight.delete(f)) held.set(p, f);
    return () => {
      for (const [p, f] of held) if (flightOf.get(p) === f) B.flight.add(f);
      held.clear();
    };
  };
  B.owes = function (this: Any, ...a: Any[]) {
    const back = aside();
    try { return owes.apply(this, a); } finally { back(); }
  };
  const cover = (start: () => Any) => {
    if (!binder.paced() || !q.housed?.()) return start();
    const back = aside();
    draining++;
    let job: Any;
    const end = () => { draining--; back(); };
    try { job = start(); } catch (e) { end(); throw e; }
    hurry();
    return Promise.resolve(job).finally(end);
  };
  for (const k of ['need', 'want']) {
    const was = q[k];
    if (typeof was === 'function') q[k] = (...a: Any[]) => { const out = was.apply(q, a); if (draining) hurry(); return out; };
  }
  B.drain = function (this: Any, ...a: Any[]) { return cover(() => drain.apply(this, a)); };
  if (typeof homeward === 'function') q.homeward = (...a: Any[]) => cover(() => homeward.apply(q, a));
  binder.joined();
}

export function copyOf(d: Any, depth = 0): Any {
  if (d === null || typeof d !== 'object' || depth > 8) return d;
  if (Array.isArray(d)) return d.map((v) => copyOf(v, depth + 1));
  if (d instanceof Map) return new Map(d);
  if (ArrayBuffer.isView(d) || d instanceof ArrayBuffer || String(d[Symbol.toStringTag] ?? '').startsWith('GPU')) return d;
  const o: Any = {};
  for (const k of Object.keys(d)) o[k] = k === 'module' || k === 'layout' ? d[k] : copyOf(d[k], depth + 1);
  return o;
}

const KINDS = ['createRenderPipelineAsync', 'createComputePipelineAsync'];
const why = (e: unknown) => String((e as Any)?.message ?? e).slice(0, 160);

const stats = () => ({
  on: 0, joined: 0, begun: 0, binder: 0, failed: 0, error: '', limit: MOST,
  asked: 0, held: 0, most: 0, waiting: 0, moved: 0, waitMs: 0, liveWaitMs: 0, stuck: 0,
  passed: 0, leftOver: 0, beside: 0,
  warmHeld: 0, coveredHeld: 0, spaced: 0,
});

export class Flight {
  readonly stats = stats();
  limits = { most: MOST, ahead: AHEAD, stuck: STUCK, gap: GAP };
  door: () => boolean = () => false;
  covered: () => boolean = () => false;
  private live = false;
  private off = false;
  private flying = 0;
  private ahead = 0;
  private strays = 0;
  private queue: Job[] = [];
  private asking: Rank | null = null;
  private street = false;
  private made: Job[] | null = null;
  private of = new WeakMap<object, Job>();
  private idle: () => boolean = () => true;
  private warming = 0;
  private warmDraw = false;
  private sent = -Infinity;
  private beside = false;
  private back: ((p: Any) => void) | null = null;
  private tracked = new Map<Promise<unknown>, Any>();
  private asked = new Map<Any, Promise<unknown>>();
  private timer: Any = null;
  private dev: Any;
  r: Any = null;

  constructor(dev: Any) {
    const self = this, was = KINDS.map((k) => [k, Object.hasOwn(dev, k), dev[k]]);
    this.dev = dev;
    try {
      for (const [k, , ask] of was) {
        if (typeof ask !== 'function') throw new Error(`no ${k}`);
        const hook = function (this: Any, d: Any) {
          if (self.off) return self.track(ask.call(this, d), false);
          if (!self.live && self.idle()) return self.track(ask.call(this, d), false);
          self.start();
          return self.ask(this, ask, d);
        };
        dev[k] = hook;
        if (dev[k] !== hook) throw new Error(`${k} cannot be hooked`);
      }
      dev.lost?.then?.(() => this.close());
    } catch (e) {
      this.off = true;
      for (const [k, own, ask] of was) try { if (own) dev[k] = ask; else delete dev[k]; } catch {   }
      throw e;
    }
    this.stats.on = 1;
  }

  private start() {
    if (this.live) return;
    this.live = true;
    this.stats.begun = 1;
    this.stats.leftOver = this.flying + this.strays;
    this.stats.most = this.stats.leftOver;
  }

  begin(idle: () => boolean) {
    this.idle = idle;
    if (!idle()) this.start();
    this.pump();
  }

  join(pipes: Any) {
    try {
      this.r = pipes?.r ?? this.r;
      const P = pipes?.r?._pipelines;
      if (!pipes?.ok) throw new Error('pipeline pacing is off');
      if (typeof P?._getRenderPipeline !== 'function' || typeof P.getForRender !== 'function') throw new Error('renderer has no pipeline lookup');
      const was = [P._getRenderPipeline, P.getForRender, P.isReady, pipes.warm, pipes.track];
      try { this.hook(pipes, P); } catch (e) {
        [P._getRenderPipeline, P.getForRender, P.isReady, pipes.warm, pipes.track] = was;
        throw e;
      }
      this.stats.joined = 1;
      return true;
    } catch (e) {
      this.fail(`join: ${why(e)}`);
      return false;
    }
  }

  fail(error: string) {
    this.stats.failed++;
    this.stats.error = error;
    console.warn('[stall]', error);
  }

  private hook(pipes: Any, P: Any) {
    const self = this, get = P._getRenderPipeline, getFor = P.getForRender, ready = P.isReady, warm = pipes.warm, r = pipes.r;
    const drawing = () => pipes.inMain === true || self.warmDraw;
    const drawn = () => drawing() || (pipes.inFrame === true && r._precompilationState == null);
    P._getRenderPipeline = function (this: Any, ro: Any, vs: Any, fs: Any, key: Any, promises: Any) {
      if (!self.live && self.idle()) return get.call(this, ro, vs, fs, key, promises);
      const was = self.asking, had = self.made, out = self.street, near = self.beside, made: Job[] = [], n = promises?.length ?? 0;
      self.beside = asking.beside;
      self.asking = drawing() || !promises || self.beside ? LIVE : asking.room ? SOON : LATER;
      self.street = self.asking === LATER && ro?.camera?.isPerspectiveCamera === true;
      self.made = made;
      try {
        const p = get.call(this, ro, vs, fs, key, promises);
        if (p && made.length) {
          self.of.set(p, made[0]); made[0].pipe = p; made[0].always = binder.always();
          if (self.beside) made[0].beside = true;
        } else if (p && self.beside) self.first([p]);
        else if (p && self.asking !== LATER) self.need(p, self.asking);
        if (p && promises && promises.length > n) {
          const q = promises[promises.length - 1];
          self.asked.set(q, p);
          const end = () => { self.asked.delete(q); };
          q.then(end, end);
        }
        return p;
      } finally { self.asking = was; self.made = had; self.street = out; self.beside = near; }
    };
    P.getForRender = function (this: Any, ro: Any, promises: Any) {
      const p = getFor.call(this, ro, promises);
      if (self.queue.length) {
        if (asking.beside) self.first([p]);
        else if (!promises || drawing()) self.need(p, LIVE);
        else if (asking.room) self.need(p, SOON);
      }
      return p;
    };
    const track = pipes.track;
    if (typeof track === 'function' && Array.isArray(pipes.compiling)) pipes.track = function (this: Any, q: Any) {
      const p = self.asked.get(q);
      track.call(this, q);
      const t = this.compiling[this.compiling.length - 1];
      if (!p || !t) return;
      self.tracked.set(t, p);
      const end = () => { self.tracked.delete(t); };
      t.then(end, end);
    };
    if (typeof ready === 'function') P.isReady = function (this: Any, ro: Any) {
      const ok = ready.call(this, ro);
      if (!ok && self.queue.length) {
        if (drawn()) self.need(this.get(ro)?.pipeline, LIVE);
        else if (asking.room) self.need(this.get(ro)?.pipeline, SOON);
      }
      return ok;
    };
    if (typeof warm === 'function') pipes.warm = async function (this: Any, ...a: Any[]) {
      self.warming++;
      let job: Any;
      self.warmDraw = true;
      const later = self.aside(this);
      try { job = warm.apply(this, a); } catch (e) { later(); self.warming--; throw e; } finally { self.warmDraw = false; }
      later();
      self.pump();
      try { return await job; } finally { self.warming--; self.pump(); }
    };
    pipes.follow?.(() => {
      if (!self.live && !self.idle()) self.start();
      if (self.queue.length) self.pump();
    });
  }

  get paced() { return !this.off && (this.live || !this.idle()); }

  hurry(ps: Any[]) {
    let moved = false;
    for (const p of ps) {
      const j = p && this.of.get(p);
      if (!j || j.hurried || j.rank === LIVE || !this.queue.includes(j)) continue;
      j.hurried = true;
      this.stats.moved++;
      moved = true;
    }
    if (moved) this.pump();
  }

  first(ps: Any[]) {
    let moved = false;
    for (const p of ps) {
      const j = p && this.of.get(p);
      if (!j || j.beside || !this.queue.includes(j)) continue;
      j.beside = true; j.rank = j.asked = LIVE; j.at = performance.now();
      this.stats.beside++; this.stats.moved++;
      moved = true;
    }
    if (moved) this.pump();
  }

  resume() { if (this.queue.length) this.pump(); }

  private rests(j: Job) { return j.indoor && j.asked !== LIVE && !j.hurried && !j.stage && !j.beside; }

  private resting() { return binder.outdoors() && !this.door(); }

  private aside(pipes: Any) {
    if (!this.tracked.size || !this.queue.length || !Array.isArray(pipes.compiling) || !this.resting()) return () => {};
    const kept = new Set<Promise<unknown>>();
    const queued = new Set(this.queue.filter((j) => this.rests(j)).map((j) => j.pipe));
    for (const t of pipes.compiling as Promise<unknown>[]) if (queued.has(this.tracked.get(t))) kept.add(t);
    if (!kept.size) return () => {};
    pipes.compiling = pipes.compiling.filter((t: Promise<unknown>) => !kept.has(t));
    this.back = (p) => {
      for (const t of kept) if (this.tracked.get(t) === p) { kept.delete(t); pipes.compiling.push(t); }
    };
    return () => { this.back = null; for (const t of kept) if (this.tracked.has(t)) pipes.compiling.push(t); };
  }

  private need(p: Any, rank: Rank) {
    const j = p && this.of.get(p);
    if (!j || j.rank <= rank || !this.queue.includes(j)) return;
    j.rank = j.asked = rank;
    if (rank === LIVE) j.at = performance.now();
    this.back?.(p);
    this.stats.moved++;
    this.pump();
  }

  private rankOf(d: Any): [Rank, boolean] {
    const label = String(d?.label ?? '');
    const indoor = INDOOR.test(label) || STAGE.test(label) || (d?.fragment?.targets?.length ?? 0) > 1;
    if (this.asking === LIVE || this.warmDraw) return [LIVE, indoor];
    if (this.asking === null) {
      if (!this.stats.joined && label.startsWith('renderPipeline_') && this.r?._precompilationState != null) return [indoor ? LATER : SOON, indoor];
      return [indoor ? SOON : LIVE, indoor];
    }
    if (this.street && !indoor) return [SOON, false];
    return [STAGE.test(label) ? SOON : this.asking ?? LATER, true];
  }

  private ask(self: Any, ask: Any, d: Any) {
    const [rank, indoor] = this.rankOf(d), door = this.door(), stage = STAGE.test(String(d?.label ?? ''));
    this.stats.asked++;
    const now = stage ? LIVE : this.rank(rank, indoor, door);
    const beside = this.beside, rest = this.resting();
    if (beside) this.stats.beside++;
    const waits = rest && indoor && now !== LIVE && !stage && !beside;
    if (!waits && this.fits(now) && this.spaced(now) && !this.queue.some((j) => {
      if (rest && this.rests(j)) return false;
      const r = this.rankFor(j, door);
      return (beside ? !!j.beside : r === LIVE || now !== LIVE) && this.fits(r);
    })) return this.track(ask.call(self, d), now !== LIVE);
    const copy = copyOf(d);
    let job: Job;
    const out = new Promise((ok, no) => {
      job = { rank, asked: rank, indoor, at: performance.now(), stage, beside, run: () => this.send(self, ask, copy, job, ok, no) };
    });
    this.stats.held++;
    if (this.warming > 0) this.stats.warmHeld++;
    else if (this.covered()) this.stats.coveredHeld++;
    if (this.fits(now) && !this.spaced(now)) this.stats.spaced++;
    this.queue.push(job!);
    this.made?.push(job!);
    this.pump();
    return out;
  }

  private rank(rank: Rank, indoor: boolean, door: boolean): Rank {
    return door && indoor ? LIVE : rank;
  }

  private rankFor(j: Job, door: boolean): Rank {
    return j.hurried || j.stage ? LIVE : this.rank(j.rank, j.indoor, door);
  }

  private hidden() { return this.warming > 0 || this.covered(); }

  private fits(rank: Rank) {
    if (this.flying >= this.limits.most) return false;
    if (this.hidden()) return true;
    if (rank !== LIVE) return this.ahead < this.limits.ahead;
    return this.ahead > 0 || this.flying < this.limits.most - 1 || !this.queue.some((j) => this.rankFor(j, this.door()) !== LIVE);
  }

  private spaced(rank: Rank) {
    return rank === LIVE || this.limits.gap <= 0 || this.hidden() || performance.now() - this.sent >= this.limits.gap;
  }

  private pump() {
    if (this.queue.length) {
      const door = this.door(), rest = !door && binder.outdoors();
      let later = false;
      while (this.queue.length) {
        let best = -1, low: Rank = LATER, least = Infinity;
        for (let i = 0; i < this.queue.length; i++) {
          const j = this.queue[i], r = this.rankFor(j, door);
          if ((rest && this.rests(j)) || !this.fits(r)) continue;
          if (!this.spaced(r)) { later = true; continue; }
          const o = this.order(j);
          const live = r === LIVE, top = low === LIVE;
          if (best < 0 || (live === top ? o < least : live)) { best = i; low = r; least = o; }
        }
        if (best < 0) break;
        const j = this.queue.splice(best, 1)[0], ms = Math.round(performance.now() - j.at);
        j.rank = low;
        if (ms > this.stats.waitMs) this.stats.waitMs = ms;
        if (j.asked === LIVE && ms > this.stats.liveWaitMs) this.stats.liveWaitMs = ms;
        j.run();
      }
      if (later && !this.timer) {
        this.timer = setTimeout(() => { this.timer = null; this.pump(); }, Math.max(1, this.sent + this.limits.gap - performance.now()));
        this.timer?.unref?.();
      }
    }
    this.stats.waiting = this.queue.length;
  }

  private order(j: Job) {
    if (j.beside) return -2;
    if (j.asked === LIVE || j.hurried || j.stage) return -1;
    if (j.asked === SOON && j.pipe) return 0;
    if (!j.pipe) return 1;
    const o = binder.order(j.pipe);
    if (j.always && o === binder.none) return 0;
    return j.indoor ? o : Math.min(o, 1.5);
  }

  private send(self: Any, ask: Any, d: Any, j: Job, ok: (p: Any) => void, no: (e: unknown) => void) {
    const scoped = typeof this.dev.pushErrorScope === 'function';
    let job: Promise<Any>;
    if (scoped) this.dev.pushErrorScope('validation');
    try { job = ask.call(self, d); } catch (e) {
      if (scoped) this.dev.popErrorScope()?.catch?.(() => {});
      no(e);
      return;
    }
    const bad: Promise<Any> | undefined = scoped ? this.dev.popErrorScope()?.catch?.(() => null) : undefined;
    const sent = this.track(job, j.rank !== LIVE);
    sent.then((p) => (bad ? bad.then((e) => (e ? no(new Error(e.message)) : ok(p))) : ok(p)), no);
  }

  private track(job: Promise<Any>, ahead: boolean): Promise<Any> {
    if (!job?.then) return job;
    if (this.live && this.flying + this.strays >= this.limits.most) this.stats.passed++;
    this.flying++;
    if (ahead) this.ahead++;
    this.sent = performance.now();
    if (this.live && this.flying + this.strays > this.stats.most) this.stats.most = this.flying + this.strays;
    let over = false, stray = false;
    const free = () => {
      this.flying--;
      if (ahead) this.ahead--;
    };
    const end = () => {
      if (over) return;
      over = true;
      clearTimeout(dog);
      if (stray) this.strays--; else free();
      this.pump();
    };
    const late = () => {
      if (this.strays >= STRAYS) { dog = setTimeout(late, this.limits.stuck); dog?.unref?.(); return; }
      if (this.live) this.stats.stuck++;
      stray = true;
      this.strays++;
      free();
      this.pump();
    };
    let dog: Any = setTimeout(late, this.limits.stuck);
    dog?.unref?.();
    job.then(end, end);
    return job;
  }

  close() {
    this.off = true;
    this.stats.on = 0;
    clearTimeout(this.timer);
    this.timer = null;
    for (const j of this.queue.splice(0)) j.run();
    this.stats.waiting = 0;
  }
}

export function flightOff(error: string, failed = 0) {
  const s = cut.notes.stallFlight as Any;
  if (s?.on) { s.on = 0; s.failed += failed; s.error = error; } else cut.notes.stallFlight = { ...stats(), failed, error };
  if (failed) console.warn('[stall]', error);
}

export function flightFor(dev: Any, r?: Any): Flight | null {
  let f: Flight | null = null;
  try {
    f = new Flight(dev);
    f.r = r;
    f.covered = covered;
    f.door = () => {
      const h = walkin.host as Any, at = h?.at?.at, I = (cut.ctx?.services as Any)?.interiors;
      return at === 'inside' || at === 'wait' || at === 'open' || !!(h?.housed || I?.inside || h?.policy?.hurry);
    };
    const F = f;
    cut.notes.stallFlight = F.stats;
    binder.paced = () => F.paced;
    binder.hurry = (ps) => F.hurry(ps);
    binder.beside = (ps) => F.first(ps);
    binder.resume = () => F.resume();
    binder.joined = () => { F.stats.binder = 1; };
    binder.failed = (e) => F.fail(`binder: ${why(e)}`);
    return F;
  } catch (e) {
    f?.close();
    flightOff(`install: ${why(e)}`, 1);
    return null;
  }
}
