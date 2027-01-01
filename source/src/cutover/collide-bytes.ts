
const f32 = new Float32Array(1), f8 = new Uint8Array(f32.buffer);

export class Writer {
  private b = new Uint8Array(1024);
  n = 0;
  private room(k: number) {
    if (this.n + k <= this.b.length) return;
    const c = new Uint8Array(Math.max(this.b.length * 2, this.n + k));
    c.set(this.b.subarray(0, this.n)); this.b = c;
  }
  u(v: number) {
    if (!(v >= 0) || !Number.isInteger(v)) throw new RangeError(`not a count: ${v}`);
    this.room(8);
    while (v > 127) { this.b[this.n++] = (v % 128) | 128; v = Math.floor(v / 128); }
    this.b[this.n++] = v;
  }
  s(v: number) { this.u(v < 0 ? -2 * v - 1 : 2 * v); }
  bytes(a: Uint8Array) { this.u(a.length); this.raw(a); }
  raw(a: Uint8Array) { this.room(a.length); this.b.set(a, this.n); this.n += a.length; }
  str(s: string) { this.bytes(new TextEncoder().encode(s)); }
  f(v: number) { f32[0] = v; this.raw(f8); }
  done() { return this.b.slice(0, this.n); }
}

const text = new TextDecoder();

export class Reader {
  readonly b: Uint8Array;
  at = 0;
  constructor(b: Uint8Array) { this.b = b; }
  get end() { return this.at >= this.b.length; }
  u() {
    let v = 0, k = 1, c: number;
    do {
      if (this.at >= this.b.length) throw new RangeError('cell data ends early');
      c = this.b[this.at++]; v += (c & 127) * k; k *= 128;
    } while (c & 128);
    return v;
  }
  s() { const v = this.u(); return v % 2 ? -(v + 1) / 2 : v / 2; }
  raw(n: number) {
    if (this.at + n > this.b.length) throw new RangeError('cell data ends early');
    const a = this.b.subarray(this.at, this.at + n); this.at += n;
    return a;
  }
  bytes() { return this.raw(this.u()); }
  str() { return text.decode(this.bytes()); }
  f() { f8.set(this.raw(4)); return f32[0]; }
  n(each = 1) { const v = this.u(); if (v * each > this.b.length - this.at) throw new RangeError('cell data is damaged'); return v; }
}
