import * as THREE from 'three/webgpu';
import { pacingOf } from '../core/pipelines.ts';
import { FLIGHT, Preparer, Throttle, aheadOf, type AheadHost, type Preparation, type Request } from '../core/prepare-ahead.ts';
import { indoorView, type IndoorView } from '../core/seamless/indoor-view.ts';
import { aheadOfTrip } from '../core/seamless/tripnow-ahead.ts';
import type { Ctx } from '../core/types.ts';
import { covered } from '../core/warmup.ts';
import type { Any } from './api.ts';
import { homeHooks } from './inbind-hooks.ts';
import { steadyOrder } from './inbind-order.ts';
import type { Queue } from './inbind-queue.ts';
import { shadeOf, type ShadeView } from './inbind-shade.ts';




const HOLD = 4000, TURN = 30, HURRY = 8;
const AHEAD = 20000;
const nap = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });

const found: Record<string, Any> = (() => { try { return import.meta.glob(['../core/later-passes.ts'], { eager: true }); } catch { return {}; } })();

export interface Homes { stats: Record<string, number>; count(): void }

export function prepareHomes(ctx: Ctx, env: Any, queue: () => Queue | null): Homes | null {
  const r: Any = ctx.renderer;
  if (!r?.backend?.isWebGPUBackend || typeof env?.furnish !== 'function' || typeof env.ahead?.ready !== 'function' || typeof env.render !== 'function') return null;
  if (typeof r._pipelines?._getRenderPipeline !== 'function' || typeof r._getPrecompilationState !== 'function' || typeof r._renderContexts?.get !== 'function' || !(r._objects?._renderObjects instanceof Set)) return null;
  const stats: Record<string, number> = { homes: 0, twin: 0, homeBuilt: 0, homeMade: 0, homeMs: 0, homeWait: 0 };
  homeHooks.stats = stats;
  homeHooks.trips = true;
  homeHooks.share = true;
  steadyOrder(r, (THREE as Any).WGSLNodeBuilder);
  homeHooks.pass = () => {
    try {
      const pass = (env.indoor ?? env.furnish())?.rig?.post?.graph?.pass;
      pass?._setupRenderTarget?.(r);
      return pass;
    } catch (e) { console.warn('[inbind] no shared reflections for homes', e); return undefined; }
  };

  let A: Any = null, tried = false;
  homeHooks.ahead = () => {
    if (tried) return A;
    const P: Any = pacingOf(r);
    if (!P) return null;
    tried = true;
    if (aheadOf(r) || typeof P.track !== 'function' || typeof P.flight !== 'number') return null;
    try {
      A = host(ctx, env, P, queue, stats); stats.homes = 1;
    } catch (e) { stats.homes = -1; console.warn('[inbind] no preparation for homes', e); }
    return A;
  };
  return { stats, count() { if (A) { stats.homeBuilt = A.stats.built; stats.homeMade = A.stats.compiled; stats.homeMs = Math.round(A.stats.ms); } } };
}

export function indoors<T>(ctx: Ctx, env: Any, f: () => T): T {
  const g = env.indoor?.rig;
  if (env.within || !g?.sun?.light || !env.sun?.light || !env.host) return f();
  const { scene } = ctx, r: Any = ctx.renderer, h = env.host;
  const was = { q: env.q, atmo: env.atmo, sky: env.sky, sun: env.sun, fx: env.fx, post: env.post, envRT: env.envRT, envKey: env.envKey, bakedL: env.bakedL };
  const held = { preset: h.preset, atmo: h.atmo, sky: h.sky, sun: h.sun, post: h.post };
  const lit = r.lighting, fog = scene.fogNode, sky = scene.environment, parent = was.sun.light.parent;
  Object.assign(env, { q: g.q, atmo: g.atmo, sky: g.sky, sun: g.sun, fx: g.fx, post: g.post, envRT: g.envRT, envKey: g.envKey, bakedL: g.bakedL });
  Object.assign(h, { preset: g.q, atmo: g.atmo, sky: g.sky, sun: g.sun, post: g.post });
  if (parent) { parent.remove(was.sun.light); parent.add(g.sun.light); }
  r.lighting = g.lighting; scene.fogNode = g.fog;
  if (g.envRT) scene.environment = g.envRT.texture;
  try { return f(); } finally {
    if (parent) { parent.remove(g.sun.light); parent.add(was.sun.light); }
    Object.assign(env, was); Object.assign(h, held);
    r.lighting = lit; scene.fogNode = fog; scene.environment = sky;
  }
}

