

import type { DxPart } from '../core/dx-sim8.ts';
import { yawFromDir } from '../core/geo.ts';
import { GROUP, refreshQueries, type RAPIER } from '../core/physics.ts';
import type { Ctx } from '../core/types.ts';
import { usualBuild, type BuildAhead, type BuildOpts, type Built } from '../modules/interiors/build.ts';
import { heldFloor } from '../modules/interiors/ewperf/inslice.ts';
import { SlicedBuild } from '../modules/interiors/ewperf/inslice-build.ts';
import { HeldSolids } from '../modules/interiors/ewperf/inslice-solids.ts';
import type { Doorway } from '../modules/interiors/ewperf/inwalk-door.ts';
import { Claim } from '../modules/interiors/ewperf/inwalk-engine.ts';
import { Held } from '../modules/interiors/ewperf/inwalk-hold.ts';
import { labelOf } from '../modules/interiors/ewperf/inwalk-intent.ts';
import type { Any } from './api.ts';
import { collide } from './collide.ts';

const REACH = 16;
const LOOK = 0.2, AGAIN = 1.5;
const TRIES = 3;
const SOLID = GROUP.ground | GROUP.static | GROUP.prop;

const kept = new WeakMap<Built, { o: BuildOpts; ahead: BuildAhead }>();
const staged = new WeakMap<object, Any>();
const built = new WeakMap<Built, { build: Any; st: Any; free: () => void }>();

const watched = new WeakSet<object>();
function remember(O: Any) {
  if (!O || watched.has(O) || typeof O.populate !== 'function') return;
  watched.add(O);
  const keep = (st: Any) => { if (st?.plan) staged.set(st.plan, st); return st; };
  for (const k of ['stage', 'staged']) {
    const f = O[k];
    if (typeof f === 'function') O[k] = function (...a: Any[]) { const p = f.apply(this, a); return Promise.resolve(p).then(keep); };
  }
  const populate = O.populate;
  O.populate = function (l: Any, npcs: Any) { if (l?.plan && !staged.has(l.plan)) staged.set(l.plan, { laid: { npcs } }); return populate.call(this, l, npcs); };
}

export function record() {
  const opts = new WeakMap<BuildAhead, BuildOpts>();
  usualBuild.keep = (o) => {
    remember(o.ctx.services.interiors);
    const solids = new HeldSolids(o.ctx.physics);
    solids.enable();
    const ahead = { solids };
    opts.set(ahead, o);
    return ahead;
  };
  usualBuild.built = (b, ahead) => { kept.set(b, { o: opts.get(ahead)!, ahead }); };
}

export class Adopt {
  private ctx: Ctx;
  private part: DxPart;
  private W: Any = null;
  private look = 0;
  private tried = new WeakMap<object, number>();
  private adopted: Any = null;
  private pending: Doorway[] = [];
  private unfunded = false;
  private trying: Any = null;
  private prompts = new Map<Doorway, Any>();
  private stats = { adopted: 0, lent: 0, kept: 0, refused: 0, doors: 0, ms: 0, worstMs: 0, why: '' };

  constructor(ctx: Ctx, part: DxPart) {
    this.ctx = ctx; this.part = part;
    part.stats = this.stats;
  }

