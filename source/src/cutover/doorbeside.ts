

import type { Threshold } from '../modules/interiors/hillclimb/walkin-api.ts';
import { bound, type Mover as Walking } from '../modules/interiors/ewperf/inwalk-pick.ts';
import { goalOf, leadsTo, turnIn } from '../modules/interiors/hillclimb/walkin-quick-intent.ts';
import type { Any } from './api.ts';
import { reach, type Gate } from './dxgenlight-pick.ts';

const RANGE = 36;
const LOOK = 0.25;
export const OUT = 8;
export const KEPT = 16, WARN = 3.5;

export const besideStats = { meant: 0, leaving: 0, marked: 0, spared: 0, avoided: 0, compiles: 0, built: 0, failed: 0 };

export interface Compiles { loads: number; live: number }

interface Authored { g: Gate; y: number; t: Threshold | null; id: string }

const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const gateOf = (t: Threshold): Gate => ({ x: t.at.x, z: t.at.z, nx: -Math.sin(t.e.yaw), nz: -Math.cos(t.e.yaw), half: Math.min(t.e.width ?? 1.4, 3) / 2, main: !!t.e.main });

export const leaves = (out: number, d: number, speed: number) => out < OUT && d > Math.max(KEPT, speed * WARN);

export class Beside {
  private W: Any; private ctx: Any;
  private covers: (spec: Any, at: [number, number]) => boolean;
  private known = new WeakMap<Threshold, boolean>();
  private shown: Authored[] = [];
  private list: Authored[] = [];
  private scanned: unknown = null; private size = -1; private at = -Infinity; private x = 0; private z = 0;
  private hosted: unknown = null;
  private wasIn: Any = null;
  private out: { x: number; z: number } | null = null;
  private spared = new Set<string>();
  private compiles: Compiles;
  private owed = new Map<string, { live: number; at: { x: number; z: number } }>();
  private settled: number[] = [];
  private most = 0; private began = -1; private loads = 0; private older = 0;
  private chooser: Any = null;
  private marking = false;
  private off = false;

  constructor(W: Any, covers: (spec: Any, at: [number, number]) => boolean, compiles: Compiles = { loads: 0, live: 0 }) {
    this.W = W; this.ctx = W.ctx; this.covers = covers; this.compiles = compiles;
    this.join();
  }

  authored(t: Threshold) {
    const v = this.known.get(t);
    if (v !== undefined) return v;
    const is: boolean = this.W.O.heroes.has(t.b.id) && !this.W.kinds.leads(t.b, t.e);
    this.known.set(t, is);
    return is;
  }

  private foreign(t: Threshold) { return this.authored(t) && !this.W.doors?.some((d: Any) => d.e === t.e); }

  private doors(): Authored[] {
    const O = this.W.O, p = this.ctx.services.player.position, now = this.ctx.time ?? 0, hosted = this.W.kinds.host?.near?.() ?? [];
    const stale = this.scanned !== O.scanned || this.size !== O.shown.size || now - this.at > LOOK || Math.hypot(p.x - this.x, p.z - this.z) > 4;
    if (!stale && hosted === this.hosted) return this.list;
    if (stale) {
      this.scanned = O.scanned; this.size = O.shown.size; this.at = now; this.x = p.x; this.z = p.z;
      this.shown = [];
      for (const t of O.shown.keys() as Iterable<Threshold>) {
        if (Math.abs(t.at.x - p.x) > RANGE || Math.abs(t.at.z - p.z) > RANGE || !this.authored(t) || O.site.closed(t.b.id, t.e)) continue;
        this.shown.push({ g: gateOf(t), y: t.at.y, t, id: t.b.id });
      }
    }
    this.hosted = hosted;
    this.list = this.shown.slice();
    for (const d of hosted) {
      if (Math.abs(d.at.x - p.x) > RANGE || Math.abs(d.at.z - p.z) > RANGE) continue;
      this.list.push({ g: { x: d.at.x, z: d.at.z, nx: d.nx, nz: d.nz, half: Math.min(d.width ?? 1.4, 3) / 2 }, y: d.at.y, t: null, id: d.building?.id ?? '' });
    }
    return this.list;
  }

  follow() {
    const O = this.W.O, p = this.ctx.services.player?.position;
    if (!p) return;
    if (this.began >= 0) {
      const most = Math.max(this.most, this.compiles.live, this.began + this.compiles.loads - this.loads);
      if (most > this.most) { this.most = most; this.count(); }
      if (!this.W.held || this.W.held.state === 'ready' || this.W.held.state === 'inside') this.began = -1;
    }
    if (this.owed.size) for (const [id, o] of this.owed) if (O.hero || gap(o.at, p) > RANGE) { this.settled.push(o.live); if (this.settled.length > 64) { this.settled.shift(); this.older++; } this.owed.delete(id); }
    if (O.inside || O.hero) { this.wasIn = O.hero ?? null; this.out = null; return; }
    if (this.wasIn) {
      const exits: Any[] = this.wasIn.spec?.exits ?? [];
      this.wasIn = null;
      if (exits.some((x) => Math.hypot(x.at.at[0] - p.x, x.at.at[1] - p.z) < OUT)) this.out = { x: p.x, z: p.z };
    } else if (this.out && gap(this.out, p) >= OUT) this.out = null;
  }

  private goalInside(t: Threshold) {
    const goal = goalOf(this.ctx), O = this.W.O;
    if (!goal || !O.heroes.has(t.b.id)) return false;
    if (!goal.at.length) return goal.building === t.b.id;
    return goal.at.some(([x, z]) => {
      const h = O.site.pick(t.b.id, { at: [x, z] });
      return !!h && !h.broken && this.covers(h.spec, [x, z]);
    });
  }

