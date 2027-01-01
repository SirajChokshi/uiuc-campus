
import type { Any } from './api.ts';

export interface Left {
  total: number;
  build: number; view: number; shaders: number; targets: number;
  passes: number;
}

const GUESS = { build: 5, view: 2, per: 1.2, passes: 40, first: 6, again: 4, usual: 25 };
type Costs = typeof GUESS;
type Phase = '' | 'build' | 'view' | 'pass' | 'first' | 'again';
const STORE = 'doorgen.costs3';
const CALM = 2;

export interface Want { targets?: boolean; hurry?: boolean }

function recall(): Costs {
  try {
    const c = JSON.parse(globalThis.localStorage?.getItem(STORE) ?? '{}'), out = { ...GUESS };
    for (const k of Object.keys(out) as (keyof Costs)[]) if (c[k] > 0 && c[k] < 2000) out[k] = c[k];
    return out;
  } catch { return { ...GUESS }; }
}

export class Estimate {
  private env: Any;
  readonly costs = recall();
  private frame = 1 / 60;
  private gaps: number[] = [];
  private last = 0;
  private seen = 0;
  private was: Phase = '';
  private n = 0;
  private from = 0;
  private hurried = true;
  private woken = 0;
  private wakes = 0;
  readonly more = new Set<(w: Want) => number>();

  constructor(env: Any) { this.env = env; }

  private get K(): Any { return (globalThis as Any).__doorExt?.core?.keeper ?? null; }

  private phase(): Phase {
    const e = this.env, K = this.K, rig = e.indoor, A = rig?.ahead;
    if (!K || e.within || K.state !== 'preparing') return '';
    if (!rig) return 'build';
    if (!rig.rig?.envRT || (A && !A.view)) return 'view';
    if (A && !A.over) return 'pass';
    return this.woken ? 'again' : 'first';
  }

  private learn(k: keyof Costs, v: number) {
    if (v > 0 && Number.isFinite(v)) this.costs[k] = +(this.costs[k] * 0.4 + v * 0.6).toFixed(2);
  }

  watch(K: Any) {
    const tick = K.tick, settle = K.settle;
    if (typeof tick !== 'function') return;
    K.tick = (dt: number) => {
      this.follow();
      if (this.was) { this.n++; for (const h of K.holds ?? []) if (h.done) this.hurried = !!h.hurry || this.hurried; }
      try { return tick.call(K, dt); } finally { this.follow(); }
    };
    if (typeof settle === 'function') K.settle = () => { try { return settle.call(K); } finally { this.follow(); } };
  }

  private follow() {
    const K = this.K, ph = this.phase();
    if (ph === this.was) return;
    const e = this.env, A = e.indoor?.ahead, S = A?.stats, was = this.was, k = this.hurried ? 1 : CALM, n = this.n / k;
    if (was && !e.within && this.n > 0) {
      if (was === 'build') { if (e.indoor) this.learn('build', n); }
      else if (was === 'view') { if (!A || A.view) this.learn('view', this.n); }
      else if (was === 'pass') {
        if (A?.over && S) { this.learn('passes', S.passes); if (S.passes - this.from > 5) this.learn('per', (S.passes - this.from) / n); }
      } else if (K.up || (K.stats?.woken ?? 0) > this.wakes) { this.learn(was, this.n); this.woken++; }
      try { globalThis.localStorage?.setItem(STORE, JSON.stringify(this.costs)); } catch {   }
    }
    if (e.within) this.woken++;
    this.was = ph; this.n = 0; this.hurried = false; this.from = S?.passes ?? 0; this.wakes = K.stats?.woken ?? 0;
  }

  tick() {
    const now = performance.now();
    if (this.last) {
      const d = (now - this.last) / 1000;
      if (d > 0 && d < 2) {
        this.gaps.push(Math.min(d, 0.25));
        if (this.gaps.length > 20) this.gaps.shift();
        const g = [...this.gaps].sort((x, y) => x - y);
        this.frame = g[g.length >> 1];
        if (++this.seen % 120 === 0 && this.seen <= 1200) this.costs.usual = +(this.seen === 120 ? this.frame * 1000 : Math.min(this.costs.usual, this.frame * 1000)).toFixed(1);
      }
    }
    this.last = now;
  }

  of(w: Want = {}): Left {
    const e = this.env, K = this.K, rig = e.indoor, A = rig?.ahead, targets = w.targets !== false, C = this.costs, k = w.hurry ? 1 : CALM;
    const out: Left = { total: 0, build: 0, view: 0, shaders: 0, targets: 0, passes: 0 };
    if (e.within || (!rig && !e.offer && !e.ahead)) return out;
    const usual = Math.min(this.frame, C.usual / 1000);
    let at = 0;
    const secs = (n: number) => { let t = 0; for (let i = 0; i < n; i++, at++) t += usual + (this.frame - usual) * Math.exp(-at / 30); return t; };
    const one = (p: Exclude<Phase, '' | 'pass'>, m = 1) => secs(Math.max(1, Math.round(C[p] * m - (this.was === p ? this.n : 0))));
    if (!rig) out.build = one('build', k);
    if (!rig || !rig.rig?.envRT || (A && !A.view)) out.view = one('view');
    if (targets) {
      if (rig ? !!A && !A.over : !!e.ahead) {
        const done = A?.stats?.passes ?? 0, todo = A?.todo?.length ?? 0;
        out.passes = Math.round(Math.max(todo, C.passes - done, 1));
        const did = this.was === 'pass' ? done - this.from : 0, seen = did > 2 ? Math.min(1, did / 12) : 0;
        const per = (C.per / k) * (1 - seen) + (seen ? (did / Math.max(1, this.n)) * seen : 0);
        out.shaders = secs(Math.min(600, Math.ceil(out.passes / per)));
      }
      if (!K?.up) out.targets = one(this.woken ? 'again' : 'first');
    }
    out.total = out.build + out.view + out.shaders + out.targets;
    for (const f of this.more) { try { out.total += Math.max(0, +f(w) || 0); } catch {   } }
    return out;
  }

  lend(h: Any, w: Want) {
    if (!h || typeof h !== 'object' || h.__left || !Object.isExtensible(h)) return h;
    const was = Object.getOwnPropertyDescriptor(h, 'left') ?? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(h), 'left');
    const theirs = () => { try { return +(was ? (was.get ? was.get.call(h) : was.value) : 0) || 0; } catch { return 0; } };
    let want = w.targets !== false, hurry = !!w.hurry, open = true, turn = 0;
    const follow = (p: Any) => {
      const t = ++turn; open = true;
      const end = () => { if (t === turn) open = false; };
      Promise.resolve(p).then(end, end);
      return p;
    };
    follow(h.ready);
    const { hurry: faster, release, targets } = h;
    try {
      if (typeof faster === 'function') h.hurry = () => { hurry = true; return faster.call(h); };
      if (typeof release === 'function') h.release = () => { turn++; open = false; return release.call(h); };
      if (typeof targets === 'function') h.targets = (on: boolean) => { want = !!on; const p = targets.call(h, on); return follow(p ?? h.ready); };
      Object.defineProperty(h, 'left', {
        configurable: true, enumerable: true,
        get: () => {
          if (!open && !(typeof h.wants === 'boolean' && theirs() > 0)) return 0;
          const L = this.of({ targets: typeof h.wants === 'boolean' ? h.wants : want, hurry }), t = theirs();
          return Math.max(t, L.total - L.targets + Math.max(t, L.targets));
        },
      });
      Object.defineProperty(h, '__left', { value: true });
    } catch {   }
    return h;
  }
}
