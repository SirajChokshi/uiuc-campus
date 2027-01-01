

export interface Split { normal: Uint8Array; shade: Uint8Array;   glow?: Uint8Array }

export const levelBytes = (n: number) => Math.max(1, n >> 2) ** 2 * 16;
export function chainBytes(n: number) { let b = 0; for (let s = n; s >= 1; s >>= 1) b += levelBytes(s); return b; }

const v = new Int32Array(16), pal = new Float64Array(8), pick = new Uint8Array(16), best = new Uint8Array(16);
const CODE8 = Uint8Array.of(1, 7, 6, 5, 4, 3, 2, 0), CODE6 = Uint8Array.of(0, 2, 3, 4, 5, 1);

function fit8(lo: number, hi: number) {
  const s = 7 / (hi - lo);
  for (let i = 0; i < 8; i++) pal[i] = lo + ((hi - lo) * i) / 7;
  let err = 0;
  for (let k = 0; k < 16; k++) {
    let i = Math.floor((v[k] - lo) * s + 0.5);
    i = i < 0 ? 0 : i > 7 ? 7 : i;
    pick[k] = i; const e = pal[i] - v[k]; err += e * e;
  }
  return err;
}

function fit6(lo: number, hi: number) {
  const s = hi > lo ? 5 / (hi - lo) : 0;
  for (let i = 0; i < 6; i++) pal[i] = lo + ((hi - lo) * i) / 5;
  let err = 0;
  for (let k = 0; k < 16; k++) {
    const x = v[k];
    let i = Math.floor((x - lo) * s + 0.5);
    i = i < 0 ? 0 : i > 5 ? 5 : i;
    let e = (pal[i] - x) ** 2;
    if (x * x < e) { e = x * x; i = 6; } else if ((255 - x) ** 2 < e) { e = (255 - x) ** 2; i = 7; }
    pick[k] = i; err += e;
  }
  return err;
}

const clamp8 = (x: number) => (x <= 0 ? 0 : x >= 255 ? 255 : Math.round(x));

function block(out: Uint8Array, o: number) {
  let lo = 255, hi = 0;
  for (let k = 0; k < 16; k++) { const x = v[k]; if (x < lo) lo = x; if (x > hi) hi = x; }
  if (lo === hi) { out[o] = out[o + 1] = lo; return; }
  let err = fit8(lo, hi), a = lo, b = hi, six = false;
  best.set(pick);
  if (hi - lo > 7) {
    let l = lo, h = hi;
    for (let it = 0; it < 2; it++) {
      let aa = 0, ab = 0, bb = 0, ax = 0, bx = 0;
      for (let k = 0; k < 16; k++) {
        const t = best[k] / 7, u = 1 - t, x = v[k];
        aa += u * u; ab += u * t; bb += t * t; ax += u * x; bx += t * x;
      }
      const det = aa * bb - ab * ab;
      if (det < 1e-6) break;
      l = clamp8((ax * bb - bx * ab) / det); h = clamp8((bx * aa - ax * ab) / det);
      if (h <= l || (l === a && h === b)) break;
      const e = fit8(l, h);
      if (e >= err) break;
      err = e; a = l; b = h; best.set(pick);
    }
    if (lo === 0 || hi === 255) {
      let l6 = 255, h6 = 0;
      for (let k = 0; k < 16; k++) { const x = v[k]; if (x > 0 && x < 255) { if (x < l6) l6 = x; if (x > h6) h6 = x; } }
      if (l6 <= h6) {
        const e = fit6(l6, h6);
        if (e < err) { err = e; a = l6; b = h6; six = true; best.set(pick); }
      }
    }
  }
  out[o] = six ? a : b; out[o + 1] = six ? b : a;
  for (let half = 0; half < 2; half++) {
    let bits = 0;
    for (let k = 0; k < 8; k++) {
      const i = best[half * 8 + k];
      bits |= (six ? (i < 6 ? CODE6[i] : i) : CODE8[i]) << (k * 3);
    }
    const p = o + 2 + half * 3;
    out[p] = bits; out[p + 1] = bits >> 8; out[p + 2] = bits >> 16;
  }
}

function encode(d: Uint8Array, n: number, c: number, out: Uint8Array, o: number) {
  const last = n - 1;
  for (let by = 0; by < n; by += 4) for (let bx = 0; bx < n; bx += 4) for (let ch = c; ch < c + 2; ch++, o += 8) {
    for (let k = 0; k < 16; k++) v[k] = d[(Math.min(by + (k >> 2), last) * n + Math.min(bx + (k & 3), last)) * 4 + ch];
    block(out, o);
  }
  return o;
}

export function halve(d: Uint8Array, n: number) {
  const m = n >> 1, out = new Uint8Array(m * m * 4), row = n * 4;
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
    const i = y * 2 * row + x * 8, o = (y * m + x) * 4;
    for (let c = 0; c < 4; c++) out[o + c] = (d[i + c] + d[i + 4 + c] + d[i + row + c] + d[i + row + 4 + c] + 2) >> 2;
  }
  return out;
}

export function splitLayer(a: Uint8Array, b: Uint8Array, n: number, glazed: boolean): Split {
  const normal = new Uint8Array(chainBytes(n)), shade = new Uint8Array(chainBytes(n));
  let d = b, o = 0;
  for (let s = n; s >= 1; s >>= 1) {
    encode(d, s, 0, normal, o);
    o = encode(d, s, 2, shade, o);
    if (s > 1) d = halve(d, s);
  }
  if (!glazed) return { normal, shade };
  const glow = new Uint8Array(n * n);
  for (let i = 0; i < glow.length; i++) glow[i] = a[i * 4 + 1];
  return { normal, shade, glow };
}

export function decode(src: Uint8Array, at: number, n: number, c: number, out: Uint8Array) {
  const p = new Float64Array(8);
  for (let by = 0; by < n; by += 4) for (let bx = 0; bx < n; bx += 4) for (let ch = c; ch < c + 2; ch++, at += 8) {
    const e0 = src[at], e1 = src[at + 1];
    p[0] = e0; p[1] = e1;
    if (e0 > e1) for (let i = 1; i < 7; i++) p[i + 1] = ((7 - i) * e0 + i * e1) / 7;
    else { for (let i = 1; i < 5; i++) p[i + 1] = ((5 - i) * e0 + i * e1) / 5; p[6] = 0; p[7] = 255; }
    for (let half = 0; half < 2; half++) {
      const q = at + 2 + half * 3, bits = src[q] | (src[q + 1] << 8) | (src[q + 2] << 16);
      for (let j = 0; j < 8; j++) {
        const k = half * 8 + j, x = bx + (k & 3), y = by + (k >> 2);
        if (x < n && y < n) out[(y * n + x) * 4 + ch] = Math.round(p[(bits >> (j * 3)) & 7]);
      }
    }
  }
  return out;
}
