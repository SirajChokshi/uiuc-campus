import type { Any } from './api.ts';
import { NEXT, USUAL, type Peer, type Queue } from './inbind-queue.ts';



const found: Record<string, Any> = (() => { try { return import.meta.glob(['../core/hillclimb/walkin-ahead-host.ts', '../core/hillclimb/walkin-cam-sides.ts', './doorprep.ts'], { eager: true }); } catch { return {}; } })();

export interface Others { ahead?: Any; sides?: Any; prep?: Any }
export const others = (): Others => ({
  ahead: found['../core/hillclimb/walkin-ahead-host.ts']?.ahead,
  sides: found['../core/hillclimb/walkin-cam-sides.ts']?.sides,
  prep: found['./doorprep.ts']?.doorprep ?? (globalThis as Any).__doorprep,
});

export function rejoin(prep: Any, B: Any, undo: () => void, put: () => void) {
  const L = prep?.usable ? prep.binds : null;
  if (!L || L.theirs !== B || typeof L.join !== 'function') { put(); return; }
  undo();
  put();
  L.theirs = null;
  L.join(B);
}

export class Beside implements Peer {
  readonly stats = { handed: 0 };
  private host: Any;
  private b: Any;
  private q: Queue;
  private given = new Set<Any>();

  static of(o: Others, q: Queue, r: Any) {
    const host = o.ahead?.host, b = host?.binder;
    if (!b || typeof b.known !== 'function' || typeof b.stats?.k !== 'number') return null;
    const me = new Beside(host, b, q);
    q.peer = me;
    if (o.sides?.host) me.watch(o.sides.host, r);
    me.follow(r);
    return me;
  }

  private constructor(host: Any, b: Any, q: Queue) { this.host = host; this.b = b; this.q = q; }

  follow(r: Any) {
    const host = this.host, be = r.backend, q = this.q, run = host.run, make = be.createRenderPipeline;
    if (typeof run !== 'function' || typeof make !== 'function' || !q.takes) return;
    let root: unknown = null;
    const roots = new WeakMap<object, WeakRef<object>>(), pipe = this.b.pipe;
    if (typeof pipe === 'function') this.b.pipe = function (p: Any, haste: Any, owner: Any) {
      const of = owner && roots.get(owner)?.deref();
      if (of) q.meant(p, of);
      return pipe.apply(this, arguments);
    };
    be.createRenderPipeline = function (ro: Any, promises: Any) {
      const n = promises?.length ?? 0, out = make.call(this, ro, promises);
      if (root && promises && promises.length > n) q.lend(ro, promises[promises.length - 1], root);
      return out;
    };
    host.run = function (of: Any, o: Any) {
      const R = run.apply(this, arguments);
      if (R && of && o?.indoors && typeof R.step === 'function') {
        const step = R.step, at = new WeakRef(of);
        roots.set(R, at);
        R.step = function () { root = at.deref() ?? null; try { return step.apply(this, arguments); } finally { root = null; } };
      }
      return R;
    };
  }

  get on() { return this.b.on !== false && this.host.usable !== false; }
  get coming() { const at = this.host.at?.at; return this.on && (at === 'come' || at === 'wait' || at === 'open'); }
  get tends() { return this.on && (this.coming || (this.host.runs?.length ?? 0) > 0); }

  get flying() { return this.on && !!this.b.busy; }
  busy() { return this.on && !!(this.b.busy || this.b.quiet || this.b.owed?.size); }
  known(p: Any) { return this.on && this.b.known(p) === true; }
  spent() { return this.b.stats.k * 1000; }
  rests() { return this.on ? +this.b.next || 0 : 0; }

  get holds() { return this.on && !!this.b.quiet; }
  get picks() { return this.on && typeof this.host.people === 'function'; }
  get toward(): Any | null { const a = this.host.at; return this.picks && a?.at !== 'away' && a?.at !== 'inside' ? a?.of ?? null : null; }

  give(p: Any, hurry = false) {
    const o = this.q.owed(p);
    if (!o || !this.on || typeof this.b.pipe !== 'function') return false;
    if (!this.given.has(p) && !this.q.affords(NEXT, o.chars, this.b.chars?.() ?? 0)) return false;
    if (!this.b.pipe(p, hurry ? 'soon' : 'later', null)) return false;
    if (!this.given.has(p)) { this.given.add(p); this.stats.handed++; }
    return true;
  }

  relay() {
    if (!this.holds || this.picks) return;
    for (const o of this.q.pending(USUAL)) if (o.kind !== 'generated' && !this.given.has(o.p)) this.give(o.p, o.ib! <= NEXT || this.coming);
  }

  private watch(H: Any, r: Any) {
    const noting = H.noting, cache = r._nodes?.nodeBuilderCache;
    if (typeof noting !== 'function' || !cache) return;
    const has = cache.has, own = Object.hasOwn(cache, 'has'), self = this;
    let keys: unknown[] | null = null;
    const look = function (this: Any, k: unknown) { const yes = has.call(this, k); if (yes && keys) keys.push(k); return yes; };
    H.noting = function (on: boolean) {
      if (on) { keys = []; cache.has = look; return noting.call(this, on); }
      const got = keys ?? [];
      keys = null;
      if (cache.has === look) { if (own) cache.has = has; else delete cache.has; }
      const out = noting.call(this, on);
      if (!self.picks) for (const k of got) { const o = self.q.owedFor(k); if (o) self.give(o.p, self.coming); }
      return out;
    };
  }
}
