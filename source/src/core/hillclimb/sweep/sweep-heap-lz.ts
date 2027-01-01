
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { ignoreBOM: true });
export const bytesOf = (s: string) => enc.encode(s);
export const textOf = (b: Uint8Array) => dec.decode(b);

const BITS = 14, MIN = 4, WINDOW = 0xffff, DEPTH = 4;
const hashAt = (b: Uint8Array, i: number) => Math.imul(b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24), 0x9e3779b1) >>> (32 - BITS);

let head: Int32Array | undefined, prev: Int32Array | undefined, out: Uint8Array | undefined;

export function pack(B: Uint8Array): Uint8Array {
  const n = B.length, H = (head ??= new Int32Array(1 << BITS)), P = (prev ??= new Int32Array(WINDOW + 1));
  if (!out || out.length < n + (n >> 7) + 16) out = new Uint8Array(n * 2 + 16);
  const O = out;
  H.fill(-1);
  let w = 0, lit = 0, i = 0;
  const more = (v: number) => { while (v >= 255) { O[w++] = 255; v -= 255; } O[w++] = v; };
  const lits = (len: number, m: number) => {
    O[w++] = (Math.min(len, 15) << 4) | Math.min(m, 15);
    if (len >= 15) more(len - 15);
    for (let k = 0; k < len; k++) O[w++] = B[lit + k];
  };
  while (i + MIN <= n) {
    const h = hashAt(B, i), lim = n - i;
    let best = 0, from = 0, c = H[h];
    P[i & WINDOW] = c; H[h] = i;
    for (let d = 0; d < DEPTH && c >= 0 && i - c <= WINDOW; d++) {
      if (best < lim && B[c + best] === B[i + best]) {
        let l = 0;
        while (l < lim && B[c + l] === B[i + l]) l++;
        if (l > best) { best = l; from = c; if (l >= 48) break; }
      }
      const q = P[c & WINDOW];
      if (q >= c) break;
      c = q;
    }
    if (best < MIN) { i++; continue; }
    const m = best - MIN, dist = i - from;
    lits(i - lit, m);
    O[w++] = dist; O[w++] = dist >> 8;
    if (m >= 15) more(m - 15);
    const stop = i + best;
    for (i++; i < stop && i + MIN <= n; i++) { const g = hashAt(B, i); P[i & WINDOW] = H[g]; H[g] = i; }
    lit = i = stop;
  }
  lits(n - lit, 0);
  return O.slice(0, w);
}

export function unpack(p: Uint8Array, n: number): Uint8Array {
  const o = new Uint8Array(n);
  let r = 0, w = 0;
  for (;;) {
    const tok = p[r++];
    let len = tok >> 4, v;
    if (len === 15) do { v = p[r++]; len += v; } while (v === 255);
    for (let k = 0; k < len; k++) o[w++] = p[r++];
    if (w >= n) return o;
    const dist = p[r] | (p[r + 1] << 8); r += 2;
    let m = tok & 15;
    if (m === 15) do { v = p[r++]; m += v; } while (v === 255);
    for (let k = m + MIN, f = w - dist; k > 0; k--) o[w++] = o[f++];
  }
}
