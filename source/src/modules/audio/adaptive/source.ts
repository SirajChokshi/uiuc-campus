
export interface Source {
  rate: number; length: number; channels: number;
  read(at: number, n: number, l: Float32Array, r: Float32Array, into?: number): void;
  close(): void;
}

export function wavSource(bytes: Uint8Array): Source | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (bytes.length < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  let ch = 0, rate = 0, bits = 0, fmt = 0;
  for (let o = 12; o + 8 <= bytes.length;) {
    const t = tag(o), n = v.getUint32(o + 4, true), b = o + 8;
    if (t === 'fmt ' && b + 16 <= bytes.length) { fmt = v.getUint16(b, true); ch = v.getUint16(b + 2, true); rate = v.getUint32(b + 4, true); bits = v.getUint16(b + 14, true); }
    if (t === 'data') {
      if (fmt !== 1 || bits !== 16 || ch < 1 || ch > 2 || rate < 8000 || rate > 96000) return null;
      const step = ch * 2, length = Math.floor(Math.min(n, bytes.length - b) / step);
      if (!length) return null;
      return {
        rate, length, channels: ch,
        read(at, k, l, r, into = 0) {
          for (let i = 0; i < k; i++) {
            const f = at + i, p = b + f * step;
            if (f < 0 || f >= length) { l[into + i] = r[into + i] = 0; continue; }
            l[into + i] = v.getInt16(p, true) / 32768; r[into + i] = ch > 1 ? v.getInt16(p + 2, true) / 32768 : l[into + i];
          }
        },
        close() {},
      };
    }
    o = b + n + (n & 1);
  }
  return null;
}

export const framesAt = (s: Source, rate: number) => (s.rate === rate ? s.length : Math.round((s.length * rate) / s.rate));

let tl = new Float32Array(0), tr = new Float32Array(0);

export function readAt(s: Source, rate: number, at: number, n: number, l: Float32Array, r: Float32Array, loop = 0) {
  const part = loop ? (a: number, k: number, o: number, L: Float32Array, R: Float32Array) => looped(s, rate, a, k, o, L, R, loop) : null;
  if (s.rate === rate) { if (part) part(at, n, 0, l, r); else s.read(at, n, l, r); return; }
  const k = s.rate / rate, need = Math.ceil(n * k) + 6;
  if (tl.length < need) { tl = new Float32Array(need); tr = new Float32Array(need); }
  const shift = loop ? Math.floor(Math.max(at, 0) / loop) * loop : 0, a = at - shift, base = Math.floor(a * k) - 1;
  if (part) part(base, need, 0, tl, tr); else s.read(base, need, tl, tr);
  for (let i = 0; i < n; i++) {
    const x = (a + i) * k - base, j = x | 0, t = x - j;
    l[i] = cubic(tl, j, t); r[i] = cubic(tr, j, t);
  }
}

function cubic(d: Float32Array, j: number, t: number) {
  const a = d[j - 1], b = d[j], c = d[j + 1], e = d[j + 2];
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - e + t * (3 * (b - c) + e - a)));
}

function looped(s: Source, rate: number, at: number, n: number, o: number, l: Float32Array, r: Float32Array, loop: number) {
  const len = Math.max(1, Math.round((loop * s.rate) / rate));
  if (at < 0) { const z = Math.min(n, -at); l.fill(0, o, o + z); r.fill(0, o, o + z); at += z; n -= z; o += z; }
  while (n > 0) {
    const f = at % len, k = Math.min(n, len - f);
    s.read(f, k, l, r, o);
    at += k; n -= k; o += k;
  }
}
