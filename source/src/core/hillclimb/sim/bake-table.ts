

export const bakeFile = (tier: string) => `modules/hillclimb/bake-${tier}.bin`;
export const BAKE_FORMAT = 1;
const MAGIC = 0x4b424347;

export interface Recorded {
  inputs: string;
  meta?: unknown;
  records: [key: string, value: unknown][];
}

interface TableHead { inputs: string; meta?: unknown; keys: string[]; ends: number[] }
interface Head { v: number; stamp: string; strings: string[]; shapes: string[][]; tables: Record<string, TableHead> }

const T = { undef: 0, nul: 1, no: 2, yes: 3, int: 4, f64: 5, str: 6, arr: 7, obj: 8, bytes: 9, f32s: 10 } as const;

class Writer {
  buf = new Uint8Array(1 << 16);
  view = new DataView(this.buf.buffer);
  n = 0;
  strings: string[] = [];
  shapes: string[][] = [];
  private sid = new Map<string, number>();
  private kid = new Map<string, number>();

  private room(k: number) {
    if (this.n + k <= this.buf.length) return;
    const b = new Uint8Array(Math.max(this.buf.length * 2, this.n + k));
    b.set(this.buf.subarray(0, this.n));
    this.buf = b; this.view = new DataView(b.buffer);
  }
  private uint(v: number) {
    this.room(5);
    while (v > 127) { this.buf[this.n++] = (v & 127) | 128; v >>>= 7; }
    this.buf[this.n++] = v;
  }
  private str(s: string) {
    let i = this.sid.get(s);
    if (i === undefined) this.sid.set(s, (i = this.strings.push(s) - 1));
    return i;
  }
  write(v: unknown) {
    this.room(16);
    if (v === undefined) this.buf[this.n++] = T.undef;
    else if (v === null) this.buf[this.n++] = T.nul;
    else if (typeof v === 'boolean') this.buf[this.n++] = v ? T.yes : T.no;
    else if (typeof v === 'number') {
      if (Number.isInteger(v) && v >= 0 && v < 2 ** 31 && !Object.is(v, -0)) { this.buf[this.n++] = T.int; this.uint(v); }
      else { this.buf[this.n++] = T.f64; this.view.setFloat64(this.n, v, true); this.n += 8; }
    } else if (typeof v === 'string') { this.buf[this.n++] = T.str; this.uint(this.str(v)); }
    else if (Array.isArray(v)) { this.buf[this.n++] = T.arr; this.uint(v.length); for (let i = 0; i < v.length; i++) this.write(v[i]); }
    else if (v instanceof Uint8Array || v instanceof Float32Array) {
      this.buf[this.n++] = v instanceof Uint8Array ? T.bytes : T.f32s;
      this.uint(v.length); this.room(v.byteLength);
      this.buf.set(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), this.n); this.n += v.byteLength;
    } else if (typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
      const keys = Object.keys(v), id = JSON.stringify(keys);
      let k = this.kid.get(id);
      if (k === undefined) this.kid.set(id, (k = this.shapes.push(keys) - 1));
      this.buf[this.n++] = T.obj; this.uint(k);
      for (const key of keys) this.write((v as Record<string, unknown>)[key]);
    } else throw new Error(`bake: cannot store ${Object.prototype.toString.call(v)}`);
  }
}

class Reader {
  at = 0;
  private buf: Uint8Array; private view: DataView; private head: Head;
  constructor(buf: Uint8Array, head: Head) { this.buf = buf; this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength); this.head = head; }
  private uint() {
    let v = 0, s = 0, b: number;
    do { b = this.buf[this.at++]; v |= (b & 127) << s; s += 7; } while (b > 127);
    return v;
  }
  read(): unknown {
    switch (this.buf[this.at++]) {
      case T.undef: return undefined;
      case T.nul: return null;
      case T.no: return false;
      case T.yes: return true;
      case T.int: return this.uint();
      case T.f64: { const v = this.view.getFloat64(this.at, true); this.at += 8; return v; }
      case T.str: return this.head.strings[this.uint()];
      case T.arr: { const n = this.uint(), a = new Array(n); for (let i = 0; i < n; i++) a[i] = this.read(); return a; }
      case T.obj: { const o: Record<string, unknown> = {}; for (const k of this.head.shapes[this.uint()]) o[k] = this.read(); return o; }
      case T.bytes: { const n = this.uint(); this.at += n; return this.buf.slice(this.at - n, this.at); }
      case T.f32s: { const n = this.uint() * 4; this.at += n; return new Float32Array(this.buf.slice(this.at - n, this.at).buffer); }
      default: throw new Error('bake: damaged record');
    }
  }
}

export function packBake(stamp: string, tables: Record<string, Recorded>): Uint8Array {
  const w = new Writer(), heads: Record<string, TableHead> = {};
  for (const [name, t] of Object.entries(tables)) {
    const h: TableHead = { inputs: t.inputs, meta: t.meta, keys: [], ends: [] };
    for (const [k, v] of t.records) { w.write(v); h.keys.push(k); h.ends.push(w.n); }
    heads[name] = h;
  }
  const head = new TextEncoder().encode(JSON.stringify({ v: BAKE_FORMAT, stamp, strings: w.strings, shapes: w.shapes, tables: heads } satisfies Head));
  const out = new Uint8Array(8 + head.length + w.n), d = new DataView(out.buffer);
  d.setUint32(0, MAGIC, true); d.setUint32(4, head.length, true);
  out.set(head, 8); out.set(w.buf.subarray(0, w.n), 8 + head.length);
  return out;
}

export class BakeTable<V = unknown, M = unknown> {
  readonly inputs: string;
  readonly meta: M;
  private at = new Map<string, number>();
  private ends: number[];
  private start: number;
  private reader: Reader;
  constructor(h: TableHead, start: number, reader: Reader) {
    this.inputs = h.inputs; this.meta = h.meta as M; this.ends = h.ends; this.start = start; this.reader = reader;
    h.keys.forEach((k, i) => this.at.set(k, i));
  }
  get size() { return this.at.size; }
  keys() { return this.at.keys(); }
  has(key: string) { return this.at.has(key); }
  get(key: string): V | undefined {
    const i = this.at.get(key);
    if (i === undefined) return undefined;
    this.reader.at = i ? this.ends[i - 1] : this.start;
    return this.reader.read() as V;
  }
}

export class Bake {
  readonly stamp: string;
  readonly bytes: number;
  private tables = new Map<string, BakeTable>();
  constructor(buf: ArrayBuffer) {
    const d = new DataView(buf);
    if (buf.byteLength < 8 || d.getUint32(0, true) !== MAGIC) throw new Error('bake: not a bake file');
    const len = d.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len))) as Head;
    if (head.v !== BAKE_FORMAT) throw new Error(`bake: format ${head.v}`);
    this.stamp = head.stamp; this.bytes = buf.byteLength;
    const r = new Reader(new Uint8Array(buf, 8 + len), head);
    let start = 0;
    for (const [name, h] of Object.entries(head.tables)) { this.tables.set(name, new BakeTable(h, start, r)); start = h.ends[h.ends.length - 1] ?? start; }
  }
  table<V, M = unknown>(name: string, inputs: string): BakeTable<V, M> | undefined {
    const t = this.tables.get(name);
    return t && t.inputs === inputs ? (t as BakeTable<V, M>) : undefined;
  }
}

export function fingerprint(v: unknown): string {
  const s = JSON.stringify(v);
  let a = 0x811c9dc5, b = 0x01000193 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b + c, 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0') + s.length.toString(16);
}
