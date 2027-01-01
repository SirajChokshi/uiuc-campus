// Tileable noise that breaks lamp streaks up: r broad, g and b medium, a fine. Mipped so it stays calm in motion.
export function streakNoise(G) {
  const n = 128;
  let s = 4711;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  let px = new Uint8Array(n * n * 4);
  const acc = new Float32Array(n * n);
  [[[4, 0.6], [8, 0.4]], [[8, 0.6], [16, 0.4]], [[8, 0.5], [16, 0.5]], [[32, 0.55], [64, 0.45]]].forEach((oct, c) => {
    acc.fill(0);
    for (const [P, amp] of oct) {
      const L = Float32Array.from({ length: P * P }, rnd);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const fx = (x / n) * P, fy = (y / n) * P, x0 = fx | 0, y0 = fy | 0, x1 = (x0 + 1) % P, y1 = (y0 + 1) % P;
        let a = fx - x0, b = fy - y0; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
        acc[y * n + x] += amp * ((L[y0 * P + x0] * (1 - a) + L[y0 * P + x1] * a) * (1 - b) + (L[y1 * P + x0] * (1 - a) + L[y1 * P + x1] * a) * b);
      }
    }
    for (let i = 0; i < n * n; i++) px[i * 4 + c] = Math.max(0, Math.min(255, (acc[i] - 0.5) * (c === 3 ? 2.4 : 1.8) * 255 + 128));
  });
  const mips = 8, t = G.upload('rwn-noise', n, n, 'rgba8unorm', px, 1, 0, null, mips);
  for (let m = 1, w = n; m < mips; m++, w >>= 1) {
    const W = w >> 1, q = new Uint8Array(W * W * 4);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) {
      const o = (y * 2 * w + x * 2) * 4 + c;
      q[(y * W + x) * 4 + c] = (px[o] + px[o + 4] + px[o + w * 4] + px[o + w * 4 + 4] + 2) >> 2;
    }
    G.upload('rwn-noise', 0, 0, 'rgba8unorm', q, 1, m, t); px = q;
  }
  return t;
}
