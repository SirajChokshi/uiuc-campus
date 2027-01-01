
import { clamp, rng } from '../modules/world/util.ts';

function noise(n: number, px: number, py: number, oct: number, R: () => number) {
  const out = new Float32Array(n * n);
  let amp = 1;
  for (let o = 0; o < oct; o++, px *= 2, py *= 2, amp *= 0.55) {
    const L = Float32Array.from({ length: px * py }, () => R());
    for (let y = 0; y < n; y++) {
      const fy = (y / n) * py, j = Math.floor(fy), v = fy - j, b = v * v * (3 - 2 * v), r0 = j * px, r1 = ((j + 1) % py) * px;
      for (let x = 0; x < n; x++) {
        const fx = (x / n) * px, i = Math.floor(fx), u = fx - i, a = u * u * (3 - 2 * u), i1 = (i + 1) % px;
        out[y * n + x] += amp * ((L[r0 + i] * (1 - a) + L[r0 + i1] * a) * (1 - b) + (L[r1 + i] * (1 - a) + L[r1 + i1] * a) * b);
      }
    }
  }
  let m = 0, s = 0;
  for (const q of out) m += q;
  m /= out.length;
  for (const q of out) s += (q - m) ** 2;
  s = Math.sqrt(s / out.length) || 1;
  for (let i = 0; i < out.length; i++) out[i] = clamp(0.5 + (out[i] - m) / (s * 4.2), 0, 1);
  return out;
}

export function sprayTexels(n: number) {
  const R = rng(77), strands = noise(n, 24, 3, 3, R), fine = noise(n, 48, 8, 2, R), billow = noise(n, 4, 4, 5, R), lump = noise(n, 8, 6, 3, R);
  const drops = new Float32Array(n * n), lace = new Float32Array(n * n), k = n / 256;
  const blob = (f: Float32Array, cx: number, cy: number, rx: number, ry: number, v: number) => {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (d >= 1) continue;
      const i = (((y % n) + n) % n) * n + (((x % n) + n) % n);
      f[i] = Math.max(f[i], v * (1 - d * d));
    }
  };
  for (let i = 0; i < 900; i++) {
    const cx = R() * n, cy = R() * n, r = (1.2 + R() ** 3 * 3.2) * k;
    blob(drops, cx, cy, Math.max(r, 0.8), Math.max(r * (1.5 + R() * 2.5), 1.2), 0.45 + R() * 0.55);
  }
  const cells = 14, pts = Float32Array.from({ length: cells * cells * 2 }, () => R());
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, u = (x / n) * cells + (lump[i] - 0.5) * 0.8, v = (y / n) * cells + (billow[i] - 0.5) * 0.8, ci = Math.floor(u), cj = Math.floor(v);
    let a = 9, b = 9;
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
      const c = ((((cj + q) % cells) + cells) % cells * cells + ((((ci + p) % cells) + cells) % cells)) * 2;
      const d = Math.hypot(ci + p + pts[c] - u, cj + q + pts[c + 1] - v);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    lace[i] = clamp((1 - (b - a) * 2.2) * 0.6 + lump[i] * 0.7 - 0.15, 0, 1);
  }
  const out = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    out[i * 4] = clamp((strands[i] * 0.6 + fine[i] * 0.25 + lump[i] * 0.35 - 0.6) * 1.3 + 0.5, 0, 1) * 255;
    out[i * 4 + 1] = drops[i] * 255;
    out[i * 4 + 2] = billow[i] * 255;
    out[i * 4 + 3] = lace[i] * 255;
  }
  return out;
}
