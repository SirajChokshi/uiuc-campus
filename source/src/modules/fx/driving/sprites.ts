
function hash(x: number, y: number, s: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const p = hash(xi, yi, s), q = hash(xi + 1, yi, s), r = hash(xi, yi + 1, s), t = hash(xi + 1, yi + 1, s);
  return p + (q - p) * a + (r - p) * b + (p - q - r + t) * a * b;
}
function fbm(x: number, y: number, s: number, oct: number) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += noise(x + 40, y + 40, s + i) * amp; norm += amp;
    const nx = x * 1.6 - y * 1.2 + 17.1; y = x * 1.2 + y * 1.6 + 9.7; x = nx; amp *= 0.5;
  }
  return sum / norm;
}
function humps(x: number, y: number, s: number, oct: number) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += Math.sqrt(Math.abs(noise(x + 40, y + 40, s + i) * 2 - 1)) * amp; norm += amp;
    const nx = x * 1.7 - y * 1.1 + 5.3; y = x * 1.1 + y * 1.7 + 3.1; x = nx; amp *= 0.5;
  }
  return sum / norm;
}
const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ss = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function blur(src: Float32Array, n: number, r: number) {
  const tmp = new Float32Array(n * n), out = new Float32Array(n * n), k = 1 / (2 * r + 1);
  for (let pass = 0; pass < 2; pass++) {
    const from = pass ? tmp : src, to = pass ? out : tmp;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let s = 0;
      for (let d = -r; d <= r; d++) { const m = Math.min(n - 1, Math.max(0, i + d)); s += from[pass ? m * n + j : j * n + m]; }
      to[pass ? i * n + j : j * n + i] = s * k;
    }
  }
  return out;
}

export interface Cell { data: Uint8Array; size: number; cell: number; cx: number; cy: number }
function put({ data, size, cx, cy }: Cell, i: number, j: number, r: number, g: number, b: number, a: number) {
  const p = ((cy + j) * size + cx + i) * 4;
  data[p] = sat(r) * 255; data[p + 1] = sat(g) * 255; data[p + 2] = sat(b) * 255; data[p + 3] = sat(a) * 255;
}

export function paintBillow(c: Cell, seed: number) {
  const N = c.cell, H = new Float32Array(N * N), A = new Float32Array(N * N), D = new Float32Array(N * N);
  let k = 0;
  const rnd = () => hash(k++, 7, seed);
  const lobes: number[][] = [[0, 0, 0.56, 0.5]];
  for (let i = 0; i < 8; i++) {
    const a = ((i + rnd() * 0.8) / 8) * Math.PI * 2, d = 0.28 + rnd() * 0.18, r = 0.27 + rnd() * 0.12;
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    lobes.push([x, y, r, 0.3 + rnd() * 0.16]);
    for (let j = 0; j < 3; j++) {
      const b = rnd() * 6.28, e = r * (0.3 + rnd() * 0.5);
      lobes.push([x + Math.cos(b) * e, y + Math.sin(b) * e, 0.11 + rnd() * 0.08, 0.3 + rnd() * 0.22]);
    }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = ((i + 0.5) / N) * 2 - 1, y = ((j + 0.5) / N) * 2 - 1;
    const wx = x + (fbm(x * 2, y * 2, seed, 3) - 0.5) * 0.3, wy = y + (fbm(x * 2 + 9, y * 2 + 3, seed + 7, 3) - 0.5) * 0.3;
    let top = 0, sum = 0;
    for (const l of lobes) {
      const dx = wx - l[0], dy = wy - l[1], d2 = (dx * dx + dy * dy) / (l[2] * l[2]);
      if (d2 > 4) continue;
      sum += Math.exp(-d2 * 1.5);
      const h = l[3] * Math.sqrt(Math.max(0, 1 - d2 / 1.3));
      const e = Math.max(0, 0.12 - Math.abs(top - h));
      top = Math.max(top, h) + (e * e) / 0.48;
    }
    const n = fbm(wx * 2.8 + 3, wy * 2.8, seed + 30, 4), b = humps(wx * 3.4, wy * 3.4, seed + 20, 3);
    const dens = 1 - Math.exp(-sum * 1.2), edge = 1 - ss(0.62, 0.96, Math.hypot(x, y)), q = j * N + i;
    H[q] = (top * 0.8 + dens * 0.3) * (0.85 + 0.3 * b) * edge;
    D[q] = b * 0.5 + n * 0.5;
    A[q] = ss(0.04, 0.95, dens + (n - 0.5) * 0.6) * edge;
  }
  const soft = blur(H, N, Math.max(1, N >> 6)), wide = blur(blur(H, N, Math.max(2, N >> 4)), N, Math.max(2, N >> 5));
  const g = N * 0.022;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const q = j * N + i, x = ((i + 0.5) / N) * 2 - 1, y = ((j + 0.5) / N) * 2 - 1;
    const l = soft[j * N + Math.max(0, i - 1)], r = soft[j * N + Math.min(N - 1, i + 1)], d = soft[Math.max(0, j - 1) * N + i], u = soft[Math.min(N - 1, j + 1) * N + i];
    let nx = (l - r) * g + x * 0.8, ny = (d - u) * g + y * 0.8;
    const len = Math.hypot(nx, ny);
    if (len > 0.92) { nx *= 0.92 / len; ny *= 0.92 / len; }
    put(c, i, j, 0.5 + nx / 2, 0.55 + (D[q] - 0.53) * 1.5 + (soft[q] - wide[q]) * 5, 0.5 + ny / 2, A[q]);
  }
}