  private goalAt(t: Threshold) {
    const goal = goalOf(this.ctx);
    return !!goal && leadsTo(goal, t) && !this.goalInside(t);
  }

  private spare(t: Threshold, why: 'meant' | 'leaving' | 'marked') {
    besideStats[why]++;
    if (!this.spared.has(t.b.id)) { this.spared.add(t.b.id); besideStats.spared++; }
    if (!this.owed.has(t.b.id)) { this.owed.set(t.b.id, { live: this.compiles.live, at: t.at }); this.count(); }
    return true;
  }

  private count() {
    let n = 0;
    for (const live of this.settled) n += Math.max(0, this.most - live);
    for (const { live } of this.owed.values()) n += Math.max(0, this.most - live);
    besideStats.avoided = this.older + this.settled.length + this.owed.size;
    besideStats.compiles = n;
  }

  private yields(t: Threshold, s: number, speed: number, score: (g: Gate) => number, open?: (a: Authored) => boolean) {
    const W = this.W, p = this.ctx.services.player.position, host = W.kinds.host;
    if (W.held?.id === t.b.id) return false;
    const c = host?.now, w = W.wish;
    if (c && !c.inside && !this.out && c.door && w.speed > 0.3 && -(w.x * c.door.nx + w.z * c.door.nz) > 0.5) return this.spare(t, 'meant');
    if (this.out && leaves(gap(this.out, p), gap(t.at, p), speed) && !this.goalAt(t)) return this.spare(t, 'leaving');
    for (const a of this.doors()) {
      if (Math.abs(a.y - p.y) > 3) continue;
      const k = score(a.g);
      if (k === Infinity || k > s || (open && !open(a))) continue;
      return this.spare(t, 'meant');
    }
    return false;
  }

  private safe<T>(f: () => T, or: T): T {
    if (this.off) return or;
    try { return f(); } catch (e) { this.off = true; besideStats.failed++; console.warn('[doorbeside]', e); return or; }
  }

  private join() {
    const W = this.W, K = W.kinds, Q = W.quick;

    const elsewhere = K.elsewhere;
    K.elsewhere = (t: Threshold, s: number, m: Walking, far: number, still: number) =>
      elsewhere.call(K, t, s, m, far, still) || this.safe(() => this.yields(t, s, Math.hypot(m.vx, m.vz), (g) => bound(m, g, far, still)), false);

    const lacks = K.lacks;
    K.lacks = (h: Any, t: Threshold) => (h?.id === t.b.id && this.safe(() => this.foreign(t), false)) || lacks.call(K, h, t);
    const doorOf = W.doorOf;
    W.doorOf = (t: Threshold) => (this.safe(() => this.foreign(t), false) ? undefined : doorOf.call(W, t));
    const wait = W.await;
    W.await = (dt: number) => {
      if (!W.O.inside && this.safe(() => {
        if (W.asked && !W.asked.old && this.foreign(W.asked.t)) W.asked = null;
        return !W.asked && !!W.choice.now && this.foreign(W.choice.now);
      }, false)) {
        const c = W.choice.now;
        W.choice.now = null;
        try { return wait.call(W, dt); } finally { if (!W.choice.now && W.held) W.choice.now = c; }
      }
      return wait.call(W, dt);
    };

    if (Q?.host) {
      const offers = Q.host.offers;
      Q.host.offers = (t: Threshold) => offers(t) && !this.safe(() => {
        if (this.marking) return this.goalInside(t) && this.spare(t, 'marked');
        const p = this.ctx.services.player.position, w = W.wish;
        return this.yields(t, turnIn(gateOf(t), p.x, p.z, w.x, w.z), w.speed, (g) => turnIn(g, p.x, p.z, w.x, w.z));
      }, false);
      const marked = Q.marked;
      Q.marked = (far: number) => {
        this.marking = true;
        try {
          const t = marked.call(Q, far);
          return t && this.safe(() => this.foreign(t), false) ? null : t;
        } finally { this.marking = false; }
      };
    }

    const tick = W.tick;
    W.tick = (dt: number) => { this.safe(() => this.follow(), undefined); return tick.call(W, dt); };
    const start = W.start;
    W.start = (t: Threshold, level: string) => {
      this.spared.delete(t.b.id);
      this.owed.delete(t.b.id);
      besideStats.built++;
      this.began = this.compiles.live; this.loads = this.compiles.loads;
      this.count();
      return start.call(W, t, level);
    };
  }

  joinChooser(C: Any) {
    if (!C || C === this.chooser || C.W !== this.W || typeof C.best !== 'function') return;
    this.chooser = C;
    const best = C.best, before = C.before;
    C.before = (dt: number) => { this.safe(() => this.follow(), undefined); return before.call(C, dt); };
    C.best = (moving: boolean) => {
      const r = best.call(C, moving);
      if (!r.t) return r;
      const no = this.safe(() => {
        const W = this.W, m = C.m, L = W.budget.limits, far = W.steps?.on?.(m.x, m.z) ? 14 : Math.min(reach(m.speed), Math.max(L.far, L.keep - 6));
        return this.yields(r.t, r.s, moving ? m.speed : 0, (g) => C.score(g, moving, far), (a) => !a.t || C.open(a.t, a.g));
      }, false);
      return no ? { t: null, s: Infinity } : r;
    };
  }
}
