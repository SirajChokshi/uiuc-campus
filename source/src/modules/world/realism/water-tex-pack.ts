

export const SKINS = [
  { id: 'mud', alt: 'dirt', mean: [0.075, 0.062, 0.045], sat: 0.85 },
  { id: 'pebbles', alt: 'gravel', mean: [0.125, 0.11, 0.09], sat: 0.6 },
  { id: 'silt', alt: 'sand', mean: [0.13, 0.108, 0.075], sat: 0.8 },
  { id: 'stone', alt: 'limestone', mean: [0.34, 0.31, 0.255], sat: 0.6 },
  { id: 'concrete', alt: 'concrete', mean: [0.25, 0.24, 0.215], sat: 0.7 },
] as const;

const LIN = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const SRGB = Uint8Array.from({ length: 4096 }, (_, i) => { const v = i / 4095; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
const enc = (v: number) => SRGB[Math.max(0, Math.min(4095, Math.round(v * 4095)))];

export type Px = ArrayLike<number>;
export type Level = { n: number; A: Uint8Array; B: Uint8Array };
export const level = (n: number): Level => ({ n, A: new Uint8Array(n * n * 4 * SKINS.length), B: new Uint8Array(n * n * 4 * SKINS.length) });

export function pixels(img: (CanvasImageSource & { width: number; height: number }) | null | undefined, n: number): Uint8ClampedArray | null {
  if (!img?.width) return null;
  const g = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.translate(0, n); g.scale(1, -1);
  g.drawImage(img, 0, 0, n, n);
  return g.getImageData(0, 0, n, n).data;
}

async function decode(file: Blob | null, n: number) {
  if (!file) return null;
  try {
    const img = await createImageBitmap(file, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    try { return pixels(img, n); } finally { img.close(); }
  } catch { return null; }
}

function stretch(d: Px, w: number, n: number, layer = 0, h = w) {
  const out = new Uint8Array(n * n * 4), base = layer * w * h * 4;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = base + (Math.floor((y * h) / n) * w + Math.floor((x * w) / n)) * 4, o = (y * n + x) * 4;
    out[o] = d[i]; out[o + 1] = d[i + 1]; out[o + 2] = d[i + 2]; out[o + 3] = d[i + 3];
  }
  return out;
}

export type Stored = { data: Px; width: number; height: number } | null;
function stored(s: Stored, n: number): Px | null {
  if (!s) return null;
  return s.width === n && s.height === n ? s.data : stretch(s.data, s.width, n, 0, s.height);
}

export function put({ n, A, B }: Level, i: number, c: Px | null, nm: Px | null, o: Px | null, h: Px | null, hc: number) {
  const { mean, sat } = SKINS[i], px = n * n * 4, base = i * px;
  let r = 0, g = 0, b = 0, lo = 255, hi = 0;
  for (let k = 0; k < px; k += 4 * 7) {
    if (c) { r += LIN[c[k]]; g += LIN[c[k + 1]]; b += LIN[c[k + 2]]; }
    if (h) { lo = Math.min(lo, h[k + hc]); hi = Math.max(hi, h[k + hc]); }
  }
  const cnt = Math.ceil(px / 28); r /= cnt; g /= cnt; b /= cnt;
  const lum = (x: number, y: number, z: number) => 0.2126 * x + 0.7152 * y + 0.0722 * z;
  const m = Math.max(lum(r, g, b), 0.005), want = lum(mean[0], mean[1], mean[2]), gain = want / m;
  const mr = [r, g, b].map((v) => m + (v - m) * sat), tint = [0, 1, 2].map((k) => mean[k] / Math.max(mr[k] * gain, 1e-4));
  const hs = 255 / Math.max(hi - lo, 40);
  for (let k = 0; k < px; k += 4) {
    const q = base + k;
    if (c) {
      const x = LIN[c[k]], y = LIN[c[k + 1]], z = LIN[c[k + 2]], l = lum(x, y, z);
      A[q] = enc((l + (x - l) * sat) * gain * tint[0]); A[q + 1] = enc((l + (y - l) * sat) * gain * tint[1]); A[q + 2] = enc((l + (z - l) * sat) * gain * tint[2]);
    } else { A[q] = enc(mean[0]); A[q + 1] = enc(mean[1]); A[q + 2] = enc(mean[2]); }
    A[q + 3] = h ? Math.max(0, Math.min(255, (h[k + hc] - lo) * hs)) : 128;
    B[q] = nm ? nm[k] : 128; B[q + 1] = nm ? nm[k + 1] : 128;
    B[q + 2] = o ? o[k + 1] : 220; B[q + 3] = o ? o[k] : 255;
  }
}

export class Packer {
  private L!: Level;
  open(n: number, from?: Level, only?: boolean[]) {
    const L = (this.L = level(n));
    if (from && only) for (let i = 0; i < SKINS.length; i++) if (!only[i]) {
      const c = stretch(from.A, from.n, n, i), d = stretch(from.B, from.n, n, i), o = i * c.length;
      L.A.set(c, o); L.B.set(d, o);
    }
  }
  async scan(i: number, files: (Blob | null)[]) {
    const L = this.L, [c, nm, o, h] = await Promise.all(files.map((f) => decode(f, L.n)));
    if (c) put(L, i, c, nm, o, h, 0);
    return !!c;
  }
  standIn(i: number, [c, nm, o]: Stored[]) {
    const L = this.L, orm = stored(o, L.n);
    put(L, i, stored(c, L.n), stored(nm, L.n), orm, orm, 3);
  }
  take() { return this.L; }
}

export type Ask =
  | { do: 'open'; n: number; from?: Level; only?: boolean[] }
  | { do: 'scan'; i: number; files: (Blob | null)[] }
  | { do: 'standIn'; i: number; maps: Stored[] }
  | { do: 'take' };
export type Answer = boolean | Level | null;

export async function answer(p: Packer, a: Ask): Promise<Answer> {
  switch (a.do) {
    case 'open': p.open(a.n, a.from, a.only); return null;
    case 'scan': return p.scan(a.i, a.files);
    case 'standIn': p.standIn(a.i, a.maps); return null;
    case 'take': return p.take();
    default: { const never: never = a; return never; }
  }
}
