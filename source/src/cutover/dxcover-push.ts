

import { dx } from '../core/dx-sim7.ts';
import { yawForward } from '../core/geo.ts';
import { refreshQueries } from '../core/physics.ts';
import { labelOf, thresholdOfPrompt } from '../modules/interiors/ewperf/inwalk-intent.ts';
import { catchUp } from '../modules/interiors/hillclimb/walkin-quick-catch.ts';
import type { Any } from './api.ts';
import { Wait, markOf } from './dxcover-wait.ts';

export const cover = dx('cover');
const stats = cover.stats;
for (const k of ['waited', 'kept', 'pushed', 'retried', 'opened', 'stuck', 'led']) stats[k] ??= 0;
stats.mode = 'idle';
const count = (k: string) => { stats[k] = Number(stats[k] ?? 0) + 1; };

const MEANT = 0.15;
const AGAIN = 4;

const keyOf = (id: string, e: Any) => `${id}@${e.at[0].toFixed(1)},${e.at[1].toFixed(1)}`;

export function pushes(t: Any, p: Any, wx: number, wz: number) {
  const [nx, nz] = yawForward(t.e.yaw), dx = p.x - t.at.x, dz = p.z - t.at.z;
  const a = dx * nx + dz * nz, s = dz * nx - dx * nz;
  return a < 1.8 && a > -1 && Math.abs(s) < (t.e.width ?? 1.4) / 2 + 0.6 && -(wx * nx + wz * nz) >= 0.6 && Math.abs(p.y - t.at.y) < 2.5;
}

