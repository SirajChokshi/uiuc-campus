import type { Baked } from './textures.ts';

export const SPRAY_CELLS = 2;

const q8 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 255 : Math.round(x * 255));
const enc = (x: number) => q8(Math.sqrt(Math.max(0, x) / 3));

export function bakeSprays(N: number): Baked {
  const S = N / SPRAY_CELLS, A = new Uint8Array(N * N * 4), B = new Uint8Array(N * N * 4);
  let seed = 90210;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const r = (a: number, b: number) => a + (b - a) * rnd();
  const least = 1.3 / S;

  for (let cell = 0; cell < SPRAY_CELLS * SPRAY_CELLS; cell++) {
    const shade = new Float32Array(S * S), warm = new Float32Array(S * S), cover = new Float32Array(S * S), nx = new Float32Array(S * S), ny = new Float32Array(S * S);
    const inside = (x: number, y: number) => Math.hypot(x - 0.5, (y - 0.5) * 0.95) < 0.46;

    const scale = (x: number, y: number, a: number, len: number, w: number, tone: number, hue: number) => {
      const dx = Math.cos(a), dy = Math.sin(a), W = Math.max(w, least), ex = x + dx * len, ey = y + dy * len;
      const i0 = Math.max(2, Math.floor((Math.min(x, ex) - W) * S)), i1 = Math.min(S - 3, Math.ceil((Math.max(x, ex) + W) * S));
      const j0 = Math.max(2, Math.floor((Math.min(y, ey) - W) * S)), j1 = Math.min(S - 3, Math.ceil((Math.max(y, ey) + W) * S));
      const tiltX = r(-0.2, 0.2), tiltY = r(-0.1, 0.25);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = (i + 0.5) / S - x, py = (j + 0.5) / S - y, t = (px * dx + py * dy) / len;
        if (t < 0 || t > 1) continue;
        const s = (py * dx - px * dy) / (W * (1 - 0.8 * t * t));
        if (s < -1 || s > 1) continue;
        const o = j * S + i;
        cover[o] = 1; shade[o] = tone * (0.7 + 0.6 * t) * (1 - 0.2 * s * s); warm[o] = hue + 0.35 * t;
        nx[o] = tiltX - dy * s * 0.3; ny[o] = tiltY + dx * s * 0.3;
      }
    };

    const frond = (x: number, y: number, a: number, len: number, depth: number, tone: number, hue: number) => {
      const n = depth === 0 ? 9 : depth === 1 ? 6 : 4, step = len / n, curl = r(-0.3, 0.3);
      for (let i = 0; i < n; i++) {
        const t = i / n, lit = tone * (0.75 + 0.45 * t);
        scale(x, y, a, step * 1.6, depth === 2 ? 0.009 : 0.011, lit * 0.85, hue);
        const reach = len * (depth === 0 ? 0.36 : 0.45) * Math.sin(Math.PI * (0.18 + 0.78 * t));
        for (const sg of [-1, 1]) {
          const b = a + sg * r(0.6, 0.9), l = reach * r(0.75, 1.2);
          if (depth < 2 && l > 0.06) { if (inside(x + Math.cos(b) * l, y + Math.sin(b) * l)) frond(x, y, b, l, depth + 1, lit * r(0.88, 1.12), hue); }
          else scale(x, y, b, Math.max(0.03, Math.min(l, 0.06)), 0.009, lit * r(0.85, 1.15), hue);
        }
        x += Math.cos(a) * step; y += Math.sin(a) * step; a += curl / n;
        if (!inside(x, y)) return;
      }
    };

    const heart = 0.13 + 0.03 * (cell % 2);
    for (let i = 0; i < 180; i++) {
      const a = r(0, Math.PI * 2), d = Math.sqrt(rnd()) * heart;
      scale(0.5 + Math.cos(a) * d, 0.45 + Math.sin(a) * d * 1.6, a + r(-0.6, 0.6), 0.06, 0.018, r(0.35, 0.55), -0.2);
    }
    const count = 9;
    for (let i = 0; i < count; i++) {
      const f = i / (count - 1), spread = (i % 2 ? 1 : -1) * (1.05 - f) * r(0.8, 1.15);
      const a = Math.PI / 2 + spread + r(-0.12, 0.12), x = 0.5 + r(-0.05, 0.05), y = r(0.1, 0.22) + f * 0.12;
      let len = 0.1;
      while (inside(x + Math.cos(a) * len, y + Math.sin(a) * len)) len += 0.02;
      frond(x, y, a, len * r(0.7, 1), 0, 0.75 + 0.4 * f, r(-0.3, 0.4));
    }

    const ox = (cell % SPRAY_CELLS) * S, oy = Math.floor(cell / SPRAY_CELLS) * S;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const o = j * S + i, k = ((oy + j) * N + ox + i) * 4, on = cover[o] > 0;
      const v = on ? shade[o] : 0.85, h = on ? warm[o] : 0;
      A[k] = enc(v * (1 + 0.22 * h)); A[k + 1] = enc(v); A[k + 2] = enc(v * (1 - 0.3 * h)); A[k + 3] = 128;
      B[k] = q8(0.5 + nx[o] * 0.5); B[k + 1] = q8(0.5 + ny[o] * 0.5); B[k + 2] = q8(on ? 0.6 + 0.4 * Math.min(1, v) : 0.8); B[k + 3] = on ? 255 : 0;
    }
  }
  return { a: A, b: B };
}
