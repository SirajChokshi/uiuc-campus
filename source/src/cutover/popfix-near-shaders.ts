

import { codeLength } from '../core/hillclimb/sweep/sweep-heap-shaders.ts';
import { pacingOf } from '../core/pipelines.ts';
import { latecomers, type IndoorView } from '../core/seamless/indoor-view.ts';
import { intentOf } from '../core/spawn-guard.ts';
import type { Ctx } from '../core/types.ts';
import { covered } from '../core/warmup.ts';
import { TRIP_NEAR } from '../modules/homes/preload.ts';
import { NEARBY } from '../modules/homes/seamless/popfix-near.ts';
import { cut, type Any } from './api.ts';
import { ledger } from './doorprep-binds.ts';
import { Builder, buildable, drawable, learn, outdoors } from './exitwarm-build.ts';
import { Payer } from './exitwarm-pay.ts';
import { asking, binder } from './stall-limit.ts';

export const WAIT = 3000, DRAWN = 400;
export const GLASS = 100;
const LONGEST = 15000, AFTER = 3000;
const SLICE = 200, LATER = 25, POLL = 10;

const nap = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });

export const besideStats = { trips: 0, meshes: 0, built: 0, made: 0, failed: 0, waits: 0, ms: 0, most: 0, late: 0, glassLate: 0, spared: 0, bound: 0 };

interface Mesh { mat: Any; pipes: Set<Any>; seen: boolean; at: number }
interface Trip { x: number; z: number; homes: Set<Any>; held: Set<Any>; judged: boolean; since: number; lifted: number; spent: number; glass: number }

const glazed = (m: Any) => m.material.transparent === true || m.material.transmission > 0;

export function meshesOf(root: Any, cam: Any): Any[] {
  const out: Any[] = [];
  const walk = (o: Any) => {
    if (o !== root && !o.visible) return;
    if (drawable(o, cam) && o.count !== 0 && !o.geometry.indirect && !String(o.name).startsWith('shadow_')) out.push(o);
    for (const k of o.children) walk(k);
  };
  walk(root);
  return out.sort((a, b) => +glazed(a) - +glazed(b));
}

export function levelsFor(e: Any, x: number, z: number): Any[] {
  const i = e.pick(e.away(x, z)), k = Math.max(1, i), out: Any[] = [];
  const fine = e.lods[0]?.obj;
  const near = e.lods[k]?.obj;
  if (fine && e.shown === fine) return [fine];
  if (near) out.push(near);
  if (e.shown && !out.includes(e.shown)) out.push(e.shown);
  if (fine && i === 0 && e.hifi && !out.includes(fine)) out.push(fine);
  if (!out.length) {
    const any = e.lods.find((l: Any) => l.obj)?.obj;
    if (any) out.push(any);
  }
  return out;
}

export class BesideShaders {
  private ctx: Ctx;
  private env: Any;
  private r: Any;
  private b: Builder;
  private pay: Payer;
  private view: IndoorView | null = null;
  private meshes = new WeakMap<object, Mesh>();
  private trip: Trip | null = null;
  private running = false;
  private off = false;
  private mine = new WeakSet<object>();
  private now: Mesh | null = null;
  private later = false;
  private frames = 0;
  private joined = false;
  private heard = new WeakSet<object>();
  private kept = new WeakSet<object>();
  private waiting = new Set<Any>();

  static of(ctx: Ctx) {
    const env: Any = ctx.services.env;
    return env?.movers?.target && buildable(ctx.renderer) ? new BesideShaders(ctx, env) : null;
  }

  private constructor(ctx: Ctx, env: Any) {
    this.ctx = ctx; this.env = env; this.r = ctx.renderer;
    this.b = new Builder(this.r, ctx.scene, ctx.camera);
    this.pay = new Payer(this.r.backend, cut.notes.doorprep ? ledger : null);
    this.b.asks = (p) => { this.now?.pipes.add(p); if (!this.later) binder.beside([p]); };
    binder.outdoors = () => this.expects();
  }

  private get pace(): Any { return pacingOf(this.r); }

  private expects() {
    const t = this.trip;
    return !!t && !this.off && t.lifted === Infinity && performance.now() - t.since < LONGEST && !this.env.within && this.homes().length > 0;
  }