function host(ctx: Ctx, env: Any, P: Any, queue: () => Queue | null, stats: Record<string, number>): Preparer {
  const r: Any = ctx.renderer, pipes = r._pipelines, I = env.ahead, be = r.backend;
  const throttle = new Throttle(), flying = new WeakMap<object, Promise<void>>();
  let missed: ((q: Promise<void> | null) => void) | null = null, hurrying = false, broken = false;
  let inside = 0;

  const get = pipes._getRenderPipeline;
  pipes._getRenderPipeline = function (ro: Any, vs: Any, fs: Any, key: Any, promises: Any) {
    if (promises || !missed || P.closing) {
      const n = promises?.length ?? 0, p = get.call(this, ro, vs, fs, key, promises ?? null);
      if (p && promises && promises.length > n) flying.set(p, promises[promises.length - 1]);
      return p;
    }
    const list: Promise<void>[] = [], p = get.call(this, ro, vs, fs, key, list);
    for (const q of list) { flying.set(p, q); P.track(q); missed(q); }
    return p;
  };
  const make = pipes.getForRender;
  pipes.getForRender = function (ro: Any, promises?: Any) {
    const n = promises?.length ?? 0, p = make.call(this, ro, promises ?? null);
    if (inside && p && promises && promises.length > n) queue()?.forHome(ro, promises[promises.length - 1], inside === 2);
    return p;
  };

  const H: AheadHost = {
    mode: () => P.mode, closing: () => P.closing, busy: () => P.backlog > 0,
    room: () => (hurrying ? P.flight < HURRY : throttle.allows(P.flight, FLIGHT, performance.now())),
    track: (q) => P.track(q),
    idle: () => throttle.reset(),
    pin: (key, st, p) => {
      if (st) st.usedTimes++;
      p.usedTimes++; p.vertexProgram.usedTimes++; if (p.fragmentProgram) p.fragmentProgram.usedTimes++;
      P.idlePipes?.delete(p);
      return () => {
        const cache = r._nodes.nodeBuilderCache;
        if (st && --st.usedTimes === 0 && cache.get(key) === st) cache.delete(key);
        p.usedTimes--; p.vertexProgram.usedTimes--; if (p.fragmentProgram) p.fragmentProgram.usedTimes--;
        if (p.kept && p.usedTimes === 1) P.idlePipes?.add(p);
      };
    },
    later: (draw, miss) => {
      const was = missed, direct = r._renderObjectDirect;
      missed = miss;
      r._renderObjectDirect = (o: Any, m: Any, s: Any, c: Any, l: Any, g: Any, k: Any, id: Any) => {
        direct.call(r, o, m, s, c, l, g, k, id);
        if (P.flight === 0) return;
        const ro = r._objects.get(o, m, s, c, l, r._currentRenderContext, k, id), p = pipes.has(ro) ? pipes.get(ro).pipeline : undefined;
        if (p && !pipes.isReady(ro) && !be.get(p).error) miss(flying.get(p) ?? null);
      };
      try { draw(); } finally { missed = was; r._renderObjectDirect = direct; }
    },
  };
  const A: Any = new Preparer(r, ctx.scene, ctx.camera, H);


  let of: IndoorView | null = null, view: Any = null, shade: ShadeView | null | undefined;
  const free = () => !r._precompilationState && !r._currentRenderContext && !r._isDeviceLost;
  const aim = () => {
    const v = indoorView.view?.(r) ?? null;
    if (!v) { A.views.delete('view'); return null; }
    if (v !== of) { of = v; view = { state: v.state, camera: ctx.camera, lights: v.lights, lamps: v.lamps, clip: v.clip, override: null }; }
    A.views.set('view', view);
    if (shade === undefined && free()) { shade = indoors(ctx, env, () => shadeOf(r, ctx.scene, ctx.camera, env.indoor?.rig)); stats.homeShade = shade ? 1 : 0; }
    if (shade) A.views.set('shadow', shade);
    else A.blind = Infinity;
    return view;
  };
  A.watch = () => { if (free()) aim(); };

  const run = A.run, prepare = A.prepare, rehearse = A.rehearse, drop = A.drop;
  const noting = <T>(job: Preparation, f: () => T): T => {
    const was = inside;
    inside = job.request.background ? 1 : 2;
    try { return indoors(ctx, env, f); } finally { inside = was; }
  };
  A.run = (job: Preparation, main: Any, until: number) => noting(job, () => run.call(A, job, main, until));
  A.rehearse = (job: Preparation, draw: () => void) => noting(job, () => rehearse.call(A, job, draw));

  const soon = new Set<Preparation>();
  const used = new Set<Any>();
  A.prepare = (q: Request): Preparation => {
    const early = !!q.background;
    const job: Preparation = prepare.call(A, {
      ...q, compile: undefined,
      uses: (p: Any) => {
        const Q = early ? null : queue();
        if (!Q?.owed(p)) return;
        if (hurrying) Q.need(p); else { Q.nearHome(p); used.add(p); }
      },
    });
    if (broken) job.stop();
    else if (!early) soon.add(job);
    return job;
  };
  A.drop = (job: Preparation) => { drop.call(A, job); soon.delete(job); };

  const fail = (e: unknown) => {
    broken = true; stats.homes = -1;
    console.warn('[inbind] preparation of homes off', e);
    for (const j of [...(A.jobs as Preparation[])]) j.stop();
    soon.clear();
  };

  let later: Any = null;
  try { later = found['../core/later-passes.ts']?.offerLater?.(r, { track: H.track, pin: H.pin }) ?? null; } catch (e) { console.warn('[inbind] no later passes', e); }

  P.follow(() => {
    if (hurrying || broken || P.mode !== 'live' || !free()) return;
    if (later?.todo?.length && I.stage >= 4) {
      try { indoors(ctx, env, () => later.tick()); } catch (e) { later = null; console.warn('[inbind] later passes off', e); }
    }
    if (!A.active) return;
    try {
      if (!aim()) return;
      throttle.frame(performance.now());
      A.tick();
    } catch (e) { fail(e); }
  });

  const render = env.render;
  env.render = function () { if (hurrying && env.within && covered()) return; return render.apply(env, arguments); };

  const next = (j: Preparation) => j.rehearsals.length > 0 || (j.at < j.items.length && j.items[j.at].pass !== 'shadow');
  const open = () => [...soon].filter((j) => !j.over && !j.paused && (next(j) || [...j.passes.keys()].some((k) => k !== 'shadow' && !j.ready(k))));

  const arrive = async (q: Queue) => {
    const t0 = performance.now(), until = t0 + HOLD;
    hurrying = true;
    try {
      let going = open().length > 0;
      const build = async () => {
        try {
          while (going && performance.now() < until && !broken) {
            const j = open().find(next), main = aim();
            if (!main) break;
            if (!j) { going = open().length > 0; if (going) await nap(15); continue; }
            if (free() && P.flight < HURRY) {
              try {
                const first = j.rehearsals.shift();
                if (first) A.rehearse(j, first); else A.run(j, main, performance.now() + TURN);
              } catch (e) { console.warn('[inbind] could not prepare a home ahead', e); j.stop(); }
            }
            await nap(5);
          }
        } finally { going = false; }
      };
      await Promise.all([build(), q.homeward(until, () => going && performance.now() < until)]);
    } catch (e) { console.warn('[inbind] could not pay for the home ahead', e); } finally {
      hurrying = false;
      stats.homeWait += Math.round(performance.now() - t0);
    }
  };
  homeHooks.arrive = () => {
    if (broken || hurrying || !env.within || P.mode === 'off') return undefined;
    I.ready();
    const q = queue();
    if (!q || !aim()) return undefined;
    try {
      homeHooks.side?.shaders?.update(1);
      let owed = false;
      for (const p of used) if (q.owed(p)) { q.need(p); owed = true; }
      used.clear();
      for (const j of soon) j.items = [...j.items.slice(0, j.at), ...j.items.slice(j.at).sort((a, b) => +(a.pass === 'shadow') - +(b.pass === 'shadow'))];
      return owed || open().length ? arrive(q) : undefined;
    } catch (e) { fail(e); return undefined; }
  };
  aheadOfTrip.inside = async (j, going) => {
    const job = j as Preparation;
    if (broken || hurrying || P.mode === 'off') return;
    I.ready();
    const q = queue();
    if (!q || !aim()) return;
    const live = () => going() && !hurrying && !broken && !job.over;
    let building = true;
    const build = async () => {
      try {
        while (live() && next(job)) {
          if (free() && P.flight < HURRY) {
            const main = aim();
            if (!main) break;
            const first = job.rehearsals.shift();
            if (first) A.rehearse(job, first); else A.run(job, main, performance.now() + TURN);
          }
          await nap(5);
        }
        while (live() && job.compiling) await nap(15);
      } catch (e) { console.warn('[inbind] could not prepare a home ahead', e); } finally { building = false; }
    };
    const built = build(), end = performance.now() + AHEAD;
    do {
      const t = performance.now();
      await q.onward(Math.min(end, t + 500), () => building && going());
      if (performance.now() - t < 5) { if (!building) break; await nap(20); }
    } while (going() && performance.now() < end && (building || q.owes()));
    await built;
  };
  return A;
}
