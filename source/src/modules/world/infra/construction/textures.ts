import { hash2, smooth } from '../../util.ts';

function tile(x: number, y: number, n: number, s: number) {
  const fx = x * n, fy = y * n, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const h = (p: number, q: number) => hash2(((p % n) + n) % n, ((q % n) + n) % n, s);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}
function stretch(x: number, y: number, nx: number, ny: number, s: number) {
  const fx = x * nx, fy = y * ny, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const h = (p: number, q: number) => hash2(p % nx, q % ny, s);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}
const fbm = (x: number, y: number, n: number, s: number, oct = 4) => { let t = 0, w = 0.5, sum = 0; for (let o = 0; o < oct; o++) { t += tile(x, y, n << o, s + o) * w; sum += w; w *= 0.5; } return t / sum; };

export interface Pixels { n: number; a: Uint8Array; b: Uint8Array }

function normals(H: Float32Array, n: number, k: number) {
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, dx = (H[y * n + ((x + 1) % n)] - H[y * n + ((x + n - 1) % n)]) * k, dy = (H[((y + 1) % n) * n + x] - H[((y + n - 1) % n) * n + x]) * k, l = Math.hypot(dx, dy, 1);
    out[i * 4] = (-dx / l) * 127 + 128; out[i * 4 + 1] = (-dy / l) * 127 + 128; out[i * 4 + 2] = 255; out[i * 4 + 3] = 255;
  }
  return out;
}

const byte = (v: number) => Math.max(0, Math.min(255, v));

export function groundPixels(n: number) {
  const C = n / 2, a = new Uint8Array(n * n * 4), nm = new Uint8Array(n * n * 4), d = new Uint8Array(n * n * 4), H = new Float32Array(C * C);
  const base = [[88, 70, 58], [124, 116, 106], [94, 76, 62], [40, 32, 26]];
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * C, oy = cell < 2 ? C : 0, A = new Float32Array(C * C), R = new Float32Array(C * C);
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
      const u = x / C, v = y / C, i = y * C + x, o = ((oy + y) * n + ox + x) * 4, big = fbm(u, v, 4, 3 + cell), grit = fbm(u, v, 24, 9 + cell, 2);
      let tone = (0.8 + big * 0.4) * (0.75 + grit * 0.5);
      H[i] = grit; R[i] = 0.95; A[i] = (grit - 0.5) * 0.6 + (big - 0.5) * 0.4 + 0.5;
      if (cell === 0) {
        const c = Math.abs(Math.abs((u - 0.5) * 3.8) - 0.95), inR = 1 - smooth(0.26, 0.34, c), tread = (v * 22 + c * 2.2) % 1 < 0.4 ? 1 : 0, cut = inR * (tread ? 0.55 : 1);
        const berm = Math.exp(-(((c - 0.4) / 0.09) ** 2)), wet = inR * smooth(0.55, 0.65, fbm(u, v, 4, 20));
        H[i] = -cut + berm * (0.5 + grit) * 0.6 + grit * 0.8; R[i] = 0.95 - wet * 0.5;
        tone *= (1 - cut * 0.28) * (1 + berm * 0.12) * (1 - wet * 0.25);
        A[i] = Math.min(1, Math.max(0.25 + 0.4 * smooth(0.35, 0.65, big), inR * 0.92, berm * 0.8)) * smooth(0.5, 0.38, Math.abs(u - 0.5));
      } else if (cell === 3) A[i] = 0.6;
      for (let j = 0; j < 3; j++) a[o + j] = byte(base[cell][j] * tone);
      a[o + 3] = 255;
      d[o] = byte(A[i] * 255); d[o + 1] = R[i] * 255; d[o + 3] = 255;
    }
    const N = normals(H, C, (C / 256) * 2);
    for (let y = 0; y < C; y++) nm.set(N.subarray(y * C * 4, (y + 1) * C * 4), ((oy + y) * n + ox) * 4);
  }
  return { a, n: nm, d };
}

export function netPixels(n: number): Pixels {
  const a = new Uint8Array(n * n * 4), H = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, i = y * n + x, mid = fbm(u, v, 8, 7, 3), run = stretch(u, v, 48, 2, 5);
    const knit = (x + (y >> 1)) % 3 === 0 ? -25 : 12;
    H[i] = mid * 6 + knit * 0.01;
    a[i * 4] = byte(255 * smooth(0.5, 0.8, run) * smooth(0.3, 1, v + (run - 0.5)));
    a[i * 4 + 1] = byte(fbm(u, v, 6, 12) * 220); a[i * 4 + 2] = byte(128 + knit + (hash2(x, y, 1) - 0.5) * 30); a[i * 4 + 3] = 255;
  }
  return { n, a, b: normals(H, n, (n / 512) * 2.5) };
}