  expect(x: number, z: number) {
    if (this.off || intentOf(this.ctx, x, z) === 'indoor') return;
    const was = this.trip;
    if (was && was.lifted === Infinity && Math.hypot(was.x - x, was.z - z) < 20) { was.x = x; was.z = z; return; }
    const homes = new Set<Any>();
    for (const o of this.ctx.scene.children as Any[]) {
      const e = o.detailOf;
      if (!e?.lods || !e.beside || !e.ahead?.on) continue;
      const d = e.away(x, z), i = e.pick(d);
      if (d < NEARBY.reach && i >= 0 && i < e.lods.length - 1 && !e.detail.arrivesAt(x, z, TRIP_NEAR)) homes.add(e);
    }
    if (!homes.size) { this.end(); return; }
    this.trip = { x, z, homes, held: new Set(), judged: false, since: performance.now(), lifted: Infinity, spent: 0, glass: 0 };
    besideStats.trips++;
    for (const e of homes) { this.keepMiddle(e); this.hear(e); }
    this.start();
  }

  private adopt() {
    const t = this.trip;
    for (const o of this.ctx.scene.children as Any[]) {
      const e = o.detailOf, at = e?.beside?.at;
      if (!at) continue;
      if (t) t.homes.add(e);
      else {
        this.trip = { x: at.x, z: at.z, homes: new Set([e]), held: new Set(), judged: false, since: performance.now(), lifted: Infinity, spent: 0, glass: 0 };
        besideStats.trips++;
        this.adopt();
        this.start();
        return;
      }
    }
  }

  private homes(): Any[] {
    const t = this.trip;
    if (!t) return [];
    return [...t.homes].filter((e) => {
      if (e.here || e.trip?.until === Infinity) return false;
      if (t.lifted !== Infinity) return true;
      if (e.beside.at) { t.held.add(e); return true; }
      return !t.held.has(e) && !t.judged;
    });
  }

  private start() {
    if (!this.joined && this.pace) {
      this.joined = true;
      const pace = this.pace, self = this, proto = Object.getPrototypeOf(pace), wait = proto?.wait;
      pace.follow(() => { this.frames++; });
      const P = this.r._pipelines, get = P?.getForRender;
      if (typeof get === 'function') P.getForRender = function (this: Any, ro: Any, ...a: Any[]) {
        const p = get.call(this, ro, ...a);
        const k = p && self.trip && !self.now && ro.camera === self.ctx.camera && !self.env.within && !self.r._precompilationState ? self.meshes.get(ro.object) : undefined;
        if (k && k.mat === ro.material && self.outdoor(ro) && k.pipes.has(p)) k.seen = true;
        else if (k && k.mat === ro.material && self.outdoor(ro)) {
          if (!k.seen) k.pipes.clear();
          k.seen = true; k.pipes.add(p); k.at = -1;
          binder.beside([p]);
        }
        return p;
      };
      if (typeof wait === 'function') proto.wait = function (this: Any, ro: Any) {
        if (this === pace && self.trip && self.meshes.has(ro.object) && (self.ready(ro.object) || !self.meshes.get(ro.object)!.pipes.size)) return false;
        return wait.call(this, ro);
      };
    }
    if (this.running) return;
    this.running = true;
    void this.work().catch((e) => { this.fail(e); }).finally(() => { this.running = false; });
  }

  private fail(e: unknown) {
    this.off = true; besideStats.failed++;
    this.pay.drop();
    this.end();
    console.warn('[popfix] shaders of the home beside a landing are left to its draws', e);
  }

  lift() {
    if (this.trip && this.trip.lifted === Infinity) this.trip.lifted = performance.now();
    binder.resume();
  }

  private end() {
    this.trip = null;
    const q = this.ctx.services.player?.position, waiting = [...this.waiting];
    this.waiting.clear();
    if (q) for (const e of waiting) e.stream(q.x, q.z);
    binder.resume();
  }

