
const TYPED = [Uint8Array, Int8Array, Uint8ClampedArray, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array] as const;
type Typed = InstanceType<(typeof TYPED)[number]>;
const T = { undef: 0, nul: 1, no: 2, yes: 3, int: 4, f64: 5, str: 6, arr: 7, obj: 8, typed: 9, map: 10, set: 11, ref: 12, nums: 13, cols: 14 } as const;
const MAGIC = 0x314e4c50;

class Out {
  b = new Uint8Array(1 << 16); v = new DataView(this.b.buffer); n = 0;
  room(k: number) {
    if (this.n + k <= this.b.length) return;
    const b = new Uint8Array(Math.max(this.b.length * 2, this.n + k));
    b.set(this.b.subarray(0, this.n)); this.b = b; this.v = new DataView(b.buffer);
  }
  byte(x: number) { this.room(1); this.b[this.n++] = x; }
  uint(x: number) { this.room(8); while (x > 127) { this.b[this.n++] = (x % 128) | 128; x = Math.floor(x / 128); } this.b[this.n++] = x; }
  f64(x: number) { this.room(8); this.v.setFloat64(this.n, x, true); this.n += 8; }
  raw(a: Uint8Array) { this.room(a.length); this.b.set(a, this.n); this.n += a.length; }
  done() { return this.b.slice(0, this.n); }
}

const small = (x: number) => Number.isInteger(x) && Math.abs(x) < 2 ** 31 && !Object.is(x, -0);

function planes(a: Typed, into: Uint8Array, back: boolean) {
  const w = a.BYTES_PER_ELEMENT, n = a.length, b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  if (w === 1) { if (back) b.set(into); else into.set(b); return; }
  for (let k = 0; k < w; k++) for (let i = 0, o = k * n; i < n; i++) { if (back) b[i * w + k] = into[o + i]; else into[o + i] = b[i * w + k]; }
}

function columns(x: unknown[]): string[] | undefined {
  if (x.length < 16) return undefined;
  const flat = (e: Any) => !!e && typeof e === 'object' && Object.getPrototypeOf(e) === Object.prototype && Object.values(e).every((v) => v === null || typeof v !== 'object');
  if (!flat(x[0])) return undefined;
  const keys = Object.keys(x[0] as object), id = keys.join();
  return keys.length && x.every((e) => flat(e) && Object.keys(e as object).join() === id) ? keys : undefined;
}
type Any = any;

export function encode(value: unknown): Uint8Array {
  const o = new Out(), strings: string[] = [], sid = new Map<string, number>(), shapes: number[][] = [], kid = new Map<string, number>(), seen = new Map<object, number>();
  const str = (s: string) => { let i = sid.get(s); if (i === undefined) sid.set(s, (i = strings.push(s) - 1)); return i; };
  const shape = (keys: string[]) => { const ids = keys.map(str), id = ids.join(); let k = kid.get(id); if (k === undefined) kid.set(id, (k = shapes.push(ids) - 1)); return k; };
  const num = (x: number) => { if (small(x)) { o.byte(T.int); o.uint(x < 0 ? -2 * x - 1 : 2 * x); } else { o.byte(T.f64); o.f64(x); } };
  const typed = (a: Typed) => { o.uint(TYPED.findIndex((K) => a instanceof K)); o.uint(a.length); const p = new Uint8Array(a.byteLength); planes(a, p, false); o.raw(p); };
  const put = (x: unknown): void => {
    if (x === undefined) return o.byte(T.undef);
    if (x === null) return o.byte(T.nul);
    if (typeof x === 'boolean') return o.byte(x ? T.yes : T.no);
    if (typeof x === 'number') return num(x);
    if (typeof x === 'string') { o.byte(T.str); return o.uint(str(x)); }
    if (typeof x !== 'object') throw new Error(`wplan: cannot store a ${typeof x}`);
    const had = seen.get(x);
    if (had !== undefined) { o.byte(T.ref); return o.uint(had); }
    seen.set(x, seen.size);
    if (Array.isArray(x)) {
      if (x.length > 3 && x.every((e) => typeof e === 'number')) { o.byte(T.nums); return typed(Float64Array.from(x as number[])); }
      const cols = columns(x);
      if (cols) {
        o.byte(T.cols); o.uint(shape(cols)); o.uint(x.length);
        for (const k of cols) {
          const c = x.map((e) => e[k]);
          if (c.every((e) => typeof e === 'number')) { o.byte(1); typed(Float64Array.from(c)); } else { o.byte(0); for (const e of c) put(e); }
        }
        return;
      }
      o.byte(T.arr); o.uint(x.length);
      for (let i = 0; i < x.length; i++) put(x[i]);
    } else if (ArrayBuffer.isView(x)) { o.byte(T.typed); typed(x as Typed); }
    else if (x instanceof Map) { o.byte(T.map); o.uint(x.size); for (const [k, v] of x) { put(k); put(v); } }
    else if (x instanceof Set) { o.byte(T.set); o.uint(x.size); for (const v of x) put(v); }
    else {
      const proto = Object.getPrototypeOf(x);
      if (proto !== Object.prototype && proto !== null) throw new Error(`wplan: cannot store ${proto?.constructor?.name}`);
      const keys = Object.keys(x);
      o.byte(T.obj); o.uint(shape(keys));
      for (const key of keys) put((x as Record<string, unknown>)[key]);
    }
  };
  put(value);
  const head = new TextEncoder().encode(JSON.stringify({ strings, shapes })), out = new Uint8Array(8 + head.length + o.n), d = new DataView(out.buffer);
  d.setUint32(0, MAGIC, true); d.setUint32(4, head.length, true);
  out.set(head, 8); out.set(o.done(), 8 + head.length);
  return out;
}

