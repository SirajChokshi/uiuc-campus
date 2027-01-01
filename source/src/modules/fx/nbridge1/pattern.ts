

export const W = 512, H = 384;
export const BAND = 128;

const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ss = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function rng(seed: number) {
  let s = seed;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 8) / 16777216; };
}

const L = 64;
function field(seed: number) {
  const r = rng(seed), t = new Float32Array(L * L);
  for (let i = 0; i < t.length; i++) t[i] = r();
  const one = (x: number, y: number, wrap = L) => {
    const xf = Math.floor(x), yf = Math.floor(y), u = x - xf, v = y - yf, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const i0 = xf & (wrap - 1), i1 = (xf + 1) & (wrap - 1), j0 = (yf & (L - 1)) * L, j1 = ((yf + 1) & (L - 1)) * L;
    const p = t[j0 + i0], q = t[j0 + i1], w = t[j1 + i0], e = t[j1 + i1];
    return p + (q - p) * a + (w - p) * b + (p - q - w + e) * a * b;
  };
  const many = (x: number, y: number) => one(x, y) * 0.55 + one(x * 2 + 17, y * 2 + 5) * 0.3 + one(x * 4 + 31, y * 4 + 11) * 0.15;
  return { one, many };
}

function* streak(d: Uint8Array) {
  const { one, many } = field(7), r = rng(99);
  const row = new Float32Array(BAND), dark = new Float32Array(BAND);
  for (let j = 0; j < BAND; j += 2) { row[j] = row[j + 1] = r(); dark[j] = dark[j + 1] = r(); }
  for (let i = 0; i < W; i++) {
    if (i % 128 === 127) yield;
    const u = i / W, sway = (one(u * 4, 3.5, 4) - 0.5) * 0.1, press = one(u * 4, 9.3, 4) * 0.65 + one(u * 8, 13.7, 8) * 0.35;
    for (let j = 0; j < BAND; j++) {
      const v = (j + 0.5) / BAND, y = v + sway;
      const body = Math.max(1 - ss(0.06, 0.24, Math.abs(y - 0.42)), 0.75 * (1 - ss(0.02, 0.1, Math.abs(y - 0.75))));
      const o = (j * W + i) * 4;
      if (body <= 0) { d[o + 3] = 200; continue; }
      const edge = ss(0.02, 0.1, v) * (1 - ss(0.9, 0.98, v)) * body;
      const k = Math.min(BAND - 1, Math.max(0, Math.floor(y * BAND)));
      const run = one(u * 8, k * 0.37, 8), run2 = one(u * 16, k * 0.61 + 30, 16);
      const paint = ss(0.55, 0.72, row[k] * 0.45 + run * 0.5 + press * 0.5 - 0.12 + (r() - 0.5) * 0.15);
      const grime = ss(0.56, 0.76, dark[k] * 0.4 + run2 * 0.6 + press * 0.3 - 0.1) * 0.9 + 0.1;
      const bare = ss(0.78, 0.86, row[(k + 40) & 127] * 0.5 + run2 * 0.5) * 0.7;
      d[o] = sat(paint * edge) * 255; d[o + 1] = sat(grime * edge) * 255; d[o + 2] = sat(bare * edge) * 255; d[o + 3] = sat(0.6 + run * 0.5) * 255;
    }
  }
}

function* blow(d: Uint8Array, x0: number, y0: number, seed: number) {
  const N = 256, crack = new Float32Array(N * N), rnd = rng(seed), { one, many } = field(seed + 1);
  const run = (x: number, y: number, a: number, len: number, w: number, deep: number) => {
    const head = a;
    for (let s = 0; s < len; s++) {
      a += (rnd() - 0.5) * 0.6 + (head - a) * 0.08;
      x += Math.cos(a); y += Math.sin(a);
      const r = w * (1 - (s / len) * 0.7);
      for (let j = Math.max(0, Math.floor(y - r - 1)); j <= Math.min(N - 1, y + r + 1); j++) for (let i = Math.max(0, Math.floor(x - r - 1)); i <= Math.min(N - 1, x + r + 1); i++) {
        const c = sat(r + 0.5 - Math.hypot(i - x, j - y));
        if (c > crack[j * N + i]) crack[j * N + i] = c;
      }
      if (deep < 2 && s > 12 && rnd() < 0.03) run(x, y, a + (rnd() < 0.5 ? -0.8 : 0.8), (len - s) * 0.6, r * 0.8, deep + 1);
    }
  };
  for (let n = 0; n < 7; n++) {
    const a = ((n + rnd() * 0.7) / 7) * Math.PI * 2;
    run(N / 2 + Math.cos(a) * 14, N / 2 + Math.sin(a) * 10, a, 65 + rnd() * 55, 1.5, 0);
  }
  for (let j = 0; j < N; j++) { if (j % 32 === 31) yield; for (let i = 0; i < N; i++) {
    const x = (i / N) * 2 - 1, y = (j / N) * 2 - 1, r = Math.hypot(x, y), o = ((y0 + j) * W + x0 + i) * 4;
    if (r > 0.97) { d[o + 3] = 200; continue; }
    const n = many(x * 3 + 9, y * 3 + 9), fine = many(x * 10 + 40, y * 10 + 40), edge = 1 - ss(0.75, 0.97, r);
    const smear = 1 - ss(0.4, 0.95, Math.hypot(x * 1.05, y * 2.4) + (n - 0.5) * 0.8);
    const lines = one(x * 3 + 5, y * 30 + 50) * 0.6 + fine * 0.4;
    const paint = smear * ss(0.45, 0.62, lines + smear * 0.12);
    const core = Math.hypot(x * 1.8, y * 2.8) + (n - 0.5) * 1.4 + (fine - 0.5) * 1.3;
    const bare = 1 - ss(0.36, 0.45, core), rim = (1 - ss(0.45, 0.6, core)) * (1 - bare);
    const grime = Math.max(crack[j * N + i] * (1 - bare * 0.5), rim * 0.7, smear * ss(0.55, 0.72, one(x * 4 + 21, y * 22 + 60)) * 0.85, smear * 0.4);
    d[o] = sat(paint * (1 - bare * 0.8) * edge) * 255; d[o + 1] = sat(grime * edge) * 255; d[o + 2] = sat(bare * 0.85 * edge) * 255;
    d[o + 3] = sat(0.45 + fine * 0.8) * 255;
  } }
}

export function* paintPattern(d: Uint8Array) {
  yield* streak(d);
  yield* blow(d, 0, BAND, 101);
  yield* blow(d, 256, BAND, 202);
}
