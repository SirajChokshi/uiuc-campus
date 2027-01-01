




type Hook = (this: unknown, ...a: unknown[]) => unknown;
interface Kept {
  again: boolean; v: unknown[];
    t?: number[];
    k?: (i: number, env: (unknown[] & { self?: unknown }) | null, arity: number, how?: number) => Hook;
    one?: Hook[];
    c?: (i: number, name: string, spec: [string, string, number, number][], arity: number, at: number, bodies: Hook[], base?: new (...a: unknown[]) => object, split?: number) => unknown;
  shells?: unknown[];
    w?: object[];
    b?: Hook[];
}
type Make = (d: unknown[], s: Kept) => unknown[];
interface Entry { key: string; params: string; make: string; imports: () => unknown[]; deps?: unknown[]; kept: Kept; now: unknown[] | null; used: number; idle: number; pinned: boolean; hit?: boolean;   t?: Hook[] | null; own?: number;   m?: [Record<string, unknown>, string[], number[], Hook[]][] }

export const IDLE_MS = 5000;

const live = new Set<Entry>();
let timer: ReturnType<typeof setInterval> | undefined;
export const unloadStats = { modules: 0, pinned: 0, loads: 0, drops: 0, live: 0, spare: false };

let spare: Record<string, Make> | null = null;

export function canCompile(): boolean {
  try { new Function(''); return true; } catch { return false; }
}

export async function useSpare(load: (attempt: number) => Promise<{ default: Record<string, Make> }>, wait = 500) {
  for (let i = 0; ; i++) {
    try { spare = (await load(i)).default; break; } catch (e) {
      if (i >= 3) throw e;
      await new Promise((r) => setTimeout(r, wait * 2 ** i));
    }
  }
  unloadStats.spare = true;
}

export function dropIdle(idle?: number, now = performance.now()) {
  for (const e of live) if (e.hit) { e.hit = false; if (idle === undefined) e.used = now; }
  for (const e of live) if (now - e.used >= (idle ?? e.idle)) { e.now = null; if (e.t) { e.t = null; if (e.m) for (const [p, keys, , fw] of e.m) for (let j = 0; j < keys.length; j++) p[keys[j]] = fw[j]; } live.delete(e); unloadStats.drops++; }
  unloadStats.live = live.size;
  if (!live.size && timer !== undefined) { clearInterval(timer); timer = undefined; }
}

 
const captured = new WeakMap<object, unknown[] | null>();
const shelled = new WeakSet<object>();

function plain(v: unknown, seen: Set<unknown>, deep = false): boolean {
  if (typeof v === 'function') return captured.has(v) && plain(captured.get(v), seen, deep);
  if (v === null || typeof v !== 'object' || seen.has(v)) return true;
  seen.add(v);
  if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer || v instanceof RegExp || v instanceof WeakMap || v instanceof WeakSet || v instanceof Date) return true;
  if (v instanceof Map) { for (const [k, x] of v) if (!plain(k, seen, deep) || !plain(x, seen, deep)) return false; return true; }
  if (v instanceof Set || Array.isArray(v)) { for (const x of v as Iterable<unknown>) if (!plain(x, seen, deep)) return false; return true; }
  const proto = Object.getPrototypeOf(v);
  if (shelled.has(proto)) deep = true;
  if (!deep && proto !== Object.prototype && proto !== null) return false;
  for (const k of Reflect.ownKeys(v)) {
    const d = Object.getOwnPropertyDescriptor(v, k)!;
    if (d.get || d.set || !plain(d.value, seen, deep)) return false;
  }
  return true;
}

function build(make: Make, e: Entry): unknown[] {
  if (!e.kept.k) return make(e.deps!, e.kept);
  const was = e.t;
  e.t = e.kept.b = [];
  try {
    const out = make(e.deps!, e.kept), t = (e.t = out.slice(e.own) as Hook[]);
    if (e.m) for (const [p, keys, at] of e.m) for (let j = 0; j < keys.length; j++) p[keys[j]] = t[at[j]];
    return out;
  } catch (err) { e.t = was; throw err; } finally { e.kept.b = undefined; }
}

