import { patientFetch } from '../../../core/net.ts';
import type { Mip, Pixels } from '../pixels.ts';
import { LEAVES } from '../realism/trees-species.ts';
import { SHEET } from './treeleaf-sheet.ts';

const CELL = 512, COLS = 8;
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const SRGB = Uint8Array.from({ length: 4096 }, (_, i) => { const v = i / 4095; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
const enc = (v: number) => SRGB[Math.max(0, Math.min(4095, Math.round(v * 4095)))];

export async function fetchSprays(): Promise<ArrayBuffer> {
  const r = await patientFetch(new URL('./treeleaf.webp', import.meta.url).href);
  if (!r.ok) throw new Error(`leaf sprays: ${r.status}`);
  return r.arrayBuffer();
}

async function decode(buf: ArrayBuffer): Promise<Pixels> {
  const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const w = img.width, h = img.height, g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  img.close();
  return { w, h, data: new Uint8Array(g.getImageData(0, 0, w, h).data.buffer) };
}

function meanOf({ data, w }: Pixels, x0: number, y0: number, n: number) {
  let r = 0, g = 0, b = 0, k = 0;
  const step = Math.max(1, n >> 6);
  for (let y = 0; y < n; y += step) for (let i = ((y0 + y) * w + x0 + ((y / step) % step)) * 4, e = ((y0 + y) * w + x0 + 4 * n) * 4; i < e; i += 4 * step) {
    if (data[i + 3] < 128) continue;
    r += LIN[data[i]]; g += LIN[data[i + 1]]; b += LIN[data[i + 2]]; k++;
  }
  return k ? [r / k, g / k, b / k] : null;
}

function paint(S: Uint8Array, sw: number, sx: number, sy: number, D: Uint8Array, dw: number, dx: number, dy: number, n: number, lut: Uint8Array[], mean: number[]) {
  const f = CELL / n, [R, G, B] = lut, full = f * f;
  for (let y = 0; y < n; y++) for (let x = 0, d = ((dy + y) * dw + dx) * 4; x < n; x++, d += 4) {
    let r = 0, g = 0, b = 0, k = 0;
    for (let j = 0; j < f; j++) for (let i = ((sy + y * f + j) * sw + sx + x * f) * 4, e = i + f * 4; i < e; i += 4) {
      if (S[i + 3] < 128) continue;
      r += R[S[i]]; g += G[S[i + 1]]; b += B[S[i + 2]]; k++;
    }
    if (k) { D[d] = r / k; D[d + 1] = g / k; D[d + 2] = b / k; } else { D[d] = mean[0]; D[d + 1] = mean[1]; D[d + 2] = mean[2]; }
    let a = k / full;
    if (f === 1 && x > 0 && y > 0 && x < n - 1 && y < n - 1) {
      const i = ((sy + y) * sw + sx + x) * 4 + 3;
      a = (S[i] * 4 + S[i - 4] + S[i + 4] + S[i - sw * 4] + S[i + sw * 4]) / 2040;
    }
    D[d + 3] = a * 255 + 0.5;
  }
}

export function laySprays(sheet: Pixels, color: Pixels, detail: Pixels) {
  const n = color.w / COLS, dn = detail.w / COLS;
  for (let row = 0; row < SHEET.length; row++) {
    const first = LEAVES.indexOf(SHEET[row].leaf) * 4, ax = (first % COLS) * n, ay = Math.floor(first / COLS) * n;
    const was = meanOf(color, ax, ay, n), now = meanOf(sheet, 0, row * CELL, CELL);
    if (!was || !now) continue;
    const lut = was.map((v, c) => Uint8Array.from(LIN, (l) => enc((l * v) / now[c]))), mean = was.map((v) => enc(v));
    for (let v = 0; v < 4; v++) {
      const ox = ax + v * n;
      paint(sheet.data, sheet.w, v * CELL, row * CELL, color.data, color.w, ox, ay, n, lut, mean);
      relief(color, ox, ay, detail, (ox * dn) / n, (ay * dn) / n, dn, n / dn, mean[1], row * 4 + v);
    }
  }
}

const byte = (v: number) => 128 + 127 * (v < -0.8 ? -0.8 : v > 0.8 ? 0.8 : v);

function relief(color: Pixels, cx: number, cy: number, detail: Pixels, dx: number, dy: number, n: number, g: number, mid: number, seed: number) {
  const L = new Float32Array(n * n), wood = new Uint8Array(n * n), C = color.data, O = detail.data;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = ((cy + y * g) * color.w + cx + x * g) * 4;
    L[y * n + x] = C[o + 1] / mid - 1;
    wood[y * n + x] = C[o] > C[o + 1] ? 1 : 0;
  }
  const shift = Math.max(1, Math.log2(n) - 5);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const q = y * n + x, o = ((dy + y) * detail.w + dx + x) * 4, t = L[q] * 2;
    const h = Math.imul((x >> shift) + 1, 73856093) ^ Math.imul((y >> shift) + 1, 19349663) ^ Math.imul(seed + 1, 83492791);
    const u = ((h >>> 8) & 255) / 255, w = ((h >>> 16) & 255) / 255;
    const inner = x > 0 && y > 0 && x < n - 1 && y < n - 1;
    O[o] = byte((inner ? L[q - 1] - L[q + 1] : 0) + t * 0.5 + (u - 0.5) * 0.4);
    O[o + 1] = byte((inner ? L[q + n] - L[q - n] : 0) + t * 0.6 + (w - 0.5) * 0.4);
    O[o + 2] = wood[q] ? 56 : 90 + 150 * (0.5 * u + 0.5 * Math.min(1, Math.max(0, t + 0.5)));
    O[o + 3] = 255;
  }
}

export function calmSprays(levels: Mip[]) {
  for (const { data, width } of levels) {
    const n = width / COLS;
    if (n >= 256 || n < 4) continue;
    const keep = n >= 128 ? 0.88 : n >= 64 ? 0.72 : 0.62;
    for (const { leaf } of SHEET) for (let v = 0; v < 4; v++) {
      const c = LEAVES.indexOf(leaf) * 4 + v, x0 = (c % COLS) * n, y0 = Math.floor(c / COLS) * n;
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (let y = 0; y < n; y++) for (let i = ((y0 + y) * width + x0) * 4 + k, e = i + n * 4; i < e; i += 4) s += data[i];
        s = (s / (n * n)) * (1 - keep) + 0.5;
        for (let y = 0; y < n; y++) for (let i = ((y0 + y) * width + x0) * 4 + k, e = i + n * 4; i < e; i += 4) data[i] = s + data[i] * keep;
      }
    }
  }
}

export async function overlaySprays(buf: ArrayBuffer, color: Pixels, detail: Pixels) {
  laySprays(await decode(buf), color, detail);
}
