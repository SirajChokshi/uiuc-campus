
import { paintBillow, paintFlame, paintSpray } from './driving/sprites.ts';

export const ATLAS_GRID = 4;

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
function fbm(x: number, y: number, s: number, oct = 4) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < oct; i++) { sum += noise(x, y, s + i) * amp; norm += amp; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; amp *= 0.5; }
  return sum / norm;
}
const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ss = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };

type Px = [number, number, number];

function wisp(seed: number) {
  return (x: number, y: number, o: Px) => {
    const q = fbm(x * 1.6 + 2, y * 1.6 + 7, seed, 4), n = fbm(x * 2.4 + q * 2.5, y * 2.4 + q * 2, seed + 5, 5);
    const r = Math.hypot(x, y);
    o[0] = 0.9 + (n - 0.5) * 0.3; o[1] = sat((n - 0.5) * 2.4 + 0.5);
    o[2] = (1 - ss(0.0, 0.95, r)) * sat((n - 0.25) * 1.8);
  };
}

const shapes: ((x: number, y: number, o: Px) => void)[] = [
  ...[0, 1, 2, 3].map(() => () => {}),
  (x, y, o) => { const r = Math.hypot(x, y); o[0] = 1; o[1] = 0.5; o[2] = Math.pow(sat(1 - r / 0.95), 2.4); },
  (x, y, o) => { const along = ss(-0.95, 0.6, x) * (1 - ss(0.7, 0.97, x)); o[0] = 1; o[1] = 0.5; o[2] = along * Math.exp(-y * y * 7) * (1 - ss(0.7, 0.95, Math.abs(y))); },
  () => {}, () => {},
  (x, y, o) => { const r = Math.hypot(x, y * 1.3); o[0] = 0.7 + 0.3 * (1 - ss(0, 0.5, Math.hypot(x - 0.2, y - 0.15))); o[1] = 0.5; o[2] = 1 - ss(0.35, 0.85, r); },
  (x, y, o) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x), br = 0.75 + 0.25 * Math.sin(a * 3 + 1);
    o[0] = 1; o[1] = 0.5;
    o[2] = (Math.exp(-((r - 0.8) ** 2) * 260) + 0.4 * Math.exp(-((r - 0.55) ** 2) * 200)) * br * (1 - ss(0.9, 0.97, r));
  },
  (x, y, o) => {
    const t = (y + 1) / 2, w = 0.3 + t * 0.6, d = Math.abs(x) / w;
    const spikes = 0.3 + 0.65 * noise(x * 11 + 9, 1.5, 91);
    const n = fbm(x * 8 + 3, y * 2 + 3, 93, 3);
    o[0] = 0.75 + n * 0.4; o[1] = n;
    const beads = ss(0.35, 0.65, noise(x * 16 + 20, y * 16 + 20, 95));
    o[2] = (1 - ss(0.7, 1, d)) * (1 - ss(spikes * 0.3, spikes, t)) * ss(0.02, 0.12, t) * (0.4 + 0.6 * ss(0.2, 0.9, d)) * (0.35 + beads * 0.9);
  },
  (x, y, o) => {
    const r = Math.hypot(x, y), a = (Math.atan2(y, x) / (Math.PI * 2) + 1) * 11;
    const i = Math.floor(a) % 11, f = Math.abs((a % 1) - 0.5) * 2, len = 0.5 + hash(i, 4, 5) * 0.45;
    const edge = 0.28 + (len - 0.28) * Math.pow(1 - f, 2.2);
    o[0] = 1; o[1] = 0.5; o[2] = 1 - ss(edge - 0.08, edge + 0.03, r);
  },
  wisp(101), wisp(113),
  (x, y, o) => {
    const r = Math.hypot(x, y), n = fbm(x * 2.5 + 6, y * 2.5 + 6, 131, 5);
    o[0] = n; o[1] = sat((n - 0.5) * 2.5 + 0.5); o[2] = (1 - ss(0.35, 0.85, r + (n - 0.5) * 0.8)) * (1 - ss(0.8, 0.95, r));
  },
  () => {},
];

export function makeAtlas(cell: number) {
  const size = cell * ATLAS_GRID, data = new Uint8Array(size * size * 4), o: Px = [0, 0, 0];
  shapes.forEach((shape, k) => {
    const cx = (k % ATLAS_GRID) * cell, cy = Math.floor(k / ATLAS_GRID) * cell, at = { data, size, cell, cx, cy };
    if (k < 4) return paintBillow(at, [11, 23, 37, 51][k]);
    if (k === 6 || k === 7) return paintFlame(at, 61 + k * 16);
    if (k === 15) return paintSpray(at);
    for (let j = 0; j < cell; j++) for (let i = 0; i < cell; i++) {
      shape(((i + 0.5) / cell) * 2 - 1, ((j + 0.5) / cell) * 2 - 1, o);
      const p = ((cy + j) * size + cx + i) * 4;
      data[p] = sat(o[0]) * 255; data[p + 1] = sat(o[1]) * 255; data[p + 2] = 255; data[p + 3] = sat(o[2]) * 255;
    }
  });
  return { data, size };
}