function compile(e: Entry, hooks: number): unknown[] {
  unloadStats.loads++;
  const first = !e.kept.again;
  e.deps ??= e.imports();
  if (first) e.kept.v = [];
  if (spare) {
    const made = spare[e.key];
    if (!made) throw new Error(`unload: no code for ${e.key}`);
    const out = build(made, e);
    e.kept.again = e.pinned = true;
    return out;
  }
  const out = build(new Function(e.params, e.make) as Make, e);
  if (first) {
    e.kept.again = true;
    const seen = new Set<unknown>();
    const tools = e.kept.t;
    for (const o of e.kept.w ?? []) if (o && typeof o === 'object') { seen.add(o); for (const v of Object.values(o)) if (typeof v !== 'function' && !plain(v, seen)) { e.pinned = true; unloadStats.pinned++; return out; } }
    if (tools) for (const i of tools) if (!plain(e.kept.v[i], seen, true)) { e.pinned = true; unloadStats.pinned++; return out; }
    if (!e.kept.v.every((v) => plain(v, seen)) || !out.slice(hooks).every((v) => plain(v, seen))) { e.pinned = true; unloadStats.pinned++; }
  }
  return out;
}

function use(e: Entry, hooks: number): unknown[] {
  if (e.pinned) return e.now!;
  e.used = performance.now();
  if (!e.now) {
    e.now = compile(e, hooks);
    if (!e.pinned) {
      live.add(e); unloadStats.live = live.size;
      if (timer === undefined) {
        timer = setInterval(() => dropIdle(), 2000);
        (timer as { unref?: () => void }).unref?.();
      }
    }
  }
  return e.now;
}

const isSteps = (o: unknown): o is Generator => typeof o === 'object' && o !== null && Object.prototype.toString.call(o) === '[object Generator]';

function hold(e: Entry, g: Generator): Generator {
  if (!Object.isExtensible(g) || Object.hasOwn(g, 'next')) return g;
  const next = g.next, back = g.return, raise = g.throw;
  g.next = function (v?: unknown) { e.used = performance.now(); return next.call(g, v); };
  g.return = function (v?: unknown) { e.used = performance.now(); return back.call(g, v); };
  g.throw = function (x?: unknown) { e.used = performance.now(); return raise.call(g, x); };
  return g;
}