  join(W: Any) {
    if (!W || W === this.W || typeof W.lend !== 'function' || typeof W.pair !== 'function') return;
    this.W = W;
    const O = W.O, me = this;
    remember(O);

    const tick = W.tick;
    W.tick = function (dt: number) {
      try { me.tick(dt); } catch (e) { me.fail(e); }
      return tick.call(this, dt);
    };
    const release = W.release;
    W.release = function () {
      const h = this.held;
      if (h?.state === 'inside' && h.live && h.build) {
        const b = h.live.built, free = b.dispose.bind(b), build = h.build, st = h.st, off = h.live.off;
        release.call(this);
        const end = off[off.length - 1];
        built.set(b, { build, st, free: () => { const i = off.indexOf(end); if (i >= 0) off.splice(i, 1); b.dispose = free; } });
      } else release.call(this);
      if (h && h === me.adopted) { me.adopted = null; me.pending = []; me.prompts.clear(); }
    };
    const lend = W.lend, covered = !!W.dxcoverYields;
    W.dxbackKeeps = () => me.part.on;
    W.lend = function (h: Any) {
      if (!me.part.on) return lend.call(this, h);
      if (covered) {
        const over = (k: Any, inner: (k: Any) => Promise<Any>) => me.lend(k, inner);
        W.dxbackOver = over;
        return Promise.resolve(lend.call(this, h)).finally(() => { if (W.dxbackOver === over) W.dxbackOver = null; });
      }
      return me.lend(h, lend);
    };
    const serial = O.serial;
    O.serial = function (fn: Any) {
      const h = W.held;
      if (!me.part.on || W.busy || W.lent || h?.state !== 'inside' || O.live !== h.live) return serial.call(this, fn);
      me.stats.kept++;
      if (W.now) W.close();
      return W.base.serial(fn);
    };
    const score = W.score;
    W.score = function (d: Doorway, inside: boolean, range: number) {
      const s = score.call(this, d, inside, range);
      return s < Infinity && inside && me.adopted && me.barred(d) ? Infinity : s;
    };
    const open = W.open;
    W.open = function (d: Doorway, inside: boolean) {
      if (inside && me.adopted && me.barred(d)) return false;
      return open.call(this, d, inside);
    };
    const press = W.press;
    W.press = function (old: () => void) {
      if (me.part.on && !W.held && W.O.live) try { me.look = 0; me.tick(0); } catch (e) { me.fail(e); }
      return press.call(this, old);
    };
    const nearest = W.nearest;
    W.nearest = function (inside: boolean, within: number) {
      const d = nearest.call(this, inside, within);
      return d && inside && me.adopted && me.other(d) ? null : d;
    };
    const cross = W.cross;
    W.cross = function (into: boolean) {
      const h = this.held, d = this.now;
      if (!h || h !== me.adopted || into || !d) return cross.call(this, into);
      return Promise.resolve(cross.call(this, into)).then(() => me.left(h, d));
    };
  }

  private fail(e: unknown) {
    console.warn('[dxback]', e);
    this.stats.why = 'failed';
    const l = this.W?.O.live;
    if (l) this.tried.set(l, Infinity);
    if (this.adopted && this.W.held === this.adopted && !this.W.busy) this.W.release();
    else if (this.trying && this.W.held === this.trying) { this.W.held = null; this.W.doors = []; this.W.kinds.release(); }
    this.trying = null;
  }

  private async lend(h: Any, lend: (h: Any) => Promise<Any>) {
    const W = this.W, release = W.release;
    let live: Any = null, fitted = false;
    const keep = () => {
      W.release = release;
      if (W.held === h && h.state === 'inside' && !h.f.under?.length && !W.O.site.far?.visit) { live = h.live; return; }
      release.call(W);
    };
    const take = h.take, own = Object.hasOwn(h, 'take');
    h.take = function () {
      fitted = W.doors.some((d: Doorway) => d.fitted);
      const l = take.call(this);
      if (own) h.take = take; else delete h.take;
      W.release = keep;
      return l;
    };
    let got: Any;
    try { got = await lend.call(W, h); } finally { if (own) h.take = take; else delete h.take; if (W.release === keep) W.release = release; }
    if (!live || W.held !== h) return got;
    W.asked = null; W.idle = -1; W.cool = 0;
    W.kinds.unlend();
    W.budget.rank('now');
    h.rushed = false; h.slicer.now = false;
    h.engine?.near(0);
    live.built.group.traverse((m: Any) => { if (m.isMesh) h.prep.mark(m); });
    this.adopted = h; this.unfunded = false;
    this.pending = fitted ? [] : W.doors.slice();
    if (!fitted) W.doors = [];
    else W.fitter.offer(W.doors, live.off);
    if (!W.doors.length && !this.pending.length) { this.no(live, 'door'); W.release(); }
    this.stats.lent++;
    this.stats.doors = W.doors.length;
    return live;
  }

  private tick(dt: number) {
    const W = this.W, O = W.O, l = O.live;
    if (this.adopted && W.lent && W.held === this.adopted) {
      if (l !== this.adopted.live) return;
      W.lent = false;
      if (O.site.far?.visit) { W.release(); return; }
    }
    if (!this.part.on) {
      if (this.adopted && W.held === this.adopted && !W.busy && !W.now?.way.held) W.release();
      return;
    }
    if (!l || !O.inside || O.hero || W.busy || W.elsewhere() || !W.walking()) return;
    if (this.adopted && this.pending.length) { this.fitPending(); return; }
    if (W.held || W.lent || (this.look -= dt) > 0) return;
    this.look = LOOK;
    if ((this.tried.get(l) ?? 0) > this.ctx.time) return;
    if (!this.near(l)) return;
    this.adopt(l);
  }