  private async work() {
    while (this.trip) {
      const t = this.trip, now = performance.now();
      if ((now - t.lifted > AFTER && this.pace?.mode !== 'warm') || now - t.since > NEARBY.most || (this.env.within && t.lifted !== Infinity)) { this.end(); break; }
      this.spare();
      for (const e of this.homes()) { this.keepMiddle(e); this.hear(e); }
      const more = this.build();
      void this.pay.tick(t.lifted === Infinity ? 'covered' : 'leave', true);
      this.letThrough();
      for (const e of this.homes()) {
        const fine = e.lods[0].obj;
        if (!this.waiting.has(e)) continue;
        if (fine && e.shown !== fine && this.cuts(e) && !this.whole(fine)) continue;
        this.waiting.delete(e);
        if (e.beside.at) e.stream(t.x, t.z);
        else { const q = this.ctx.services.player?.position; if (q) e.stream(q.x, q.z); }
      }
      await nap(more ? 0 : POLL);
    }
    this.pay.drop();
  }

  private cuts(e: Any) { return (this.trip!.lifted === Infinity && !!e.beside.at) || this.pace?.mode === 'warm'; }

  private keepMiddle(e: Any) {
    if (this.kept.has(e) || e.lods.length < 3 || !e.hifi || typeof e.show !== 'function') return;
    this.kept.add(e);
    const show = e.show;
    e.show = (o: Any) => {
      const t = this.trip, mid = e.lods[1].obj;
      if (o && mid && o === e.lods[0].obj && t && t.homes.has(e) && this.cuts(e) && !e.here && !e.trip && !this.env.within && !this.off
        && !this.whole(o)) { this.waiting.add(e); return show.call(e, mid); }
      this.waiting.delete(e);
      return show.call(e, o);
    };
  }

  private hear(e: Any) {
    for (const l of e.lods) {
      if (!l.load || l.obj || this.heard.has(l.load)) continue;
      this.heard.add(l.load);
      Promise.resolve(l.load).then(() => {
        if (!this.trip || this.off) return;
        try { this.build(); } catch (err) { this.fail(err); }
      }, () => {});
    }
  }

  private whole(root: Any) { return this.list(root).every((m) => glazed(m) || this.ready(m)); }

  private roots(e: Any): Any[] { return levelsFor(e, this.trip!.x, this.trip!.z); }

  private list(root: Any): Any[] { return meshesOf(root, this.ctx.camera); }

  private owed(root: Any) { return this.list(root).filter((m) => this.meshes.get(m)?.mat !== m.material); }

  private free() { const r = this.r; return !r._precompilationState && !r._currentRenderContext && !r._isDeviceLost && !!this.pace && this.pace.mode !== 'off'; }

  private found = (p: Any, rank: number) => {
    const f = this.b.fit(p);
    if (!f || !this.b.made(p)) return;
    this.pay.want(p, codeLength(p.vertexProgram) + codeLength(p.fragmentProgram), f, rank);
  };

  private outdoor(ro: Any) {
    const rc = ro.context ?? this.r._currentRenderContext;
    return !rc || this.r.backend.utils.getCurrentColorFormats(rc).length === 1;
  }

  private build(): boolean {
    if (!this.free()) return false;
    const todo: [Any, number][] = [];
    for (const e of this.homes()) for (const root of this.roots(e)) {
      const owed = this.owed(root);
      if (!owed.length) continue;
      const later = root === e.lods[0].obj && e.shown !== root && e.lods[1]?.obj ? 1 : 0;
      if (later && (!this.cuts(e) || !this.done() || this.list(e.lods[1].obj).some((m) => !this.ready(m)))) continue;
      root.updateWorldMatrix(true, true);
      for (const m of owed) todo.push([m, later]);
    }
    todo.sort((a, b) => a[1] - b[1]);
    if (!todo.length) return false;
    const t0 = performance.now();
    outdoors(this.ctx, this.env, () => {
      this.view ??= learn(this.r, this.ctx.scene, this.ctx.camera, this.env.movers.target);
      if (!this.view) throw new Error('no outdoor view');
      asking.beside = true;
      try {
        this.b.within(this.view, this.found, (one) => {
          while (todo.length) {
            const [m, rank] = todo.shift()!;
            this.now = { mat: m.material, pipes: new Set(), seen: false, at: -1 };
            this.meshes.set(m, this.now);
            besideStats.meshes++;
            this.later = rank > 0;
            asking.beside = !this.later;
            one(m, rank);
            if (performance.now() - t0 > (rank ? LATER : SLICE)) break;
          }
        });
      } finally { asking.beside = false; this.now = null; this.later = false; }
    });
    const { built, made, failed } = this.b.stats;
    Object.assign(besideStats, { built, made, failed });
    return todo.length > 0;
  }