export function unloadable(key: string, imports: () => unknown[], params: string, source: string, hooks: number, data = 0, idle = IDLE_MS, own = hooks): unknown[] {
  const e: Entry = { key, params, make: `"use strict";${source}\n//# sourceURL=unload/${key}.js`, imports, kept: { again: false, v: [] }, now: null, used: 0, idle, pinned: false };
  unloadStats.modules++;
  const out: unknown[] = [];

  if (own < hooks) {
    const K = e.kept;
    e.own = own; e.t = null; e.hit = false;
    const load = () => { use(e, hooks); e.hit = true; return e.t!; };
    const held = (r: unknown) => (!e.pinned && isSteps(r) ? hold(e, r) : r);
    K.k = (i, env, arity, how = 0) => {
      if (!env && K.one?.[i]) return K.one[i];
      let f: Hook;
      if (how & 6) f = function (this: unknown, ...a: unknown[]) { e.hit = true; return held(((e.t ?? load())[i]).call(this, env, ...a)); };
      else if (arity <= 2) f = function (this: unknown, a: unknown, b: unknown) { e.hit = true; return ((e.t ?? load())[i]).call(this, env, a, b); };
      else if (arity <= 4) f = function (this: unknown, a: unknown, b: unknown, c: unknown, d: unknown) { e.hit = true; return ((e.t ?? load())[i]).call(this, env, a, b, c, d); };
      else f = function (this: unknown, a: unknown, b: unknown, c: unknown, d: unknown, g: unknown, h: unknown, j: unknown, l: unknown) { e.hit = true; return ((e.t ?? load())[i]).call(this, env, a, b, c, d, g, h, j, l); };
      if (!K.again) captured.set(f, env);
      if (!env) (K.one ??= [])[i] = f;
      else if (how & 1) env.self = f;
      return f;
    };
    const forward = (i: number, arity: number, how: number): Hook => {
      if (how & 6) return function (this: unknown, ...a: unknown[]) { e.hit = true; return held(((e.t ?? load())[i]).apply(this, a)); };
      if (arity <= 4) return function (this: unknown, a: unknown, b: unknown, c: unknown, d: unknown) { e.hit = true; return ((e.t ?? load())[i]).call(this, a, b, c, d); };
      if (arity <= 8) return function (this: unknown, a: unknown, b: unknown, c: unknown, d: unknown, g: unknown, h: unknown, j: unknown, l: unknown) { e.hit = true; return ((e.t ?? load())[i]).call(this, a, b, c, d, g, h, j, l); };
      return function (this: unknown, a: unknown, b: unknown, c: unknown, d: unknown, g: unknown, h: unknown, j: unknown, l: unknown, m: unknown, n: unknown, o: unknown, p: unknown) { e.hit = true; return ((e.t ?? load())[i]).call(this, a, b, c, d, g, h, j, l, m, n, o, p); };
    };
    K.c = (i, name, spec, arity, at, bodies, base, split) => {
      if (K.b) for (let j = 0; j < bodies.length; j++) K.b[at + j] = bodies[j];
      const shells = (K.shells ??= []);
      if (shells[i]) return shells[i];
      const body = (j: number) => (e.t ?? load())[at + j];
      const C = base
        ? class extends base { constructor(...a: unknown[]) { super(...(split ? (body(2)(...a) as unknown[]) : a)); body(0).call(this); body(1).apply(this, a); } }
        : class { constructor(...a: unknown[]) { body(0).call(this); body(1).apply(this, a); } };
      Object.defineProperty(C, 'name', { value: name });
      if (arity) Object.defineProperty(C, 'length', { value: arity });
      const keys: string[] = [], idx: number[] = [], fw: Hook[] = [];
      spec.forEach(([kind, key, n, how], j) => {
        const f = forward(at + 3 + j, n, how);
        if (kind === 'm') { keys.push(key); idx.push(at + 3 + j); fw.push(f); }
        Object.defineProperty(C.prototype, key, kind === 'm' ? { value: f, writable: true, configurable: true } : kind === 'g' ? { get: f, configurable: true } : { set: f, configurable: true });
      });
      shelled.add(C.prototype);
      (e.m ??= []).push([C.prototype as Record<string, unknown>, keys, idx, fw]);
      return (shells[i] = C);
    };
  }
  for (let i = 0; i < own; i++) {
    out.push({ hook(this: unknown, ...a: unknown[]) {
      const r = (use(e, hooks)[i] as Hook).apply(this, a);
      return isSteps(r) && !e.pinned ? hold(e, r) : r;
    } }.hook);
  }
  if (data) { const now = use(e, hooks); for (let i = 0; i < data; i++) out.push(now[hooks + i]); }
  return out;
}

type Fixed = (a: unknown, b: unknown, c: unknown, d: unknown, f: unknown, g: unknown, h: unknown, j: unknown) => unknown;

export function unloadableFixed(key: string, imports: () => unknown[], params: string, source: string, arity: number[], idle = IDLE_MS): unknown[] {
  const e: Entry = { key, params, make: `"use strict";${source}\n//# sourceURL=unload/${key}.js`, imports, kept: { again: false, v: [] }, now: null, used: 0, idle, pinned: false, hit: false };
  unloadStats.modules++;
  return arity.map((n, i) => (n >= 0 && n <= 8
    ? (a: unknown, b: unknown, c: unknown, d: unknown, f: unknown, g: unknown, h: unknown, j: unknown) => {
      e.hit = true;
      return ((e.now ?? use(e, arity.length))[i] as Fixed)(a, b, c, d, f, g, h, j);
    }
    : (...a: unknown[]) => { e.hit = true; return ((e.now ?? use(e, arity.length))[i] as Hook).apply(undefined, a); }));
}

export function constructible(now: () => new (...a: unknown[]) => object, statics: Record<string, unknown>) {
  function made(...a: unknown[]) { return Reflect.construct(now(), a); }
  return Object.assign(made, statics);
}
