


import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const IMAGE = 0, SAME = 1, TRI = 2, SEQ = 3, ATTR = 4, GRID = 5, OCT = 6, EXP = 7;

async function inflate(src: Uint8Array, size: number): Promise<Uint8Array> {
  const z = new DecompressionStream('deflate-raw'), w = z.writable.getWriter();
  w.write(src as Uint8Array<ArrayBuffer>).then(() => w.close()).catch(() => {});
  const r = z.readable.getReader(), out = new Uint8Array(size);
  for (let at = 0; ;) {
    const { done, value } = await r.read();
    if (done) { if (at !== size) throw new Error('short deflate stream'); return out; }
    out.set(value, at);
    at += value.length;
  }
}

class Reader {
  b: Uint8Array; v: DataView; at: number;
  constructor(b: Uint8Array, at = 0) { this.b = b; this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); this.at = at; }
  u() {
    let n = 0, k = 1, c: number;
    do { c = this.b[this.at++]; if (c === undefined) throw new Error('short table'); n += (c & 127) * k; k *= 128; } while (c & 128);
    return n;
  }
  i() { const n = this.u(); return n % 2 ? -(n + 1) / 2 : n / 2; }
  f32() { this.at += 4; return this.v.getFloat32(this.at - 4, true); }
  f64() { this.at += 8; return this.v.getFloat64(this.at - 8, true); }
}

let scratch = new ArrayBuffer(1 << 16);
const room = (n: number) => (n > 1 << 24 ? new ArrayBuffer(n) : scratch.byteLength >= n ? scratch : (scratch = new ArrayBuffer(Math.min(1 << 24, Math.max(n, scratch.byteLength * 2)))));
const bases = new Float64Array(8), lows = new Float64Array(8), highs = new Float64Array(8);

export async function unpack(bytes: Uint8Array): Promise<ArrayBuffer> {
  if (!MeshoptDecoder.supported) throw new Error('meshopt needs WebAssembly');
  await MeshoptDecoder.ready;
  const h = new Reader(bytes), inflated = h.u(), stored = h.u();
  if (h.at + stored > bytes.length) throw new Error('short file');
  if (inflated > 2 ** 31) throw new Error('bad size');
  const packed = bytes.subarray(h.at, h.at + stored);
  return rebuild(inflated ? await inflate(packed, inflated) : packed, bytes.subarray(h.at + stored));
}

function rebuild(body: Uint8Array, images: Uint8Array): ArrayBuffer {
  const r = new Reader(body), size = r.u(), table = r.u(), rows = r.u(), streams = r.u();
  if (size > 2 ** 31) throw new Error('bad size');
  const out = new Uint8Array(size), all = new Float32Array(out.buffer, 0, size >> 2);
  let at = 0, data = r.at + table, rest = data + streams, img = 0;
  const coded = rest;
  const verbatim = (n: number) => { out.set(body.subarray(rest, rest + n), at); rest += n; at += n; };
  for (let row = 0; row < rows; row++) {
    const kind = r.u();
    at += r.u();
    const gap = r.u();
    if (gap) verbatim(gap);
    if (kind === IMAGE) { const n = r.u(); out.set(images.subarray(img, img + n), at); img += n; at += n; continue; }
    if (kind === SAME) { const n = r.u(), back = r.u(); out.copyWithin(at, at - back, at - back + n); at += n; continue; }
    const count = r.u(), len = r.u(), src = body.subarray(data, (data += len));
    switch (kind) {
      case TRI: case SEQ: {
        const w = r.u(), fn = kind === TRI ? MeshoptDecoder.decodeIndexBuffer : MeshoptDecoder.decodeIndexSequence;
        if (w > 1) fn(out.subarray(at, at + count * w), count, w, src);
        else { const m = room(count * 2); fn(new Uint8Array(m, 0, count * 2), count, 2, src); out.set(new Uint16Array(m, 0, count), at); }
        at += count * w;
        break;
      }
      case ATTR: {
        const w = r.u(), stride = (w + 3) & ~3;
        if (w === stride) MeshoptDecoder.decodeVertexBuffer(out.subarray(at, at + count * w), count, w, src);
        else {
          const m = new Uint8Array(room(count * stride), 0, count * stride);
          MeshoptDecoder.decodeVertexBuffer(m, count, stride, src);
          for (let i = 0, o = at, p = 0; i < count; i++, p += stride) for (let k = 0; k < w; k++) out[o++] = m[p + k];
        }
        at += count * w;
        break;
      }
      case GRID: {
        const mode = r.u(), k = (mode & 7) + 1, w = 1 << ((mode >> 3) & 3), clamp = mode & 32;
        const stride = (k * w + 3) & ~3, cells = stride / w, step = r.f64();
        for (let c = 0; c < k; c++) { bases[c] = r.i(); lows[c] = clamp ? r.f32() : -Infinity; highs[c] = clamp ? r.f32() : Infinity; }
        const m = room(count * stride);
        MeshoptDecoder.decodeVertexBuffer(new Uint8Array(m, 0, count * stride), count, stride, src);
        const q = w === 1 ? new Uint8Array(m, 0, count * cells) : w === 2 ? new Uint16Array(m, 0, count * cells) : new Uint32Array(m, 0, count * cells);
        for (let c = 0; c < k; c++) {
          const b = bases[c], l = lows[c], u = highs[c];
          for (let p = c, o = (at >> 2) + c, end = o + count * k; o < end; o += k, p += cells) {
            const x = (b + q[p]) * step;
            all[o] = x < l ? l : x > u ? u : x;
          }
        }
        at += count * k * 4;
        break;
      }
      case OCT: {
        const mode = r.u(), k = mode & 1 ? 4 : 3, w = mode & 2 ? 2 : 1, stride = 4 * w, inv = 1 / r.u();
        const m = room(count * stride);
        MeshoptDecoder.decodeVertexBuffer(new Uint8Array(m, 0, count * stride), count, stride, src);
        const q = w === 1 ? new Int8Array(m) : new Int16Array(m);
        for (let i = 0, p = 0, o = at >> 2; i < count; i++, p += 4, o += k) {
          let x = q[p] * inv, y = q[p + 1] * inv;
          const z = 1 - Math.abs(x) - Math.abs(y);
          if (z < 0) { const ox = x; x = (1 - Math.abs(y)) * (ox < 0 ? -1 : 1); y = (1 - Math.abs(ox)) * (y < 0 ? -1 : 1); }
          if (!(q[p + 2] & 2)) { const s = 1 / Math.sqrt(x * x + y * y + z * z); all[o] = x * s; all[o + 1] = y * s; all[o + 2] = z * s; }
          if (k === 4) all[o + 3] = q[p + 2] & 1 ? -1 : 1;
        }
        at += count * k * 4;
        break;
      }
      case EXP: {
        const w = r.u() * 4;
        MeshoptDecoder.decodeVertexBuffer(out.subarray(at, at + count * w), count, w, src, 'EXPONENTIAL');
        at += count * w;
        break;
      }
      default: throw new Error(`unknown segment ${kind}`);
    }
  }
  verbatim(body.length - rest);
  if (data !== coded || at !== size || img !== images.length) throw new Error('size mismatch');
  return out.buffer;
}
