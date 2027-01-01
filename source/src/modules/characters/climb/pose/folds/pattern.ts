

export const SIZE = 192;
export const LAYERS = 6;
export const TENSION = 5;

const KINDS = [
  { dir: 0.12, n: 5, gap: 0.14, len: 0.3, w: 0.065, bow: 0.05, fan: 0.1 },
  { dir: -0.2, n: 5, gap: 0.14, len: 0.28, w: 0.065, bow: -0.05, fan: 0.12 },
  { dir: 0.55, n: 5, gap: 0.14, len: 0.3, w: 0.065, bow: 0.05, fan: 0.2 },
  { dir: 1.0, n: 3, gap: 0.18, len: 0.28, w: 0.08, bow: 0.06, fan: 0.15 },
  { dir: 0.7, n: 4, gap: 0.17, len: 0.32, w: 0.08, bow: -0.05, fan: 0.15 },
  { dir: 0.9, n: 4, gap: 0.17, len: 0.34, w: 0.075, bow: 0.04, fan: 0.1 },
];

function rng(seed: number) {
  let s = seed * 2654435761 >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function foldHeights() {
  return KINDS.map((K, l) => {
    const r = rng(l + 11), h = new Float32Array(SIZE * SIZE);
    const c = Math.cos(K.dir), s = Math.sin(K.dir);
    for (let i = 0; i < K.n; i++) {
      const t = i - (K.n - 1) / 2, mid = 1 - Math.abs(t) / (K.n / 2 + 0.5);
      const off = (t + (r() - 0.5) * 0.25) * K.gap, along = (r() - 0.5) * 0.2;
      const cx = 0.5 - s * off + c * along, cy = 0.5 + c * off + s * along;
      const a = K.dir + (t / K.n) * K.fan * 2 + (r() - 0.5) * 0.15, ca = Math.cos(a), sa = Math.sin(a);
      const len = K.len * (0.6 + 0.5 * mid) * (0.7 + 0.5 * r()), w = K.w * (0.85 + 0.3 * r());
      const amp = (0.55 + 0.45 * mid) * (0.6 + 0.5 * r()), bow = K.bow * (0.5 + 0.8 * r()), ph = r() * 6.28;
      const R = len + w * 3 + Math.abs(bow);
      const x0 = Math.max(0, Math.floor((cx - R) * SIZE)), x1 = Math.min(SIZE, Math.ceil((cx + R) * SIZE));
      const y0 = Math.max(0, Math.floor((cy - R) * SIZE)), y1 = Math.min(SIZE, Math.ceil((cy + R) * SIZE));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const dx = (x + 0.5) / SIZE - cx, dy = (y + 0.5) / SIZE - cy;
        const u = (dx * ca + dy * sa) / len;
        if (u <= -1 || u >= 1) continue;
        const taper = 1 - u * u;
        const v = (-dx * sa + dy * ca - bow * (u * u - 0.3) - 0.012 * Math.sin(u * 3 + ph)) / (w * (0.45 + 0.55 * Math.sqrt(taper)));
        if (v < -3 || v > 3) continue;
        const ridge = Math.exp(-(((v - 0.45) / 0.8) ** 2));
        const trough = Math.exp(-(((v + 0.6) / 0.7) ** 2));
        h[y * SIZE + x] += amp * taper * taper * (1.6 - 0.6 * taper) * (ridge * 0.9 - trough * 0.7);
      }
    }
    let top = 0;
    for (const v of h) top = Math.max(top, Math.abs(v));
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x, ex = (x + 0.5) / SIZE - 0.5, ey = (y + 0.5) / SIZE - 0.5;
      const e = Math.min(1, Math.max(0, (0.5 - Math.hypot(ex, ey)) / 0.14));
      h[i] = Math.tanh((h[i] / top) * 1.2) / Math.tanh(1.2) * e * e * (3 - 2 * e);
    }
    return h;
  });
}

export function foldPixels() {
  const px = new Uint8Array(SIZE * SIZE * 4 * LAYERS), q = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  foldHeights().forEach((h, l) => {
    const H = (x: number, y: number) => h[Math.min(SIZE - 1, Math.max(0, y)) * SIZE + Math.min(SIZE - 1, Math.max(0, x))];
    let g = 0, c = 0;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      g += Math.hypot(H(x + 1, y) - H(x - 1, y), H(x, y + 1) - H(x, y - 1)) * 0.5;
      c += Math.max(0, -h[y * SIZE + x]);
    }
    const kg = 0.22 / (g / h.length + 1e-6), kc = 0.1 / (c / h.length + 1e-6);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x, o = (l * SIZE * SIZE + i) * 4;
      const dx = (H(x + 1, y) - H(x - 1, y)) * 0.5, dy = (H(x, y + 1) - H(x, y - 1)) * 0.5;
      px[o] = q(0.5 - Math.tanh(dx * kg) * 0.5); px[o + 1] = q(0.5 - Math.tanh(dy * kg) * 0.5);
      px[o + 2] = q(Math.tanh(Math.max(0, -h[i]) * kc));
      px[o + 3] = q(0.5 + h[i] * 0.5);
    }
  });
  return px;
}

export const EDGE = 256;
let ready: Uint8Array | null = null, asked = false, taken = false;
export function prepareFolds() {
  if (asked || taken || typeof Worker === 'undefined') return;
  asked = true;
  try {
    const w = new Worker(new URL('./pattern-worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<Uint8Array>) => { if (!taken) ready = e.data; w.terminate(); };
    w.onerror = (e) => { e.preventDefault(); w.terminate(); };
  } catch {   }
}

export function foldLayers(edge: number) {
  taken = true;
  const px = ready && edge === EDGE ? ready : resampled(edge);
  ready = null;
  return px;
}

export function resampled(edge: number) {
  const px = foldPixels(), out = new Uint8Array(edge * edge * 4 * LAYERS), k = SIZE / edge;
  for (let l = 0; l < LAYERS; l++) for (let y = 0; y < edge; y++) for (let x = 0; x < edge; x++) {
    const fx = Math.min(SIZE - 1, Math.max(0, (x + 0.5) * k - 0.5)), fy = Math.min(SIZE - 1, Math.max(0, (y + 0.5) * k - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(SIZE - 1, x0 + 1), y1 = Math.min(SIZE - 1, y0 + 1), u = fx - x0, v = fy - y0;
    const at = (i: number, j: number) => ((l * SIZE + j) * SIZE + i) * 4, o = ((l * edge + y) * edge + x) * 4;
    const p00 = at(x0, y0), p10 = at(x1, y0), p01 = at(x0, y1), p11 = at(x1, y1);
    for (let c = 0; c < 4; c++) out[o + c] = Math.round((px[p00 + c] * (1 - u) + px[p10 + c] * u) * (1 - v) + (px[p01 + c] * (1 - u) + px[p11 + c] * u) * v);
  }
  return out;
}
