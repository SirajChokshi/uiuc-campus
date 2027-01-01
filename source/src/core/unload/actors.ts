

type Hook = (...a: unknown[]) => unknown;
interface Entry { key: string; params: string; make: string; imports: () => unknown[]; deps: unknown[] | null; now: Hook[] | null; was: WeakRef<Hook[]> | null; hit: boolean; loads: number; pinned: boolean; bytes: number; idle: number }

const SWEEP = 2000;
export const IDLE = [5, 20, 60];
export const MOST_LOADS = IDLE.length + 1;
const STEPS = 32;
const PER_CHAR = 3.5;

const live = new Set<Entry>(), kept = new Set<Entry>(), dropped = new Set<Entry>();
let timer: ReturnType<typeof setInterval> | undefined;
export const actorStats = { modules: 0, chars: 0, loads: 0, again: 0, reused: 0, drops: 0, live: 0, pinned: 0, compiled: 0, compiledAgain: 0, freed: 0, held: 0, ms: 0, worst: 0, spare: false,
  get dropped() { let n = 0; for (const e of dropped) if (e.was?.deref()) n += e.bytes; return n; } };
(globalThis as { __codeCut?: unknown }).__codeCut = actorStats;

export function dropActors(all = false) {
  if (all) {
    for (const e of kept) { e.pinned = false; live.add(e); kept.delete(e); actorStats.pinned--; }
    for (const e of dropped) { e.was = null; e.loads = 0; }
    dropped.clear();
  }
  for (const e of live) {
    if (e.pinned) continue;
    if (!all && e.hit) { e.hit = false; e.idle = 0; continue; }
    if (!all && ++e.idle < IDLE[e.loads - 1]) continue;
    if (all) e.loads = 0;
    else if (e.now) { e.was = new WeakRef(e.now); dropped.add(e); }
    e.now = null; e.hit = false; e.idle = 0;
    live.delete(e);
    actorStats.drops++; actorStats.freed += e.bytes; actorStats.held -= e.bytes;
  }
  actorStats.live = live.size;
  if (!live.size && timer !== undefined) { clearInterval(timer); timer = undefined; }
}

function load(e: Entry): Hook[] {
  const t0 = performance.now();
  e.deps ??= e.imports();
  const spare = (globalThis as { __unloadSpare?: Record<string, (d: unknown[]) => Hook[]> }).__unloadSpare;
  if (spare) {
    const made = spare[e.key];
    if (!made) throw new Error(`unload: no code for ${e.key}`);
    e.now = made(e.deps); e.pinned = true; actorStats.spare = true;
    return e.now;
  }
  const was = e.was?.deref();
  e.was = null; dropped.delete(e);
  if (was) { e.now = was; actorStats.reused++; }
  else {
    e.now = (new Function(e.params, e.make) as (d: unknown[]) => Hook[])(e.deps);
    actorStats.loads++; actorStats.compiled += e.bytes;
    if (e.loads) { actorStats.again++; actorStats.compiledAgain += e.bytes; }
  }
  actorStats.held += e.bytes;
  if (++e.loads >= MOST_LOADS) { e.pinned = true; kept.add(e); actorStats.pinned++; }
  else {
    live.add(e); actorStats.live = live.size;
    if (timer === undefined) {
      timer = setInterval(() => dropActors(), SWEEP);
      (timer as { unref?: () => void }).unref?.();
    }
  }
  const ms = performance.now() - t0;
  actorStats.ms += ms;
  if (ms > actorStats.worst) actorStats.worst = ms;
  return e.now;
}

function hold(e: Entry, g: Generator): Generator {
  const next = g.next, back = g.return, raise = g.throw;
  g.next = function (v?: unknown) { e.hit = true; return next.call(g, v); };
  g.return = function (v?: unknown) { e.hit = true; return back.call(g, v); };
  g.throw = function (x?: unknown) { e.hit = true; return raise.call(g, x); };
  return g;
}

export function unloadableFixed(key: string, imports: () => unknown[], params: string, source: string, arity: number[]): Hook[] {
  const e: Entry = { key, params, make: `"use strict";${source}\n//# sourceURL=unload/${key}.js`, imports, deps: null, now: null, was: null, hit: false, loads: 0, pinned: false, bytes: Math.round(source.length * PER_CHAR), idle: 0 };
  actorStats.modules++; actorStats.chars += source.length;
  return arity.map((n, i): Hook => {
    if (n >= STEPS - 1) return (...a) => { e.hit = true; return hold(e, (e.now ?? load(e))[i].apply(undefined, a) as Generator); };
    if (n < 0 || n > 8) return (...a) => { e.hit = true; return (e.now ?? load(e))[i].apply(undefined, a); };
    if (n <= 3) return (a, b, c) => { e.hit = true; return (e.now ?? load(e))[i](a, b, c); };
    return (a, b, c, d, f, g, h, j) => { e.hit = true; return (e.now ?? load(e))[i](a, b, c, d, f, g, h, j); };
  });
}