  private near(l: Any) {
    const p = this.ctx.services.player.position, P = l.plan;
    for (const e of P.exits) {
      const [x, z] = P.frame.toWorld(e.door.at[0], e.door.at[1]);
      if (Math.abs(x - p.x) < REACH && Math.abs(z - p.z) < REACH && Math.hypot(x - p.x, z - p.z) < REACH) return true;
    }
    return false;
  }

  private no(l: Any, why: string, again = Infinity) {
    this.tried.set(l, this.ctx.time + again);
    this.stats.refused++; this.stats.why = why;
  }

  private offers(t: Any) {
    const W = this.W, K = W.kinds, was = K.offered;
    K.offered = () => true;
    try { return W.offers(t, true); } finally { K.offered = was; }
  }

  private adopt(l: Any) {
    const W = this.W, O = W.O, id = l.R.b.id, f = l.plan.floor, p = this.ctx.services.player.position;
    const own = kept.get(l.built), had = built.get(l.built);
    if (!own && !had) return this.no(l, 'build');
    if (l.R.units.length || l.homes.length || f.under?.length || O.site.far?.visit || heldFloor(this.ctx)) return this.no(l, 'kind');
    if (l.plan.items.length !== l.defaults.length || l.plan.items.some((it: Any, i: number) => it !== l.defaults[i])) return this.no(l, 'edited');
    const list: Any[] = [];
    for (const t of O.shown.keys()) if (t.b.id === id && O.floorBehind(l.R, W.known(t.b, t.e)) === f && this.offers(t)) list.push(t);
    if (!list.length) return this.no(l, 'no door', 3);
    list.sort((a, b) => Math.hypot(a.at.x - p.x, a.at.z - p.z) - Math.hypot(b.at.x - p.x, b.at.z - p.z));
    if (!collide.stands(p.x, p.z) && collide.live) return this.no(l, 'street', AGAIN);

    const t0 = performance.now();
    const st = had?.st ?? { plan: l.plan, y: l.y, ways: l.ways, homes: l.homes, stairs: l.stairs, keep: l.keep, opts: l.opts, laid: staged.get(l.plan)?.laid ?? { npcs: [] } };
    let h: Any = null, t: Any = null;
    for (const q of list.slice(0, TRIES)) {
      h = new Held(this.ctx, O, W, id, W.known(q.b, q.e), W.budget.limits.slice, W.base.use, true);
      Object.assign(h, { R: l.R, f, st });
      if (!W.knows(h)) { W.kinds.release(); return this.no(l, 'unknown', AGAIN); }
      if ((f.basement || f.level < 0) && !W.lower(h)) continue;
      W.held = this.trying = h;
      if (W.usable(h)) { t = q; break; }
      W.held = null; W.doors = []; W.kinds.release();
    }
    if (!t) { W.held = this.trying = null; W.doors = []; W.kinds.release(); return this.no(l, 'door'); }

    const x = h.exit, at = h.inside(x), far = l.plan.frame.toWorld(x.door.at[0] + x.door.n[0] * 5, x.door.at[1] + x.door.n[1] * 5);
    const build = had?.build ?? new SlicedBuild(own!.o, { at, yaw: yawFromDir(far[0] - at[0], far[1] - at[1]), also: [l.plan.frame.toWorld(...x.spot)], kit: l.kit, sliceMs: h.slicer.budget, draw: false, slicer: h.slicer }, { built: l.built, ahead: own!.ahead });
    Object.assign(h, { live: l, build, kit: l.kit, atlas: l.atlas, owns: true, taken: true, state: 'inside' });
    const doors: Doorway[] = this.outside(h, () => W.doors.filter((d: Doorway) => W.fit(d)));
    if (!doors.length) {
      Object.assign(h, { live: null, build: null, atlas: null, owns: false, state: 'freed' });
      W.held = this.trying = null; W.doors = []; W.kinds.release();
      return this.no(l, 'street', 10);
    }
    if (had) { had.free(); built.delete(l.built); build.slicer = h.slicer; build.slicer.now = false; }
    this.adopted = h; this.trying = null; this.pending = [];
    W.doors = doors;
    h.quick.finish();
    h.engine = new Claim(true);
    h.engine.near(0);
    h.prep.aim(at, l.y, far);
    l.built.group.traverse((m: Any) => { if (m.isMesh) h.prep.mark(m); });
    W.level = 'now';
    this.unfunded = (W.later.get(id) ?? 0) > this.ctx.time || !W.admit(h);
    W.choice.set(t);
    W.idle = -1; W.cool = 0; W.asked = null;
    W.intent.set(null);
    W.soft?.warm();
    W.fitter.offer(doors, l.off);
    this.stats.adopted++; this.stats.doors = doors.length; this.stats.why = '';
    this.stats.ms = performance.now() - t0;
    this.stats.worstMs = Math.max(this.stats.worstMs, this.stats.ms);
  }

