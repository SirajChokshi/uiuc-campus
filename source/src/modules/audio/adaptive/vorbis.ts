import type { Source } from './source.ts';
import { VORBIS_WASM } from './vorbis-wasm.ts';

interface Lib {
  memory: WebAssembly.Memory;
  valloc(n: number): number; vfree(p: number): void;
  vopen(p: number, n: number): number; vclose(v: number): void;
  vrate(v: number): number; vchans(v: number): number; vlen(v: number): number;
  vseek(v: number, at: number): number;
  vread(v: number, l: number, r: number, n: number): number;
}

const BLOCK = 4096;
let lib: Lib | null = null, scratch = 0;

function load(): Lib {
  if (lib) return lib;
  const text = atob(VORBIS_WASM), bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  const env = { sin: Math.sin, cos: Math.cos, exp: Math.exp, log: Math.log, pow: Math.pow, ldexp: (a: number, b: number) => a * 2 ** b };
  lib = new WebAssembly.Instance(new WebAssembly.Module(bytes), { env }).exports as unknown as Lib;
  scratch = lib.valloc(BLOCK * 8);
  return lib;
}

export const decoderBytes = () => lib?.memory.buffer.byteLength ?? 0;

export class Vorbis implements Source {
  readonly rate: number; readonly length: number; readonly channels: number;
  private x: Lib;
  private data: number;
  private v: number;
  private pos = 0;

  private constructor(x: Lib, data: number, v: number) {
    this.x = x; this.data = data; this.v = v;
    this.rate = x.vrate(v); this.channels = x.vchans(v); this.length = x.vlen(v);
  }

  static open(bytes: Uint8Array): Vorbis | null {
    const x = load(), data = x.valloc(bytes.length);
    if (!data) return null;
    new Uint8Array(x.memory.buffer, data, bytes.length).set(bytes);
    const v = x.vopen(data, bytes.length);
    if (!v) { x.vfree(data); return null; }
    const s = new Vorbis(x, data, v);
    if (!(s.length > 0 && s.rate >= 8000 && s.rate <= 96000)) { s.close(); return null; }
    return s;
  }

  read(at: number, n: number, l: Float32Array, r: Float32Array, into = 0) {
    const x = this.x, end = Math.min(at + n, this.length), first = Math.max(at, 0);
    if (first !== at || end !== at + n || !this.v) { l.fill(0, into, into + n); r.fill(0, into, into + n); }
    if (!this.v || end <= first) return;
    if (first !== this.pos) {
      if (!x.vseek(this.v, first)) { this.pos = -1; l.fill(0, into, into + n); r.fill(0, into, into + n); return; }
      this.pos = first;
    }
    let o = into + first - at;
    for (let left = end - first; left > 0;) {
      const k = x.vread(this.v, scratch, scratch + BLOCK * 4, Math.min(left, BLOCK));
      if (k <= 0) { l.fill(0, o, o + left); r.fill(0, o, o + left); this.pos = -1; return; }
      const buf = x.memory.buffer;
      l.set(new Float32Array(buf, scratch, k), o); r.set(new Float32Array(buf, scratch + BLOCK * 4, k), o);
      o += k; left -= k; this.pos += k;
    }
  }

  close() {
    if (!this.v) return;
    this.x.vclose(this.v); this.x.vfree(this.data); this.v = 0;
  }
}