  private settled(p: Any) { const d = this.r.backend.get(p); return !!d.pipeline || !!d.error; }

  private ready(m: Any) {
    const k = this.meshes.get(m);
    if (!k || k.mat !== m.material) return false;
    if (!k.pipes.size) return !!this.pace?.shown?.has(m) || !!this.pace?.failed?.has(m) || (k.at >= 0 && this.frames > k.at + 1);
    for (const p of k.pipes) if (!this.settled(p)) return false;
    return true;
  }

  private letThrough() {
    for (const m of this.shownMeshes()) {
      const k = this.meshes.get(m);
      if (k && k.at < 0 && (!k.pipes.size || this.ready(m))) k.at = this.frames;
    }
  }

  private drawn(m: Any) {
    const P = this.pace, k = this.meshes.get(m);
    if (!k || k.at < 0) return false;
    if (P.held?.get(m) === P.frames && !P.shown?.has(m)) return false;
    return P.shown?.has(m) || P.failed?.has(m) || this.frames > k.at;
  }

  private spare() {
    const held = latecomers.held;
    if (!held || this.mine.has(held) || this.env.within) return;
    const scene = this.ctx.scene;
    const mine = (o: Any) => {
      if (!held(o)) return false;
      if (!this.trip || this.env.within) return true;
      let q = o;
      while (q.parent && q.parent !== scene) q = q.parent;
      if (!this.trip.homes.has(q.detailOf)) return true;
      besideStats.spared++;
      return false;
    };
    this.mine.add(mine);
    latecomers.held = mine;
  }

  private shownMeshes(): Any[] { return this.homes().flatMap((e) => (e.shown ? this.list(e.shown) : [])); }

  private solid() { return this.shownMeshes().every((m) => glazed(m) || this.ready(m)); }

  private done() { return this.shownMeshes().every((m) => this.ready(m)); }

  wait(live: () => boolean): Promise<void> | null {
    if (this.off) return null;
    this.adopt();
    const t = this.trip, P = this.pace;
    if (!t || !P || this.env.within || !this.homes().length) return null;
    t.judged = true;
    if (!this.homes().length) { this.end(); return null; }
    const left = WAIT - t.spent;
    if (left <= 0) return null;
    const ms = this.shownMeshes();
    if (!ms.length) return null;
    this.letThrough();
    if (this.done() && ms.every((m) => this.drawn(m))) return null;
    if (this.solid() && t.glass >= GLASS && ms.every((m) => glazed(m) || this.drawn(m))) return null;
    return this.hold(t, left, live);
  }

  private async hold(t: Trip, left: number, live: () => boolean) {
    const t0 = performance.now(), end = t0 + left, on = () => live() && this.trip === t && !this.off && covered();
    besideStats.waits++;
    try {
      while (on()) {
        while (on() && !this.done() && performance.now() < end - DRAWN) {
          this.build();
          const solid = this.solid(), at = performance.now();
          if (solid && t.glass >= GLASS) break;
          await nap(POLL);
          if (solid) t.glass += performance.now() - at;
        }
        if (!this.solid()) { besideStats.late++; break; }
        this.letThrough();
        const by = Math.min(end, performance.now() + DRAWN);
        const drawn = () => this.shownMeshes().every((m) => (glazed(m) && !this.ready(m)) || this.drawn(m));
        while (on() && this.solid() && performance.now() < by && !drawn()) { this.letThrough(); await nap(POLL); }
        if (this.solid()) { if (!this.done()) besideStats.glassLate++; break; }
      }
    } catch (e) { this.fail(e); } finally {
      const took = performance.now() - t0;
      t.spent += took;
      besideStats.ms += Math.round(took);
      besideStats.most = Math.max(besideStats.most, Math.round(t.spent));
      besideStats.bound = this.pay.stats.bound;
    }
  }
}
