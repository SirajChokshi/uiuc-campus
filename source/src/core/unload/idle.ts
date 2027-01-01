


type Hook = (...a: unknown[]) => unknown;
type Make = (d: unknown[], s: { again: boolean; v: unknown[] }) => Hook[];
interface Group {
  key: string; imports: () => unknown[]; params: string; make: string; now: Hook[] | null; deps?: unknown[];
  hit: boolean; used: number; idle: number; bytes: number; loads: number; kept: boolean; dropped: number; gone: WeakRef<Hook[]> | null;
}

export const IDLE_MS = 10_000;
const SOON_MS = 30_000;
const LONGEST_MS = 60_000;
const RETURNS = 2;

const live = new Set<Group>();
const returns = new WeakMap<Group, number>();
let timer: ReturnType<typeof setInterval> | undefined;
let spare: Record<string, Make> | null = null;
export const idleStats = { groups: 0, loads: 0, reloads: 0, reused: 0, drops: 0, kept: 0, live: 0, liveBytes: 0, freedBytes: 0, compiledBytes: 0, compileMs: 0, worstMs: 0 };

(globalThis as { __idleCode?: typeof idleStats }).__idleCode = idleStats;

export function useIdleSpare(s: Record<string, Make> | null) { spare = s; }

export function dropIdleCode(idle?: number, now = performance.now(), forget = false) {
  for (const g of live) {
    if (g.hit) { g.hit = false; g.used = now; if (idle === undefined) continue; }
    if (now - g.used < (idle ?? g.idle)) continue;
    g.gone = forget || !g.now ? null : new WeakRef(g.now);
    g.now = null; g.dropped = now;
    live.delete(g);
    idleStats.drops++;
    idleStats.liveBytes -= g.bytes;
    idleStats.freedBytes += g.bytes;
  }
  idleStats.live = live.size;
  if (!live.size && timer !== undefined) { clearInterval(timer); timer = undefined; }
}

function compile(g: Group): Hook[] {
  const t0 = performance.now();
  const was = g.gone?.deref();
  g.gone = null;
  if (was) {
    g.now = was;
    idleStats.reused++;
  } else {
    g.deps ??= g.imports();
    const make = spare ? spare[g.key] : (new Function(g.params, g.make) as Make);
    if (!make) throw new Error(`unload: no code for ${g.key}`);
    g.now = make(g.deps, { again: false, v: [] });
    const ms = performance.now() - t0;
    idleStats.compileMs += ms;
    idleStats.worstMs = Math.max(idleStats.worstMs, ms);
    idleStats.compiledBytes += g.bytes;
    idleStats.loads++;
  }
  const t1 = performance.now();
  idleStats.liveBytes += g.bytes;
  if (g.loads++) {
    idleStats.reloads++;
    idleStats.freedBytes -= g.bytes;
    if (t1 - g.dropped < SOON_MS) {
      const n = (returns.get(g) ?? 0) + 1;
      returns.set(g, n);
      g.idle = Math.min(LONGEST_MS, g.idle * 2);
      if (n >= RETURNS) g.kept = true;
    }
  }
  if (spare) g.kept = true;
  if (g.kept) { idleStats.kept++; return g.now; }
  g.used = t1;
  live.add(g);
  idleStats.live = live.size;
  if (timer === undefined) {
    timer = setInterval(() => dropIdleCode(), 2000);
    (timer as { unref?: () => void }).unref?.();
  }
  return g.now;
}

const isSteps = (o: unknown): o is Generator => typeof o === 'object' && o !== null && Object.prototype.toString.call(o) === '[object Generator]';

function hold(g: Group, s: Generator): Generator {
  if (!Object.isExtensible(s) || Object.hasOwn(s, 'next')) return s;
  const next = s.next, back = s.return, raise = s.throw;
  s.next = function (v?: unknown) { g.hit = true; return next.call(s, v); };
  s.return = function (v?: unknown) { g.hit = true; return back.call(s, v); };
  s.throw = function (x?: unknown) { g.hit = true; return raise.call(s, x); };
  return s;
}

export function idleCode(key: string, imports: () => unknown[], params: string, source: string, arity: number[], kinds: number[], bytes: number): Hook[] {
  const g: Group = { key, imports, params, make: `"use strict";${source}\n//# sourceURL=unload/${key}.js`, now: null, hit: false, used: 0, idle: IDLE_MS, bytes, loads: 0, kept: false, dropped: 0, gone: null };
  idleStats.groups++;
  return arity.map((n, i): Hook => {
    const kind = kinds[i];
    if (kind || n < 0 || n > 6) {
      return (...a) => {
        g.hit = true;
        const r = (g.now ?? compile(g))[i](...a);
        return kind && isSteps(r) ? hold(g, r) : r;
      };
    }
    return (a, b, c, d, e, f) => {
      g.hit = true;
      return (g.now ?? compile(g))[i](a, b, c, d, e, f);
    };
  });
}
