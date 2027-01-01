// Quick stand-ins for the top mips of a BC7 texture: a lower level enlarged and packed as mode 6 blocks.
// They show only until the real blocks arrive.

/**
 * BC7 blocks of `src` (RGBA8, w x h) enlarged k times. Each output block is fitted from four samples of the
 * bilinear image; the other texels follow from their place between them.
 */
export function enlargedBC7(src, w, h, k, out = new Uint8Array(w * k * h * k)) {
  const W = w * k, H = h * k, bw = W >> 2, bh = H >> 2;
  const u = new Uint32Array(out.buffer, out.byteOffset, (W * H) >> 2);
  const axis = (n, N) => {
    const i0 = new Int32Array(N), i1 = new Int32Array(N), f = new Float32Array(N);
    for (let p = 0; p < N; p++) { const t = (p + 0.5) / k - 0.5, i = Math.floor(t); i0[p] = Math.max(0, i); i1[p] = Math.min(n - 1, i + 1); f[p] = t - i; }
    return [i0, i1, f];
  };
  const [x0, x1, fx] = axis(w, W), [y0, y1, fy] = axis(h, H);
  const c = new Float32Array(16), e = new Int32Array(8);
  // Weight of the far corner for each texel, in sixteenths.
  const ramp = new Uint8Array(16);
  let o = 0;
  for (let by = 0; by < bh; by++) {
    const ya = by * 4, yb = ya + 3;
    for (let bx = 0; bx < bw; bx++, o += 4) {
      const xa = bx * 4, xb = xa + 3;
      for (let n = 0; n < 4; n++) {
        const X = n & 1 ? xb : xa, Y = n & 2 ? yb : ya, gx = fx[X], gy = fy[Y];
        const p = (y0[Y] * w + x0[X]) * 4, q = (y0[Y] * w + x1[X]) * 4, r = (y1[Y] * w + x0[X]) * 4, s = (y1[Y] * w + x1[X]) * 4;
        for (let j = 0; j < 4; j++) c[n * 4 + j] = (src[p + j] * (1 - gx) + src[q + j] * gx) * (1 - gy) + (src[r + j] * (1 - gx) + src[s + j] * gx) * gy;
      }
      // Endpoints on the diagonal with the larger contrast.
      let d03 = 0, d12 = 0;
      for (let j = 0; j < 4; j++) { d03 += Math.abs(c[j] - c[12 + j]); d12 += Math.abs(c[4 + j] - c[8 + j]); }
      const flip = d12 > d03, A = flip ? 4 : 0, B = flip ? 8 : 12;
      const v0 = c[B] - c[A], v1 = c[B + 1] - c[A + 1], v2 = c[B + 2] - c[A + 2], v3 = c[B + 3] - c[A + 3];
      const len = v0 * v0 + v1 * v1 + v2 * v2 + v3 * v3, inv = len > 0 ? 15 / len : 0;
      for (let n = 0; n < 4; n++) {
        const m = n * 4;
        ramp[n] = Math.max(0, Math.min(15, Math.round(((c[m] - c[A]) * v0 + (c[m + 1] - c[A + 1]) * v1 + (c[m + 2] - c[A + 2]) * v2 + (c[m + 3] - c[A + 3]) * v3) * inv)));
      }
      const swap = ramp[0] > 7, P = swap ? B : A, Q = swap ? A : B;
      for (let j = 0; j < 4; j++) { e[j] = (c[P + j] + 0.5) >> 1; e[4 + j] = (c[Q + j] + 0.5) >> 1; }
      for (let j = 0; j < 8; j++) if (e[j] > 127) e[j] = 127;
      const pb = e[4] === 127 || e[7] === 127 ? 1 : 0;
      const t0 = swap ? 15 - ramp[0] : ramp[0], t1 = swap ? 15 - ramp[1] : ramp[1], t2 = swap ? 15 - ramp[2] : ramp[2], t3 = swap ? 15 - ramp[3] : ramp[3];
      let w2 = pb, w3 = 0;
      for (let y = 0; y < 4; y++) {
        const l = t0 * (3 - y) + t2 * y, r = t1 * (3 - y) + t3 * y;
        for (let x = 0; x < 4; x++) {
          const i = ((l * (3 - x) + r * x) * 0.11112 + 0.5) | 0, n = y * 4 + x;
          if (n === 0) w2 |= (i & 7) << 1; else if (n < 8) w2 |= i << (n * 4); else w3 |= i << ((n - 8) * 4);
        }
      }
      // mode 6 (7 bits), eight 7-bit endpoints, two p-bits, indices from bit 65.
      u[o] = (64 | (e[0] << 7) | (e[4] << 14) | (e[1] << 21) | (e[5] << 28)) >>> 0;
      u[o + 1] = ((e[5] >> 4) | (e[2] << 3) | (e[6] << 10) | (e[3] << 17) | (e[7] << 24)) >>> 0;
      u[o + 2] = w2 >>> 0; u[o + 3] = w3 >>> 0;
    }
  }
  return out;
}

/** Bytes of each level of a BC7 chain. */
export const chainSizes = (w, h, mips) => Array.from({ length: mips }, (_, m) => Math.max(1, (w >> m) >> 2) * Math.max(1, (h >> m) >> 2) * 16);
