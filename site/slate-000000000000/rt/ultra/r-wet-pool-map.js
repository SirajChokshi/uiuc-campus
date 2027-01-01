// Tileable map of shallow dips and uneven wet film, made once at load. Lane `pool`.
//   r  height of the ground in dips, 0 deepest. Equalised, so a water level of x covers a share x.
//   g, b  gentle tilt of the surface along x and z, 0.5 level.
//   a  how thick the wet film lies, equalised.

export const SIDE = 256;

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Adds tileable gradient noise with `n` cells a side. */
function octave(out, S, n, amp, rnd) {
  const gx = new Float32Array(n * n), gy = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { const a = rnd() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  for (let y = 0; y < S; y++) {
    const v = (y / S) * n, j = Math.floor(v), fy = v - j, sy = fade(fy), r0 = (j % n) * n, r1 = ((j + 1) % n) * n;
    for (let x = 0; x < S; x++) {
      const u = (x / S) * n, i = Math.floor(u), fx = u - i, sx = fade(fx), i0 = i % n, i1 = (i + 1) % n;
      const a = gx[r0 + i0] * fx + gy[r0 + i0] * fy, b = gx[r0 + i1] * (fx - 1) + gy[r0 + i1] * fy;
      const c = gx[r1 + i0] * fx + gy[r1 + i0] * (fy - 1), d = gx[r1 + i1] * (fx - 1) + gy[r1 + i1] * (fy - 1);
      const t = a + (b - a) * sx;
      out[y * S + x] += (t + (c + (d - c) * sx - t) * sy) * amp;
    }
  }
}

/** Replaces values by their rank, 0..1. */
function equalise(a) {
  const B = 2048, h = new Float32Array(B + 1);
  let lo = Infinity, hi = -Infinity;
  for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const k = (B - 1) / Math.max(hi - lo, 1e-9);
  for (const v of a) h[((v - lo) * k) | 0]++;
  let run = 0;
  for (let i = 0; i < B; i++) { const c = h[i]; h[i] = (run + c / 2) / a.length; run += c; }
  for (let i = 0; i < a.length; i++) a[i] = h[(a[i] - lo) * k | 0];
  return a;
}

export function poolMap(S = SIDE) {
  const rnd = rng(4177), N = S * S;
  // Separate shallow basins of uneven size and stretch, so puddles stand apart.
  const dip = new Float32Array(N).fill(1);
  for (let b = 0; b < 44; b++) {
    const cx = rnd() * S, cy = rnd() * S, r = S * (0.025 + 0.045 * rnd() ** 1.5), e = 1 + 1.3 * rnd(), a = rnd() * Math.PI;
    const ca = Math.cos(a), sa = Math.sin(a), depth = 0.55 + 0.45 * rnd(), R = Math.ceil(r * e * 1.6);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const u = (x * ca + y * sa) / (r * e), v = (y * ca - x * sa) / r, q = Math.sqrt(u * u + v * v) / 1.6;
      if (q >= 1) continue;
      const k = ((((Math.floor(cy) + y) % S) + S) % S) * S + ((((Math.floor(cx) + x) % S) + S) % S);
      const h = 1 - depth * (1 - q * q) ** 2;
      // Soft union, so neighbouring basins merge without a crease.
      const m = Math.max(0.15 - Math.abs(h - dip[k]), 0) / 0.15;
      dip[k] = Math.min(h, dip[k]) - m * m * 0.0375;
    }
  }
  // Uneven shores. Level ground between basins stays above them.
  const shore = new Float32Array(N);
  octave(shore, S, 8, 0.3, rnd); octave(shore, S, 16, 0.4, rnd); octave(shore, S, 32, 0.28, rnd); octave(shore, S, 64, 0.14, rnd);
  for (let i = 0; i < N; i++) dip[i] += shore[i] * (0.15 + 0.85 * Math.min(1, (1 - dip[i]) * 3));
  equalise(dip);

  const swell = new Float32Array(N);
  octave(swell, S, 6, 1, rnd); octave(swell, S, 12, 0.6, rnd); octave(swell, S, 24, 0.3, rnd);
  const film = new Float32Array(N);
  octave(film, S, 4, 1, rnd); octave(film, S, 8, 0.7, rnd); octave(film, S, 16, 0.45, rnd); octave(film, S, 32, 0.3, rnd); octave(film, S, 64, 0.18, rnd);
  equalise(film);

  const out = new Uint8Array(N * 4), at = (x, y) => swell[((y + S) % S) * S + ((x + S) % S)];
  let sum = 0;
  for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) sum += (at(x + 1, y) - at(x - 1, y)) ** 2;
  const top = (2.5 * Math.sqrt(sum / (N / 4))) / 1.2;
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x;
    out[k * 4] = byte(dip[k]);
    out[k * 4 + 1] = byte(0.5 + (0.6 * (at(x + 1, y) - at(x - 1, y))) / top);
    out[k * 4 + 2] = byte(0.5 + (0.6 * (at(x, y + 1) - at(x, y - 1))) / top);
    out[k * 4 + 3] = byte(film[k]);
  }
  return out;
}

/** Uploads the map with its mip chain. */
export function uploadMap(G) {
  let px = poolMap(), w = SIDE;
  const mips = Math.log2(SIDE) + 1, t = G.upload('rwet-pool', w, w, 'rgba8unorm', px, 1, 0, null, mips);
  for (let m = 1; m < mips; m++) {
    const W = w >> 1, q = new Uint8Array(W * W * 4);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) {
      const o = (y * 2 * w + x * 2) * 4 + c;
      q[(y * W + x) * 4 + c] = (px[o] + px[o + 4] + px[o + w * 4] + px[o + w * 4 + 4] + 2) >> 2;
    }
    G.upload('rwet-pool', 0, 0, 'rgba8unorm', q, 1, m, t); px = q; w = W;
  }
  return t;
}