  private fitPending() {
    const W = this.W, h = this.adopted, p = this.ctx.services.player.position;
    if (collide.live && !collide.stands(p.x, p.z)) return;
    const list = this.pending;
    this.pending = [];
    const t0 = performance.now();
    W.doors = this.outside(h, () => list.filter((d) => W.fit(d)));
    this.stats.ms = performance.now() - t0;
    this.stats.worstMs = Math.max(this.stats.worstMs, this.stats.ms);
    this.stats.doors = W.doors.length;
    if (!W.doors.length) { this.no(h.live, 'street', 10); W.release(); return; }
    W.fitter.offer(W.doors, h.live.off);
  }

  private outside<T>(h: Any, fn: () => T): T {
    const ph = this.ctx.physics, b: Any = (this.ctx.services.player as Any).body, id = h.id, hidden = collide.isHidden(id);
    const off: RAPIER.Collider[] = [], under = b.underground, ghost = b.ghost;
    ph.world.forEachCollider((c) => {
      if (c.isEnabled() && ph.tagOf(c)?.kind?.startsWith('interior')) { c.setEnabled(false); off.push(c); }
    });
    try {
      if (hidden) collide.hide(id, false);
      b.underground = false; b.ghost = null;
      refreshQueries(ph);
      return fn();
    } finally {
      for (const c of off) if (c.isValid()) c.setEnabled(true);
      if (hidden) collide.hide(id, true);
      b.underground = under; b.ghost = ghost;
      refreshQueries(ph);
    }
  }

  private barred(d: Doorway) {
    const I: Any = this.ctx.interactions, l = this.adopted?.live;
    if (!I || !l) return false;
    let i = this.prompts.get(d);
    if (i === undefined) {
      const [x, z] = l.plan.frame.toWorld(d.exit.spot[0], d.exit.spot[1]);
      i = null;
      for (const q of I.items ?? []) if (q.reach?.also?.some((a: Any) => Math.hypot(a.x - x, a.z - z) < 0.05) && /^Leave\b/.test(labelOf(q))) { i = q; break; }
      this.prompts.set(d, i);
    }
    if (!i || !this.W.O.free()) return false;
    try { return (!!i.enabled && !i.enabled()) || !!I.withhold?.(i); } catch { return false; }
  }

  private other(d: Doorway) {
    const l = this.adopted.live, P = l.plan, p = this.ctx.services.player.position;
    const gap = (e: Any) => { const [x, z] = P.frame.toWorld(e.door.at[0], e.door.at[1]); return Math.hypot(x - p.x, z - p.z); };
    const mine = Math.min(gap(d.exit), Math.hypot(d.way.b.x - p.x, d.way.b.z - p.z));
    return P.exits.some((e: Any) => gap(e) < mine - 0.5 && !this.W.doors.some((q: Doorway) => q.exit === e));
  }

  private left(h: Any, d: Doorway) {
    const W = this.W;
    if (W.held !== h || h.state !== 'ready') return;
    this.prompts.clear();
    for (const t of W.O.shown.keys()) if (t.b.id === h.id && t.e === d.e) { W.choice.set(t); break; }
    if (this.unfunded) W.kept.judge(false);
    const w = d.way, b: Any = (this.ctx.services.player as Any).body;
    if (w.guide || w.across) return;
    const a = w.a, g = b.floorAt(a.x, a.y + 0.5, a.z, 1.2, GROUP.ground | GROUP.static);
    if (g && b.free(a.x, g.y, a.z, SOLID)) return;
    const s = b.findSpot?.(a.x, a.y, a.z, { max: 2 });
    if (s) W.P.safe = { x: s.x, y: s.y, z: s.z };
  }
}
