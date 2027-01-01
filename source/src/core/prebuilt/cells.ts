

export const FORMAT = 1;

const KINDS = [Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array] as const;
type View = InstanceType<(typeof KINDS)[number]>;
type Tree = any;

const LANES: Record<string, number> = { pos: 3, uv: 2, aux: 4, idx: 1, nor: 3, col: 4 };
const PLAIN = 0, WORDS = 1, BYTES = 2, INDEX = 3;

function putWords(src: Int32Array, k: number, out: Uint8Array, at: number) {
  const n = src.length / k;
  for (let c = 0; c < k; c++) {
    const a = at + c * 4 * n;
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const v = src[i * k + c], d = (v - prev) | 0, z = (d << 1) ^ (d >> 31);
      prev = v;
      out[a + i] = z; out[a + n + i] = z >>> 8; out[a + 2 * n + i] = z >>> 16; out[a + 3 * n + i] = z >>> 24;
    }
  }
}
function getWords(src: Uint8Array, at: number, dst: Int32Array, k: number) {
  const n = dst.length / k;
  for (let c = 0; c < k; c++) {
    const a = at + c * 4 * n, b = a + n, e = b + n, f = e + n;
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const z = src[a + i] | (src[b + i] << 8) | (src[e + i] << 16) | (src[f + i] << 24);
      prev = (prev + ((z >>> 1) ^ -(z & 1))) | 0;
      dst[i * k + c] = prev;
    }
  }
}
function putIndex(src: Uint32Array, out: Uint8Array, at: number) {
  const n = src.length;
  let hi = 0;
  for (let i = 0; i < n; i++) {
    const v = src[i], d = (hi - v) | 0, z = (d << 1) ^ (d >> 31);
    if (v >= hi) hi = v + 1;
    out[at + i] = z; out[at + n + i] = z >>> 8; out[at + 2 * n + i] = z >>> 16; out[at + 3 * n + i] = z >>> 24;
  }
}
function getIndex(src: Uint8Array, at: number, dst: Uint32Array) {
  const n = dst.length, b = at + n, e = b + n, f = e + n;
  let hi = 0;
  for (let i = 0; i < n; i++) {
    const z = src[at + i] | (src[b + i] << 8) | (src[e + i] << 16) | (src[f + i] << 24), v = (hi - ((z >>> 1) ^ -(z & 1))) >>> 0;
    dst[i] = v;
    if (v >= hi) hi = v + 1;
  }
}

export function encodeCell(value: unknown): Uint8Array {
  const parts: { v: View; how: number; k: number }[] = [];
  let size = 0;
  const walk = (x: Tree, key: string, geo: boolean): Tree => {
    if (x === undefined) return { $u: 1 };
    if (typeof x === 'number') return Number.isFinite(x) && !Object.is(x, -0) ? x : { $n: Object.is(x, -0) ? '-0' : String(x) };
    if (x === null || typeof x === 'string' || typeof x === 'boolean') return x;
    if (typeof x !== 'object') throw new Error(`cannot store a ${typeof x} in a cell`);
    if (ArrayBuffer.isView(x)) {
      const v = x as View, kind = KINDS.indexOf(v.constructor as (typeof KINDS)[number]);
      if (kind < 0) throw new Error('unsupported array in cell');
      const k = geo ? LANES[key] ?? 0 : 0, ok = k > 0 && v.length % k === 0;
      const how = !ok ? PLAIN : key === 'idx' && v instanceof Uint32Array ? INDEX : v instanceof Float32Array ? WORDS : v.BYTES_PER_ELEMENT === 1 ? BYTES : PLAIN;
      const at = size;
      parts.push({ v, how, k }); size += v.byteLength;
      return { $a: [kind, at, v.length, how, k] };
    }
    if (Array.isArray(x)) return Array.from(x, (e) => walk(e, '', false));
    const proto = Object.getPrototypeOf(x);
    if (proto !== Object.prototype && proto !== null) throw new Error(`cannot store ${x.constructor?.name} in a cell`);
    const o: Tree = {}, g = x.pos instanceof Float32Array && x.idx instanceof Uint32Array;
    for (const f of Object.keys(x)) { if (f[0] === '$') throw new Error(`reserved key ${f} in cell`); o[f] = walk(x[f], f, g); }
    return o;
  };
  const head = new TextEncoder().encode(JSON.stringify(walk(value, '', false)));
  const out = new Uint8Array(4 + head.length + size);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  let at = 4 + head.length;
  for (const { v, how, k } of parts) {
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    if (how === PLAIN) out.set(bytes, at);
    else if (how === BYTES) { const n = bytes.length / k; for (let c = 0; c < k; c++) for (let i = 0; i < n; i++) out[at + c * n + i] = bytes[i * k + c]; }
    else {
      const own = v.byteOffset & 3 ? bytes.slice().buffer : v.buffer, off = v.byteOffset & 3 ? 0 : v.byteOffset;
      if (how === INDEX) putIndex(new Uint32Array(own, off, v.length), out, at); else putWords(new Int32Array(own, off, v.length), k, out, at);
    }
    at += v.byteLength;
  }
  return out;
}

export function decodeCell<T>(buf: ArrayBuffer): T {
  const n = new DataView(buf).getUint32(0, true), base = 4 + n, src = new Uint8Array(buf);
  if (base > buf.byteLength) throw new Error('damaged cell');
  const walk = (x: Tree): Tree => {
    if (x === null || typeof x !== 'object') return x;
    if (Array.isArray(x)) { for (let i = 0; i < x.length; i++) x[i] = walk(x[i]); return x; }
    if (x.$a) {
      const [kind, off, len, how, k] = x.$a as number[], K = KINDS[kind];
      if (!K || !(off >= 0) || !(len >= 0) || base + off + len * K.BYTES_PER_ELEMENT > buf.byteLength) throw new Error('damaged cell');
      const at = base + off;
      if (how === PLAIN) return new K(buf.slice(at, at + len * K.BYTES_PER_ELEMENT));
      const v = new K(len);
      if (how === WORDS) getWords(src, at, new Int32Array(v.buffer), k);
      else if (how === INDEX) getIndex(src, at, v as Uint32Array);
      else if (how === BYTES) { const d = new Uint8Array(v.buffer), m = len / k; for (let c = 0; c < k; c++) { const a = at + c * m; for (let i = 0; i < m; i++) d[i * k + c] = src[a + i]; } }
      else throw new Error('damaged cell');
      return v;
    }
    if (x.$u) return undefined;
    if (x.$n) return Number(x.$n);
    for (const f in x) x[f] = walk(x[f]);
    return x;
  };
  return walk(JSON.parse(new TextDecoder().decode(src.subarray(4, base)))) as T;
}

export function buffersIn(x: unknown, out = new Set<ArrayBuffer>()) {
  if (x && typeof x === 'object') {
    if (ArrayBuffer.isView(x)) out.add(x.buffer as ArrayBuffer);
    else for (const k in x) buffersIn((x as Record<string, unknown>)[k], out);
  }
  return out;
}
