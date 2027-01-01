
import type { ThinJob, Thinned } from './peek-thin.ts';

const MAGIC = 0x31544850;

class Hash {
  private a = 0x811c9dc5 | 0; private b = 0x9e3779b9 | 0; private c = 0x85ebca6b | 0; private d = 0x27d4eb2f | 0;
  words(w: Uint32Array) {
    let a = this.a ^ w.length, b = this.b, c = this.c, d = this.d;
    for (let i = 0; i < w.length; i++) {
      const x = w[i];
      a = Math.imul(a ^ x, 0x01000193); a = (a << 13) | (a >>> 19);
      b = Math.imul(b + x | 0, 0xcc9e2d51); b = (b << 15) | (b >>> 17);
      c = Math.imul(c ^ b ^ x, 0x1b873593); c = (c << 11) | (c >>> 21);
      d = (Math.imul(d ^ a, 0x5bd1e995) + c) | 0;
    }
    this.a = a; this.b = b; this.c = c; this.d = d;
  }
  floats(f: Float32Array) { this.words(new Uint32Array(f.buffer, f.byteOffset, f.length)); }
  text(s: string) { this.words(Uint32Array.from(s, (ch) => ch.charCodeAt(0))); }
  done() { return [this.a, this.b, this.c, this.d].map((v) => (v >>> 0).toString(16).padStart(8, '0')).join(''); }
}

const single = (_: string, v: unknown) => (typeof v === 'number' ? Math.fround(v) : v);

export function jobKey(job: ThinJob, code: string) {
  const h = new Hash();
  h.text(code);
  h.text(JSON.stringify([job.O, job.budget, job.opt, job.pieces], single));
  for (const s of job.shapes) { h.floats(s.pos); h.words(s.idx); }
  return h.done();
}

class Writer {
  b = new Uint8Array(1 << 16); n = 0;
  byte(v: number) { if (this.n === this.b.length) { const b = new Uint8Array(this.n * 2); b.set(this.b); this.b = b; } this.b[this.n++] = v; }
  int(v: number) { while (v > 127) { this.byte((v & 127) | 128); v = Math.floor(v / 128); } this.byte(v); }
  signed(v: number) { this.int(v < 0 ? -2 * v - 1 : 2 * v); }
  word(v: number) { for (let i = 0; i < 4; i++) this.byte((v >>> (i * 8)) & 255); }
}
class Reader {
  n = 0; b: Uint8Array;
  constructor(b: Uint8Array) { this.b = b; }
  byte() { if (this.n >= this.b.length) throw new Error('cut short'); return this.b[this.n++]; }
  int() { let v = 0, k = 1, c; do { c = this.byte(); v += (c & 127) * k; k *= 128; if (k > 2 ** 42) throw new Error('bad number'); } while (c & 128); return v; }
  signed() { const v = this.int(); return v % 2 ? -(v + 1) / 2 : v / 2; }
  word() { return (this.byte() | (this.byte() << 8) | (this.byte() << 16) | (this.byte() << 24)) >>> 0; }
}
const bits = (f: Float32Array) => new Uint32Array(f.buffer, f.byteOffset, f.length);

export function encodeThinned(job: ThinJob, res: NonNullable<Thinned>) {
  const w = new Writer();
  w.int(res.length);
  res.forEach((r, i) => {
    if (!r) { w.int(0); return; }
    const shaped = !(r instanceof Uint32Array), idx = shaped ? r.idx : r, pos = shaped ? r.pos : undefined;
    w.int(1 | (shaped ? 2 : 0) | (shaped && r.once ? 4 : 0) | (pos ? 8 : 0));
    w.int(idx.length);
    let last = 0;
    for (let k = 0; k < idx.length; k++) { w.signed(idx[k] - last); last = idx[k]; }
    if (pos) {
      const a = bits(job.shapes[job.pieces[i].g].pos), b = bits(pos), moved: number[] = [];
      for (let k = 0; k < b.length; k++) if (a[k] !== b[k]) moved.push(k);
      w.int(moved.length);
      last = 0;
      for (const k of moved) { w.int(k - last); last = k; w.word(b[k]); }
    }
  });
  return w.b.slice(0, w.n);
}

export function decodeThinned(job: ThinJob, bytes: Uint8Array): NonNullable<Thinned> | null {
  try {
    const r = new Reader(bytes), n = r.int();
    if (n !== job.pieces.length) return null;
    const out: NonNullable<Thinned> = [];
    for (let i = 0; i < n; i++) {
      const kind = r.int();
      if (!kind) { out.push(null); continue; }
      const src = job.shapes[job.pieces[i].g].pos, most = src.length / 3, len = r.int();
      if (len % 3 || len > bytes.length) return null;
      const idx = new Uint32Array(len);
      let last = 0;
      for (let k = 0; k < len; k++) { last += r.signed(); if (last < 0 || last >= most) return null; idx[k] = last; }
      if (!(kind & 2)) { out.push(idx); continue; }
      let pos: Float32Array | undefined;
      if (kind & 8) {
        pos = src.slice();
        const b = bits(pos), m = r.int();
        last = 0;
        for (let k = 0; k < m; k++) { last += r.int(); if (last >= b.length) return null; b[last] = r.word(); }
      }
      out.push({ idx, once: !!(kind & 4), pos });
    }
    return r.n === bytes.length ? out : null;
  } catch { return null; }
}

export function packBaked(list: [string, Uint8Array][]) {
  const w = new Writer();
  w.word(MAGIC); w.int(list.length);
  for (const [key, b] of list) { for (let i = 0; i < 32; i++) w.byte(key.charCodeAt(i)); w.int(b.length); for (const v of b) w.byte(v); }
  return w.b.slice(0, w.n);
}
export function unpackBaked(bytes: Uint8Array) {
  const out = new Map<string, Uint8Array>();
  try {
    const r = new Reader(bytes);
    if (r.word() !== MAGIC) return out;
    for (let n = r.int(); n > 0; n--) {
      let key = '';
      for (let i = 0; i < 32; i++) key += String.fromCharCode(r.byte());
      const len = r.int();
      if (r.n + len > bytes.length) throw new Error('cut short');
      out.set(key, bytes.subarray(r.n, r.n + len)); r.n += len;
    }
  } catch { out.clear(); }
  return out;
}

export const bakedName = (id: string, triangles: number) => `${id}-${triangles}`;