export function joinPush(W: Any) {
  if (!W || W.dxcoverPush || typeof W.await !== 'function' || typeof W.lend !== 'function') return;
  W.dxcoverPush = true;
  const O = W.O, ctx = W.ctx, K = W.kinds;
  let wait = new Wait(), waiting: Any = null, push = 0, pushedAt: Any = null, wall = 0;
  let last: { id: string; door: Any } | null = null, adopting: Any = null, kept: Any = null, keptDoors: Any[] | null = null, keptFor: Any = null, hidden = false;
  const retried = new Map<string, number>(), joined = new WeakSet<object>(), tried = new Set<string>(), asked = new WeakSet<object>();
  let still = 0, markX = 0, markZ = 0;

  const watch = (h: Any) => {
    if (!h || joined.has(h)) return;
    joined.add(h);
    const q = h.quick, was = q.givesUp.bind(q);
    q.givesUp = (t: number, engine = 0) => {
      if (!cover.on) return was(t, engine);
      if (waiting !== W.asked) { waiting = W.asked; wait = new Wait(); wall = performance.now(); count('waited'); }
      const now = performance.now(), dt = Math.max(0, (now - wall) / 1000);
      wall = now;
      const verdict = wait.step(dt, markOf(h, O.lib.models?.size ?? 0), h.state === 'ready');
      if (verdict === 'open') { if (h.engine?.pending) { h.engine.release(); count('opened'); } return false; }
      if (verdict === 'stuck') { count('stuck'); stats.mode = 'stuck'; return true; }
      stats.mode = 'wait';
      return false;
    };
  };

  const start = W.start;
  W.start = function (this: Any, t: Any, level: string) { start.call(this, t, level); last = this.held && { id: this.held.id, door: this.held.door }; if (last) { tried.add(keyOf(last.id, last.door)); tried.add(keyOf(last.id, t.e)); } watch(this.held); };

  const retry = (t: Any) => {
    const id = t.b.id, k = keyOf(id, t.e), at = retried.get(k) ?? -Infinity;
    if (ctx.time - at < AGAIN) return;
    retried.set(k, ctx.time);
    if (W.later.delete(id)) count('retried');
    for (const q of [k, keyOf(id, W.known(t.b, t.e))]) {
      const until = K.barred.get(q);
      if (until !== undefined && (until !== Infinity || !tried.has(q))) { K.barred.delete(q); count('retried'); }
    }
  };
  const meant = () => {
    const p = W.P.position, w = W.wish;
    let best: Any = null, low = Infinity;
    for (const t of O.shown.keys()) {
      if (Math.abs(t.at.x - p.x) > 4 || Math.abs(t.at.z - p.z) > 4 || !pushes(t, p, w.x, w.z)) continue;
      const d = Math.hypot(t.at.x - p.x, t.at.z - p.z);
      if (d < low) { low = d; best = t; }
    }
    return best;
  };
  const lead = (dir: number) => { W.startLead(dir); W.dxcoverLed = W.now; count('led'); };
  const askOut = (dt: number) => {
    const h = W.held, w = W.wish;
    if (h?.state !== 'inside' || O.live !== h.live || still < 0.4) { push = 0; return; }
    const d = W.nearest(true, 3);
    if (!d) { push = 0; return; }
    const g = d.way.guide, nx = g ? -g.in.nx : d.way.nx, nz = g ? -g.in.nz : d.way.nz;
    if (w.x * nx + w.z * nz < 0.6 || (push += dt) < MEANT) return;
    if (W.open(d, true)) { lead(1); }
    push = still = 0;
  };
  const ask = (dt: number) => {
    if (W.asked || W.lead || W.cool > 0 || W.wish.speed <= 0.3 || W.now?.way.held) { push = still = 0; return; }
    const p = W.P.position;
    if (Math.hypot(p.x - markX, p.z - markZ) < 0.03) still += dt; else { still = 0; markX = p.x; markZ = p.z; }
    if (O.inside) { askOut(dt); return; }
    if (O.walkIn?.now) { push = 0; return; }
    const t = meant();
    if (!t) { push = 0; return; }
    if (t !== pushedAt) { pushedAt = t; push = 0; }
    if ((push += dt) < MEANT) return;
    const h = W.held;
    if (h?.id === t.b.id && h.state === 'ready' && W.doorOf(t)) {
      const d = W.doorOf(t);
      if (W.now === d && still < 0.4) return;
      if (!h.covers(d.exit) || h.engine?.pending) { h.need(d.exit); W.asked = { t, wait: 0, pushed: push, idle: 0 }; return; }
      if (push > 0.4 && W.open(d, false)) {
        W.intent.set(d); d.way.armed = true;
        if (!catchUp(d.way, p.x, p.z)) lead(-1); else count('led');
        push = still = 0;
      }
      return;
    }
    if (W.now || (h?.id === t.b.id && h.state !== 'ready' && W.choice.now === t)) return;
    retry(t);
    if (!W.offers(t, true)) return;
    if (h?.id === t.b.id && h.state !== 'ready' && !K.apart(h, t) && (!h.f || O.floorBehind(h.R, W.known(t.b, t.e)) === h.f)) {
      W.choice.set(t);
      W.asked = { t, wait: 0, pushed: push, idle: 0 };
      count('pushed');
      return;
    }
    const again = h?.id === t.b.id && h.state === 'ready' && keyOf(t.b.id, h.door) === keyOf(t.b.id, W.known(t.b, t.e));
    if (again && asked.has(h)) return;
    W.start(t, 'now');
    if (W.held && again) asked.add(W.held);
    W.asked = { t, wait: 0, pushed: push, idle: 0 };
    count('pushed');
  };

  const awaitWas = W.await;
  W.await = function (this: Any, dt: number) {
    if (!cover.on) return awaitWas.call(this, dt);
    try { ask(dt); } catch (e) { console.warn('[dxcover]', e); }
    watch(this.held);
    const A = this.asked, h = this.held;
    if (A && !A.dxRetried && (!h || (h.state === 'ready' && !this.doorOf(A.t)))) {
      A.dxRetried = true;
      const k = keyOf(A.t.b.id, A.t.e), own = keyOf(A.t.b.id, this.known(A.t.b, A.t.e));
      const other = !!last && last.id === A.t.b.id && keyOf(last.id, last.door) !== own;
      const passing = this.later.has(A.t.b.id) || [k, own].some((q) => K.barred.has(q) && K.barred.get(q) !== Infinity);
      if (other || passing) {
        retried.set(k, ctx.time);
        this.later.delete(A.t.b.id);
        for (const q of [k, own]) if (K.barred.get(q) !== Infinity || (other && !tried.has(q))) K.barred.delete(q);
        if (this.offers(A.t, true)) { this.start(A.t, 'now'); if (this.held) asked.add(this.held); count('retried'); }
      }
    }
    if (A && this.held?.state === 'ready') { const d = this.doorOf(A.t); if (d && !this.held.covers(d.exit)) this.held.need(d.exit); }
    awaitWas.call(this, dt);
    if (!this.asked && stats.mode === 'wait') stats.mode = 'idle';
  };

  const press = W.press;
  W.press = function (this: Any, old: () => void) {
    if (!cover.on) return press.call(this, old);
    if (O.inside) {
      if (press.call(this, old)) return true;
      const h = this.held;
      if (h?.state !== 'inside' || O.live !== h.live || !this.walking()) return false;
      const used = ctx.interactions.active.find((q: Any) => ctx.input.pressed(q.action))?.item;
      if (!used || !/^Leave\b/.test(labelOf(used))) return false;
      const d = this.nearest(true, 7);
      if (!d || !this.open(d, true)) return false;
      lead(1);
      return true;
    }
    const mem = O.memory, own = mem && Object.getOwnPropertyDescriptor(mem, 'mayWarm');
    const forced = !!mem && mem.mayWarm === false;
    if (forced) try { Object.defineProperty(mem, 'mayWarm', { configurable: true, get: () => true }); } catch {   }
    const I = ctx.interactions, used = I.active.find((q: Any) => ctx.input.pressed(q.action))?.item;
    const t = used && /^Enter\b/.test(labelOf(used)) ? thresholdOfPrompt(O.shown.keys(), used, (at) => I.at?.(at)) : null;
    if (t) retry(t);
    const h = this.held;
    if (t && h?.id === t.b.id && h.state === 'ready' && !this.doorOf(t) && this.offers(t, true) && keyOf(t.b.id, h.door) !== keyOf(t.b.id, this.known(t.b, t.e))) { this.start(t, 'now'); if (this.held) asked.add(this.held); }
    try { return press.call(this, old); } finally {
      if (forced) { if (own) Object.defineProperty(mem, 'mayWarm', own); else delete mem.mayWarm; }
    }
  };

  const fade = W.fade;
  W.fade = function (this: Any, t: Any, old?: () => void) {
    const h = this.held;
    if (cover.on && h?.id === t.b.id && h.f && !h.over) {
      kept = h; keptFor = t; hidden = false;
      keptDoors = h.state === 'ready' ? [...this.doors] : null;
      const d = keptDoors?.find((q: Any) => q.e === t.e) ?? keptDoors?.[0];
      if (d) this.shells.before(d, true);
    }
    fade.call(this, t, old);
    if (!this.lent) { kept = keptDoors = keptFor = null; }
  };
  const B = ctx.services.buildings, hide = B?.setHidden;
  if (hide) B.setHidden = function (this: Any, id: string, on: boolean) {
    if (kept && kept.id === id) {
      if (on && !keptDoors && W.held === kept && W.doors.length) fitKept();
      hidden = on;
    }
    return hide.call(this, id, on);
  };
  const fitKept = () => {
    keptDoors = [];
    const back = hidden && !!hide;
    try {
      if (back) { hide.call(B, kept.id, false); refreshQueries(ctx.physics); }
      if (W.doors.length) keptDoors = W.doors.filter((d: Any) => d.fitted || W.fit(d));
    } catch (e) { console.warn('[dxcover]', e); } finally {
      if (back) { hide.call(B, kept.id, true); refreshQueries(ctx.physics); }
    }
    const d = keptDoors!.find((q: Any) => q.e === keptFor.e) ?? keptDoors![0];
    if (d) W.shells.before(d, true);
  };
  const usable = W.usable;
  W.usable = function (this: Any, h: Any) {
    const ok = usable.call(this, h);
    if (ok && h === kept && !keptDoors) fitKept();
    return ok;
  };
  const lend = W.lend;
  const lendKept = async (h: Any, inner: (h: Any) => Promise<Any>, back: boolean) => {
    if (!cover.on || h !== kept) return inner(h);
    W.budget.rank('now');
    const ok = await h.rush();
    if (W.held !== h) return null;
    if (ok && !keptDoors) fitKept();
    if (back) {
      const doors = keptDoors, to = keptFor;
      if (ok && doors?.length) W.doors = doors;
      const live = await inner(h);
      if (W.held === h && live && W.doors.length) {
        adopting = h;
        W.kept.end();
        h.arrived();
        const d = W.doorOf(to) ?? W.doors[0];
        if (!W.shells.crossing) W.shells.before(d, true);
        W.shells.arrive();
        count('kept'); stats.mode = 'kept';
      }
      kept = keptDoors = keptFor = null;
      return live;
    }
    if (!ok || !keptDoors?.length) { const live = ok ? h.take() : null; W.release(); return live; }
    return keep(h);
  };
  W.lend = (h: Any) => {
    const over = W.dxbackOver;
    W.dxbackOver = null;
    const inner = (k: Any) => lend.call(W, k);
    return over ? lendKept(h, (k) => over(k, inner), true) : lendKept(h, inner, !!W.dxbackKeeps?.());
  };
  W.dxcoverYields = true;
  const keep = (h: Any) => {
    const live = h.take();
    adopting = h;
    W.doors = keptDoors;
    W.lent = false; W.cool = 0;
    W.kinds.unlend();
    W.kept.end();
    h.arrived();
    W.idle = -1;
    W.fitter.offer(W.doors, live.off);
    const d = W.doorOf(keptFor) ?? W.doors[0];
    if (!W.shells.crossing) W.shells.before(d, true);
    W.shells.arrive();
    kept = keptDoors = keptFor = null;
    count('kept'); stats.mode = 'kept';
    return live;
  };
  const release = W.release;
  W.release = function (this: Any) { adopting = kept = keptDoors = keptFor = null; release.call(this); };
  const tick = W.tick;
  W.tick = function (this: Any, dt: number) {
    if (adopting) {
      if (this.held === adopting && O.live !== adopting.live && O.fading) { this.wish.seen = false; return; }
      if (this.held === adopting && O.live === adopting.live) try { for (const q of this.doors) if (q.way.guide) this.fitter.mend?.(q, q.way.guide, true); } catch (e) { console.warn('[dxcover]', e); }
      adopting = null;
    }
    tick.call(this, dt);
    if (this.dxcoverLed && (!cover.on || !this.lead || this.now !== this.dxcoverLed)) this.dxcoverLed = null;
  };

  const handOver = W.handOver;
  W.handOver = function (this: Any, d: Any) {
    if (cover.on && this.held && this.now === d && !this.busy) {
      const into = this.held.state !== 'inside', g = d.way.guide, p = this.P.position;
      const near = g ? Math.hypot(g.leg(!into).x - p.x, g.leg(!into).z - p.z) < 3.5 : d.way.held;
      if (near && (!into || this.kinds.open(d))) {
        if (g) { d.way.held = true; g.due = true; }
        count('led');
        void this.cross(into);
        return;
      }
      if (into) for (const t of O.shown.keys()) if (t.b.id === d.b.id && t.e === d.e) { this.close(); this.cool = 1.5; this.fade(t); return; }
    }
    handOver.call(this, d);
  };
}