export function paintFlame(c: Cell, seed: number) {
  const N = c.cell;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = ((i + 0.5) / N) * 2 - 1, t = (j + 0.5) / N;
    const sway = (fbm(x * 1.3, t * 2.2, seed + 3, 3) - 0.5) * 0.9 * t;
    const n = fbm(x * 3.6 + sway * 2, t * 3, seed, 4), ridge = humps(x * 5 + sway * 3, t * 3.6, seed + 9, 3);
    const w = 0.62 * Math.pow(1 - t, 0.75) * (0.7 + 0.3 * ss(0, 0.2, t)) + 0.03;
    const d = Math.abs(x + sway) / w;
    const body = sat(1.15 - d * 0.9 - (n - 0.5) * (0.6 + 2.4 * t) - (0.55 - ridge) * t - t * 0.25);
    const a = ss(0.05, 0.7, body) * ss(0, 0.14, t) * (1 - ss(0.7, 0.96, t)) * (1 - ss(0.8, 0.97, Math.abs(x)));
    put(c, i, j, body * (1.15 - t * 0.9) * (0.6 + ridge * 0.7), (n - 0.5) * 1.6 + (ridge - 0.55) + 0.5, 1, a);
  }
}

export function paintSpray(c: Cell) {
  const N = c.cell, cov = new Float32Array(N * N), px = N / 128;
  let k = 0;
  const rnd = () => hash(k++, 3, 85), gauss = () => (rnd() + rnd() + rnd() - 1.5) * 0.55;
  for (let d = 0; d < 380; d++) {
    const x = gauss() * 1.1, y = gauss() * 0.85, I = (0.5 + x / 2) * N, J = (0.5 + y / 2) * N;
    const len = (3 + rnd() * 9) * px, w = Math.max(0.6, (0.6 + rnd() * 0.9) * px), a = 0.25 + rnd() * 0.6, slope = y * 0.3;
    for (let i = Math.max(0, Math.floor(I - len)); i <= Math.min(N - 1, I + len); i++) {
      const t = (i - I) / len;
      if (t <= -1) continue;
      const m = J + (i - I) * slope;
      for (let j = Math.max(0, Math.floor(m - w * 2.5)); j <= Math.min(N - 1, m + w * 2.5); j++) cov[j * N + i] += a * (1 - t * t) * Math.exp(-(((j - m) / w) ** 2));
    }
  }
  const r = Math.max(2, Math.round(7 * px)), haze = blur(blur(cov, N, r), N, r);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const q = j * N + i, x = ((i + 0.5) / N) * 2 - 1, y = ((j + 0.5) / N) * 2 - 1, drop = sat(cov[q]);
    put(c, i, j, 0.8 + drop * 0.2, 0.35 + drop * 0.65, 1, (drop * 0.6 + haze[q] * 1.5) * (1 - ss(0.65, 0.97, Math.hypot(x, y))));
  }
}
