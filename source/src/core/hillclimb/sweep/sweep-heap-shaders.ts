
import { bytesOf, pack, textOf, unpack } from './sweep-heap-lz.ts';


type Any = any;

const LEAST = 2048;
const WARM = 600_000;
const SLICE = 2, GAP = 40;
const MARK = '\u0000shader#';

export const shaderStats = { sources: 0, chars: 0, bytes: 0, restored: 0 };

class Source {
  readonly id: number;
  readonly key: string;
  readonly length: number;
  readonly token: string;
  text: string | null;
  packed: Uint8Array | null = null;
  size = 0;
  constructor(id: number, key: string, text: string) { this.id = id; this.key = key; this.length = text.length; this.text = text; this.token = MARK + id; }
}

function keyOf(s: string) {
  let a = 0x811c9dc5 | 0, b = 0x9747b28c | 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995); b ^= b >>> 15;
  }
  return `${s.length}:${a >>> 0}:${b >>> 0}`;
}

const plain = (s: unknown): s is string => typeof s === 'string' && s.length >= LEAST && !/[^\x00-\x7f]/.test(s);

interface Held { v?: Source; f?: Source; c?: Source }
const held = new WeakMap<object, Held>();

export const codeLength = (s: { code?: string } | null | undefined): number => (s && held.get(s)?.c?.length) ?? s?.code?.length ?? 0;

type Later = (f: () => void) => void;
const idle: Later = (f) => { (setTimeout(f, GAP) as Any).unref?.(); };

