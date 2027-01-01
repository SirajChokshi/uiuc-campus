
import type { DecalAnchor } from './api.ts';
import type { Decal } from './catalog.ts';

export interface Wash { anchor: DecalAnchor; size: readonly [number, number] }

const LEAKS = new Set(['leak', 'leak_drip', 'leak_base']);

const KEPT: Record<string, [number, number]> = { leak: [0.6, 0.85], leak_drip: [0.3, 0.6], leak_base: [0.6, 0.8] };

const PEAK = 0.5;

export function washOf(d: Decal): Wash | undefined {
  if (!LEAKS.has(d.kind) || d.explicit || (d.only ?? d.surface) !== 'wall') return undefined;
  return { anchor: d.anchor, size: d.size };
}

export function restrained(d: Decal, seed: number, asked: number, opacity: number, weathered: boolean) {
  const k = KEPT[d.kind];
  if (!k || !weathered) return opacity;
  if (((seed * 0.6180339887) % 1) >= k[0]) return 0;
  return Math.min(1, k[1] * (0.55 + 0.6 * asked));
}

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function blur(src: Float32Array, w: number, h: number, rx: number, ry: number) {
  let a = src.slice(), b = new Float32Array(src.length);
  const pass = (n: number, lines: number, step: number, stride: number, r: number) => {
    if (r < 1) return;
    const inv = 1 / (2 * r + 1);
    for (let l = 0; l < lines; l++) {
      const o = l * stride;
      let s = a[o] * r;
      for (let i = 0; i <= r; i++) s += a[o + Math.min(n - 1, i) * step];
      for (let i = 0; i < n; i++) {
        b[o + i * step] = s * inv;
        s += a[o + Math.min(n - 1, i + r + 1) * step] - a[o + Math.max(0, i - r) * step];
      }
    }
    [a, b] = [b, a];
  };
  for (let i = 0; i < 3; i++) { pass(w, h, 1, w, rx); pass(h, w, w, 1, ry); }
  return a;
}

export function soften(color: Uint8Array, w: number, h: number, wash: Wash, depth: number) {
  const n = w * h, a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = color[i * 4 + 3] / 255;
  const px = w / wash.size[0], py = h / wash.size[1];
  const across = Math.min(0.025, wash.size[0] * 0.03), down = 0.05;
  const soft = blur(a, w, h, Math.round(across * px), Math.round(down * py));
  const hist = new Uint32Array(256);
  let used = 0;
  for (let i = 0; i < n; i++) {
    const v = (a[i] = soft[i] * 0.7 + a[i] * 0.3);
    if (v > 0.02) { hist[Math.min(255, Math.floor(v * 255))]++; used++; }
  }
  if (!used) return;
  let top = 255;
  for (let seen = 0; top > 1 && (seen += hist[top]) < used * 0.03; ) top--;
  const gain = Math.min(2.5, (PEAK / Math.max(0.2, depth)) / (top / 255)), cap = Math.min(1, (PEAK * 1.25) / Math.max(0.2, depth));
  const side = Math.min(0.2, 0.3 / wash.size[0]);
  for (let y = 0, i = 0; y < h; y++) {
    const v = (y + 0.5) / h, t = wash.anchor === 'bottom' ? 1 - v : v;
    const fall = wash.anchor === 'center' ? smooth(0, 0.1, Math.min(v, 1 - v)) : (wash.anchor === 'bottom' ? 1 : smooth(0, 0.04, t)) * smooth(1, 0.55, t);
    for (let x = 0; x < w; x++, i++) {
      const u = (x + 0.5) / w, e = fall * smooth(0, side, Math.min(u, 1 - u));
      color[i * 4 + 3] = Math.round(255 * cap * (1 - Math.exp((-1.3 * a[i] * gain) / cap)) * e);
    }
  }
}
