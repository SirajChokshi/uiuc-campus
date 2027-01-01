
import type * as THREE from 'three/webgpu';
import { readPixels } from '../pixels.ts';

const AIM = 0.12;
const PROBE = 128;

export const isBrick = (name: string, extras?: Record<string, unknown>) => {
  const n = name.toLowerCase().replace(/__.*/, '');
  return extras?.relief !== false && /brick/.test(n) && !/paint|buff|white|gr[ae]y|relief/.test(n);
};

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

export function reliefGain(px: ArrayLike<number>, n: number) {
  const h = new Float32Array(n * n);
  let mean = 0;
  for (let i = 0; i < n * n; i++) {
    const r = LIN[px[i * 4]], g = LIN[px[i * 4 + 1]], b = LIN[px[i * 4 + 2]];
    mean += h[i] = (r - b) / (r + g + b + 0.02);
  }
  if (mean / (n * n) < 0.015) return 0;
  let s = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = h[y * n + x], a = h[y * n + ((x + 1) % n)] - v, b = h[((y + 1) % n) * n + x] - v;
    s += a * a + b * b;
  }
  const d = Math.sqrt(s / (2 * n * n));
  return d < 0.004 ? 0 : Math.min(AIM / d, 4);
}

const JOINT_AIM = 0.065;
const JOINT_PROBE = 256;

export const isCoursed = (name: string, extras?: Record<string, unknown>) => {
  const n = name.toLowerCase().replace(/__.*/, '');
  return extras?.relief !== false && /stone|ashlar|lime|masonry|concrete|cast|precast|paving|paver/.test(n) && !/brick|trim|carv|rock|rubble|split|plaster|relief|smooth|gravel|mulch/.test(n);
};

export function jointGain(px: ArrayLike<number>, n: number) {
  const h = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) h[i] = Math.sqrt(0.2126 * LIN[px[i * 4]] + 0.7152 * LIN[px[i * 4 + 1]] + 0.0722 * LIN[px[i * 4 + 2]]);
  const gap = Math.max(1, Math.round(n / 85)), rows = new Float32Array(n);
  let s = 0, all = 0;
  for (let y = 0; y < n; y++) {
    const up = ((y + n - gap) % n) * n, down = ((y + gap) % n) * n, next = ((y + 1) % n) * n, row = y * n;
    for (let x = 0; x < n; x++) {
      const v = h[row + x], a = h[row + ((x + 1) % n)] - v, b = h[next + x] - v;
      s += a * a + b * b;
      const dip = Math.min(h[up + x], h[down + x]) - v;
      if (dip > 0) { rows[y] += dip; all += dip; }
    }
  }
  const d = Math.sqrt(s / (2 * n * n));
  if (d < 0.004 || all <= 0) return 0;
  rows.sort();
  let top = 0;
  for (let i = n - (n >> 3); i < n; i++) top += rows[i];
  return top / all < 0.4 ? 0 : Math.min(JOINT_AIM / d, 6);
}

const known = new WeakMap<object, number>();
const pads = new Map<number, OffscreenCanvasRenderingContext2D | null>();

function probe(t: THREE.Texture, n: number, read: (px: ArrayLike<number>, n: number) => number) {
  let r = known.get(t.source);
  if (r !== undefined) return r;
  const img = t.image as ImageBitmap;
  if (typeof OffscreenCanvas === 'undefined' || typeof ImageBitmap === 'undefined' || !(img instanceof ImageBitmap) || img.width < n) return 0;
  let pad = pads.get(n);
  if (pad === undefined) pads.set(n, (pad = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })));
  if (!pad) return 0;
  pad.drawImage(img, 0, 0, n, n);
  known.set(t.source, (r = read(pad.getImageData(0, 0, n, n).data, n)));
  return r;
}

export const gainOf = (t: THREE.Texture) => probe(t, PROBE, reliefGain);
export const jointsOf = (t: THREE.Texture) => probe(t, JOINT_PROBE, jointGain);

const later = new WeakMap<object, Promise<number | undefined>>();
function measure(t: THREE.Texture, n: number, read: (px: ArrayLike<number>, n: number) => number): Promise<number | undefined> {
  let r = later.get(t.source);
  if (!r) {
    const w = (t.image as { width?: number } | null)?.width;
    if (w && w < n) return Promise.resolve(0);
    r = readPixels(t, (img) => {
      if (img.width < n) return 0;
      let pad = pads.get(n);
      if (pad === undefined) pads.set(n, (pad = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })));
      if (!pad) return 0;
      pad.drawImage(img, 0, 0, n, n);
      return read(pad.getImageData(0, 0, n, n).data, n);
    }).then((g) => { if (g === undefined) later.delete(t.source); return g; });
    later.set(t.source, r);
  }
  return r;
}
export const measured = (t: THREE.Texture) => measure(t, PROBE, reliefGain);
export const measuredJoints = (t: THREE.Texture) => measure(t, JOINT_PROBE, jointGain);