export function packShaderSources(renderer: unknown, later: Later = idle) {
  const r = renderer as Any, nodes = r?._nodes, pipes = r?._pipelines;
  if (r?.backend?.isWebGPUBackend !== true || typeof nodes?._createNodeBuilderState !== 'function' || typeof WeakRef !== 'function' || typeof FinalizationRegistry !== 'function') return null;
  if (!(pipes?.programs?.vertex instanceof Map) || !(pipes.programs.fragment instanceof Map) || pipes.programs.vertex.size || pipes.programs.fragment.size) return null;
  if (typeof pipes.getForRender !== 'function' || typeof pipes._getRenderCacheKey !== 'function' || typeof pipes._releaseProgram !== 'function') return null;

  const known = new Map<string, WeakRef<Source>[]>();
  const gone = new FinalizationRegistry<{ key: string; chars: number; bytes: { n: number } }>(({ key, chars, bytes }) => {
    const l = known.get(key)?.filter((w) => w.deref());
    if (l?.length) known.set(key, l); else known.delete(key);
    shaderStats.sources--; shaderStats.chars -= chars; shaderStats.bytes -= bytes.n;
  });
  const owed: { s: Source; bytes: { n: number } }[] = [];
  const warm: Source[] = [];
  let warmChars = 0, next = 0, waiting = false;

  const text = (s: Source): string => {
    if (s.text !== null) return s.text;
    s.text = textOf(unpack(s.packed!, s.size));
    shaderStats.restored++;
    warm.push(s); warmChars += s.length;
    while (warmChars > WARM && warm.length > 2) { const o = warm.shift()!; o.text = null; warmChars -= o.length; }
    return s.text;
  };

  const work = () => {
    waiting = false;
    const end = performance.now() + SLICE;
    while (owed.length) {
      const { s, bytes } = owed.shift()!, b = bytesOf(s.text!);
      s.packed = pack(b); s.size = b.length; s.text = null;
      bytes.n = s.packed.byteLength; shaderStats.bytes += bytes.n;
      if (performance.now() > end) break;
    }
    if (owed.length) soon();
  };
  const soon = () => { if (!waiting) { waiting = true; later(work); } };

  const find = (t: string, key = keyOf(t)) => {
    const l = known.get(key);
    if (l) for (const w of l) { const s = w.deref(); if (s && text(s) === t) return s; }
    return undefined;
  };
  const intern = (t: string) => {
    const key = keyOf(t), had = find(t, key);
    if (had) return had;
    const s = new Source(next++, key, t), bytes = { n: 0 }, l = known.get(key);
    if (l) l.push(new WeakRef(s)); else known.set(key, [new WeakRef(s)]);
    gone.register(s, { key, chars: s.length, bytes });
    shaderStats.sources++; shaderStats.chars += s.length;
    owed.push({ s, bytes }); soon();
    return s;
  };

  let armed: Any = null;
  const named: Held = {};
  const disarm = () => { armed = null; named.v = named.f = undefined; };
  const byName = (k: Any): Source | undefined => (named.v && k === named.v.token ? named.v : named.f && k === named.f.token ? named.f : undefined);

  class Table extends Map<Any, Any> {
    private at(k: Any) {
      if (typeof k !== 'string' || k.length < LEAST) return byName(k) ?? k;
      return find(k) ?? k;
    }
    override get(k: Any) {
      const v = super.get(this.at(k));
      if (v !== undefined && named.f && k === named.f.token) disarm();
      return v;
    }
    override has(k: Any) { return super.has(this.at(k)); }
    override delete(k: Any) { return super.delete(this.at(k)); }
    override set(k: Any, v: Any) {
      const n = byName(k);
      if (n) { hold(v, 'c', n); if (n === named.f) disarm(); return super.set(n, v); }
      if (!plain(k) || !v || v.code !== k) return super.set(k, v);
      const s = intern(k);
      hold(v, 'c', s);
      return super.set(s, v);
    }
    drop(s: Source) { return super.delete(s); }
    override *keys(): MapIterator<Any> { for (const k of super.keys()) yield k instanceof Source ? text(k) : k; }
    override *entries(): MapIterator<[Any, Any]> { for (const [k, v] of super.entries()) yield [k instanceof Source ? text(k) : k, v]; }
    override [Symbol.iterator]() { return this.entries(); }
    override forEach(f: (v: Any, k: Any, m: Map<Any, Any>) => void, self?: Any) { super.forEach((v, k) => f.call(self, v, k instanceof Source ? text(k) : k, this)); }
  }
  const V = (pipes.programs.vertex = new Table());
  pipes.programs.fragment = new Table();

  const FIELD = { v: 'vertexShader', f: 'fragmentShader', c: 'code' } as const;
  const read = (o: Any, k: keyof Held) => {
    const s = held.get(o)![k]!;
    if (armed !== null && k !== 'c' && armed._nodeBuilderState === o) { named[k] = s; return s.token; }
    return text(s);
  };
  const desc = (k: keyof Held): PropertyDescriptor => ({
    configurable: true, enumerable: true,
    get(this: Any) { return read(this, k); },
    set(this: Any, v: Any) { delete held.get(this)![k]; Object.defineProperty(this, FIELD[k], { value: v, writable: true, configurable: true, enumerable: true }); },
  });
  const D = { v: desc('v'), f: desc('f'), c: desc('c') };
  const hold = (o: Any, k: keyof Held, s: Source) => {
    let h = held.get(o);
    if (!h) held.set(o, (h = {}));
    h[k] = s;
    Object.defineProperty(o, FIELD[k], D[k]);
  };

  const make = nodes._createNodeBuilderState;
  nodes._createNodeBuilderState = function (this: Any, b: Any) {
    const st = make.call(this, b);
    if (plain(st.vertexShader)) hold(st, 'v', intern(st.vertexShader));
    if (plain(st.fragmentShader)) hold(st, 'f', intern(st.fragmentShader));
    return st;
  };

  const get = pipes.getForRender, cacheKey = pipes._getRenderCacheKey, release = pipes._releaseProgram;
  pipes.getForRender = function (this: Any, ro: Any, promises: Any = null) {
    if (armed !== null || this.programs.vertex !== V) return get.call(this, ro, promises);
    armed = ro;
    try { return get.call(this, ro, promises); } finally { disarm(); }
  };
  pipes._getRenderCacheKey = function (this: Any, ro: Any, v: Any, f: Any) {
    disarm();
    return cacheKey.call(this, ro, v, f);
  };
  pipes._releaseProgram = function (this: Any, s: Any) {
    const c = held.get(s)?.c, t = this.programs[s.stage];
    if (!c || !(t instanceof Table)) return release.call(this, s);
    t.drop(c);
    this.backend.destroyProgram(s);
    this.info.destroyProgram(s);
  };
  return { flush() { while (owed.length) work(); } };
}