export function decode<V>(buf: ArrayBuffer): V {
  const b = new Uint8Array(buf), d = new DataView(buf);
  if (b.length < 8 || d.getUint32(0, true) !== MAGIC) throw new Error('wplan: not baked data');
  const len = d.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + len))) as { strings: string[]; shapes: number[][] };
  const S = head.strings, shapes = head.shapes.map((s) => s.map((i) => S[i])), seen: unknown[] = [];
  let p = 8 + len;
  const uint = () => { let x = 0, m = 1, c: number; do { c = b[p++]; x += (c & 127) * m; m *= 128; } while (c > 127); return x; };
  const typed = () => {
    const K = TYPED[uint()], n = uint();
    if (!K || p + n * K.BYTES_PER_ELEMENT > b.length) throw new Error('wplan: damaged data');
    const a = new K(n); planes(a, b.subarray(p, p + a.byteLength), true); p += a.byteLength;
    return a;
  };
  const get = (): unknown => {
    switch (b[p++]) {
      case T.undef: return undefined;
      case T.nul: return null;
      case T.no: return false;
      case T.yes: return true;
      case T.int: { const u = uint(); return u % 2 ? -(u + 1) / 2 : u / 2; }
      case T.f64: p += 8; return d.getFloat64(p - 8, true);
      case T.str: return S[uint()];
      case T.ref: return seen[uint()];
      case T.typed: { const a = typed(); seen.push(a); return a; }
      case T.nums: { const a = Array.from(typed()); seen.push(a); return a; }
      case T.cols: {
        const keys = shapes[uint()], n = uint(), a = Array.from({ length: n }, () => ({} as Record<string, unknown>));
        seen.push(a);
        for (const k of keys) { if (b[p++]) { const c = typed(); for (let i = 0; i < n; i++) a[i][k] = c[i]; } else for (let i = 0; i < n; i++) a[i][k] = get(); }
        return a;
      }
      case T.arr: { const n = uint(), a = new Array(n); seen.push(a); for (let i = 0; i < n; i++) a[i] = get(); return a; }
      case T.map: { const n = uint(), m = new Map(); seen.push(m); for (let i = 0; i < n; i++) { const k = get(); m.set(k, get()); } return m; }
      case T.set: { const n = uint(), s = new Set(); seen.push(s); for (let i = 0; i < n; i++) s.add(get()); return s; }
      case T.obj: { const o: Record<string, unknown> = {}; seen.push(o); for (const k of shapes[uint()]) o[k] = get(); return o; }
      default: throw new Error('wplan: damaged data');
    }
  };
  const v = get();
  if (p !== b.length) throw new Error('wplan: damaged data');
  return v as V;
}
