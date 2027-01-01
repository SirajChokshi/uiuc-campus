import { DataUtils, FloatType } from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { dirOf, luminance as lum, uOf, type V3 } from './catalog.ts';
import { clearSky, cloudMask, deckSky, type ClearSky } from './cloudmask.ts';

export interface Image { w: number; h: number; rgb: Float32Array }

export interface Job {
  kind: 'sky' | 'indoor';
  sky: ArrayBuffer | null;
  light: ArrayBuffer | null;
  dir: V3 | null;
  disc: boolean;
  hidden?: boolean;
  cover?: number;
  maxSky: number;
  maxLight: number;
  crisp?: number;
}

export interface Level { data: Uint16Array; width: number; height: number }

export interface Stats {
  mean: V3;
  horizon: V3;
  dir: V3 | null;
  open: Uint8Array;
  clear?: { level: number; blue: number; bright: number };
}

export interface Decoded {
  sky: Level | null;
  light: Level;
  v0: number;
  stats: Stats;
}

const L = (d: Float32Array, i: number) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];

export function decode(buf: ArrayBuffer): Image {
  const head = new Uint8Array(buf, 0, Math.min(buf.byteLength, 4));
  const exr = head[0] === 0x76 && head[1] === 0x2f && head[2] === 0x31 && head[3] === 0x01;
  const hdr = head[0] === 0x23 && head[1] === 0x3f;
  if (!exr && !hdr) throw new Error('not an EXR or Radiance HDR image');
  const t = (exr ? new EXRLoader() : new HDRLoader()).setDataType(FloatType).parse(buf);
  const w = t.width ?? 0, h = t.height ?? 0, src = t.data as Float32Array;
  if (!(w >= 8 && h >= 4) || Math.abs(w / h - 2) > 0.1) throw new Error(`unexpected image size ${w}x${h}`);
  const ch = src.length / (w * h), rgb = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    let i = (t.flipY ? h - 1 - y : y) * w * ch, o = y * w * 3;
    for (let x = 0; x < w; x++, i += ch, o += 3) {
      const r = src[i], g = ch >= 3 ? src[i + 1] : r, b = ch >= 3 ? src[i + 2] : r;
      rgb[o] = r > 0 ? Math.min(r, 1e7) : 0; rgb[o + 1] = g > 0 ? Math.min(g, 1e7) : 0; rgb[o + 2] = b > 0 ? Math.min(b, 1e7) : 0;
    }
  }
  return { w, h, rgb };
}

function halve(m: Image): Image {
  const w = Math.max(1, m.w >> 1), h = Math.max(1, m.h >> 1), rgb = new Float32Array(w * h * 3), s = m.w * 3;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * 2 * s + x * 6;
    for (let c = 0; c < 3; c++) rgb[(y * w + x) * 3 + c] = (m.rgb[i + c] + m.rgb[i + 3 + c] + m.rgb[i + s + c] + m.rgb[i + s + 3 + c]) * 0.25;
  }
  return { w, h, rgb };
}
const fit = (m: Image, max: number) => { while (m.w > max * 1.05 && m.w > 16) m = halve(m); return m; };

function mean(m: Image, e0: number, e1: number, cosine: boolean): V3 {
  const out: V3 = [0, 0, 0]; let ws = 0;
  for (let y = 0; y < m.h; y++) {
    const e = ((y + 0.5) / m.h - 0.5) * Math.PI;
    if (e < e0 || e > e1) continue;
    const w = Math.cos(e) * (cosine ? Math.sin(e) : 1);
    let r = 0, g = 0, b = 0;
    for (let x = 0, i = y * m.w * 3; x < m.w; x++, i += 3) { r += m.rgb[i]; g += m.rgb[i + 1]; b += m.rgb[i + 2]; }
    out[0] += r * w; out[1] += g * w; out[2] += b * w; ws += w * m.w;
  }
  return out.map((v) => v / Math.max(ws, 1e-9)) as V3;
}

function peak(m: Image): { dir: V3; value: number } {
  let best = -1, at = 0;
  for (let p = (m.h >> 1) * m.w; p < m.w * m.h; p++) { const v = L(m.rgb, p * 3); if (v > best) { best = v; at = p; } }
  const first = dirOf(((at % m.w) + 0.5) / m.w, (Math.floor(at / m.w) + 0.5) / m.h), acc: V3 = [0, 0, 0];
  around(m, first, 0.08, (i) => {
    if (L(m.rgb, i) < best * 0.5) return;
    const p = i / 3, d = dirOf(((p % m.w) + 0.5) / m.w, (Math.floor(p / m.w) + 0.5) / m.h);
    for (let c = 0; c < 3; c++) acc[c] += d[c];
  });
  const n = Math.hypot(...acc) || 1;
  return { dir: acc.map((c) => c / n) as V3, value: best };
}

function around(m: Image, d: V3, radius: number, f: (i: number, ang: number) => void) {
  const e = Math.asin(Math.max(-1, Math.min(1, d[1]))), cx = uOf(d[0], d[2]) * m.w, cy = (e / Math.PI + 0.5) * m.h;
  const ry = Math.ceil((radius / Math.PI) * m.h) + 1;
  const rx = Math.abs(e) + radius >= 1.5 ? m.w : Math.min(m.w, Math.ceil(((2 * radius) / (Math.PI * 2) / Math.cos(Math.abs(e) + radius)) * m.w) + 2);
  for (let y = Math.max(0, Math.floor(cy - ry)); y < Math.min(m.h, cy + ry); y++) {
    const el = ((y + 0.5) / m.h - 0.5) * Math.PI, sy = Math.sin(el), cy2 = Math.cos(el);
    for (let k = 0; k < rx; k++) {
      const x = (((Math.floor(cx - rx / 2) + k) % m.w) + m.w) % m.w, a = ((x + 0.5) / m.w - 0.5) * Math.PI * 2;
      const c = cy2 * Math.cos(a) * d[0] + sy * d[1] + cy2 * Math.sin(a) * d[2];
      const ang = Math.acos(Math.max(-1, Math.min(1, c)));
      if (ang < radius) f((y * m.w + x) * 3, ang);
    }
  }
}

function erase(m: Image, d: V3) {
  const R = 0.4, texel = Math.PI / m.h, N = Math.max(6, Math.min(32, Math.floor(R / texel / 1.5)));
  const core = Math.max(0.022, texel * 1.5);
  const rings: number[][] = Array.from({ length: N }, () => []), ring: V3 = [0, 0, 0];
  const every = Math.max(1, Math.floor((0.012 / texel) ** 2 / 4));
  let seen = 0;
  around(m, d, R, (i, ang) => {
    if (ang < core) return;
    const k = Math.min(N - 1, Math.floor((ang / R) * N));
    if (k > 3 && seen++ % every) return;
    rings[k].push(L(m.rgb, i));
  });
  if (!rings[N - 1].length) return;
  const low = rings.map((r) => { r.sort((p, q) => p - q); return r[Math.floor(r.length * 0.25)] ?? 0; });
  for (let k = N - 2; k >= 0; k--) if (!low[k]) low[k] = low[k + 1];
  const edge = Math.max((low[N - 1] + low[N - 2] + low[N - 3]) / 3, 1e-9);
  const gain = new Float64Array(N).fill(1);
  for (let k = N - 2; k >= 0; k--) {
    const t = (k + 0.5) / N, want = edge * (1 + 0.5 * (1 - t) ** 2);
    gain[k] = Math.min(gain[k + 1], want / Math.max(low[k], 1e-9));
  }
  const gainAt = (ang: number) => { const f = Math.min(N - 1, Math.max(0, (ang / R) * N - 0.5)), k = Math.min(N - 2, Math.floor(f)); return gain[k] + (gain[k + 1] - gain[k]) * (f - k); };
  const hues = rings.map(() => [0, 0, 0] as V3);
  around(m, d, R, (i, ang) => {
    if (ang < core) return;
    const k = Math.min(N - 1, Math.floor((ang / R) * N)), v = L(m.rgb, i);
    if (v > low[k] * 1.25) return;
    for (let c = 0; c < 3; c++) { hues[k][c] += m.rgb[i + c]; if (ang > R * 0.8) ring[c] += m.rgb[i + c]; }
  });
  const lr = lum(...ring);
  if (lr <= 1e-9) ring.fill(1 / 3);
  const unit = lr > 1e-9 ? lr : 1, sky = ring.map((c) => c / unit) as V3;
  const hue = hues.map((c) => { const l = lum(...c); return l > 1e-9 ? (c.map((v) => v / l) as V3) : sky; });
  const fill = edge * 1.5;
  around(m, d, R, (i, ang) => {
    const g = gainAt(ang), t = ang / R;
    const inner = 1 - Math.min(1, Math.max(0, (ang - core) / core));
    const v = L(m.rgb, i) * g, cap = edge * (2.5 + 40 * t ** 1.5), k2 = v > cap ? (g * (cap + (v - cap) * 0.15)) / v : g;
    const f = Math.min(N - 1, Math.max(0, t * N - 0.5)), k = Math.min(N - 2, Math.floor(f)), u = f - k;
    const over = v / g / Math.max(low[k] + (low[k + 1] - low[k]) * u, 1e-9);
    const back = Math.min(1, (1 - t) * 2.5) * (1 - Math.min(1, Math.max(0, (over - 1.8) / 2.5)));
    for (let c = 0; c < 3; c++) {
      const fix = 1 + (Math.min(3, Math.max(0.3, sky[c] / Math.max(hue[k][c] + (hue[k + 1][c] - hue[k][c]) * u, 0.02))) - 1) * back;
      m.rgb[i + c] = m.rgb[i + c] * k2 * fix * (1 - inner) + sky[c] * fill * inner;
    }
  });
}

function spiky(m: Image, d: V3) {
  let a = 0, na = 0, b = 0, nb = 0;
  const r = Math.max(0.02, 4 / m.h);
  around(m, d, r * 6, (i, ang) => { if (ang < r) { a += L(m.rgb, i); na++; } else if (ang > r * 4) { b += L(m.rgb, i); nb++; } });
  return na > 0 && nb > 0 && a / na > (4 * b) / nb;
}

function normalise(m: Image, scale: number, knee: number, top: number) {
  const d = m.rgb, span = top - knee;
  for (let i = 0; i < d.length; i += 3) {
    let r = d[i] * scale, g = d[i + 1] * scale, b = d[i + 2] * scale;
    const v = lum(r, g, b);
    if (v > knee) { const k = (knee + span * (1 - Math.exp((knee - v) / span))) / v; r *= k; g *= k; b *= k; }
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
}

function crispen(m: Image, amount: number) {
  const { w, h, rgb } = m, y0 = h >> 1, rows = h - y0, l = new Float32Array(w * rows), tmp = new Float32Array(w * rows);
  for (let i = 0; i < l.length; i++) l[i] = Math.sqrt(L(rgb, (y0 * w + i) * 3));
  const K = [0.12, 0.23, 0.3, 0.23, 0.12];
  for (let y = 0; y < rows; y++) for (let x = 0; x < w; x++) {
    let a = 0;
    for (let k = -2; k <= 2; k++) a += K[k + 2] * l[y * w + ((x + k + w) % w)];
    tmp[y * w + x] = a;
  }
  for (let y = 0; y < rows; y++) for (let x = 0; x < w; x++) {
    let a = 0;
    for (let k = -2; k <= 2; k++) a += K[k + 2] * tmp[Math.min(rows - 1, Math.max(0, y + k)) * w + x];
    const v = l[y * w + x];
    if (v < 1e-3) continue;
    const g = Math.min(1.25, Math.max(0.8, (v + (v - a) * amount) / v)) ** 2, i = (y0 * w + y * w + x) * 3;
    rgb[i] *= g; rgb[i + 1] *= g; rgb[i + 2] *= g;
  }
}

function pack(m: Image, crop: number, clear: ClearSky | null = null): Level {
  const y0 = Math.round(m.h * crop), h = m.h - y0, data = new Uint16Array(m.w * h * 4), half = DataUtils.toHalfFloat;
  for (let i = y0 * m.w * 3, o = 0; o < data.length; i += 3, o += 4) {
    data[o] = half(m.rgb[i]); data[o + 1] = half(m.rgb[i + 1]); data[o + 2] = half(m.rgb[i + 2]); data[o + 3] = 0x3c00;
  }
  if (clear) for (let y = 0, o = 3; y < h; y++) for (let x = 0; x < m.w; x++, o += 4) data[o] = half(clear.at((x + 0.5) / m.w, (y0 + y + 0.5) / m.h));
  return { data, width: m.w, height: h };
}

export function prepare(job: Job): Decoded {
  if (job.kind === 'indoor') {
    const m = fit(decode((job.light ?? job.sky)!), job.maxLight), all = mean(m, -2, 2, false), s = 1 / Math.max(lum(...all), 1e-9);
    normalise(m, s, 6, 14);
    const c = mean(m, -2, 2, false);
    const k = 1 / Math.max(lum(...c), 1e-9), n = c.map((v) => v * k) as V3;
    normalise(m, k, 1e3, 2e3);
    return { sky: null, light: pack(m, 0), v0: 0, stats: { mean: n, horizon: n, dir: job.dir, open: new Uint8Array(0) } };
  }

  let sky = job.sky ? decode(job.sky) : null, light = job.light ? decode(job.light) : null;
  const any = (sky ?? light)!;
  let dir = job.dir;
  const top = peak(any), rough = lum(...mean(any, 0, 2, false));
  const hasDisc = job.disc && top.value > rough * 40;
  if (hasDisc) dir = top.dir;
  const seen = hasDisc && !(job.hidden && job.dir);
  if (!seen && job.dir) dir = job.dir;
  if (job.disc && dir) {
    if (sky && (seen || spiky(sky, dir))) erase(sky, dir);
    if (light && spiky(light, dir)) erase(light, dir);
  }
  light ??= { ...sky!, rgb: sky!.rgb.slice() };
  light = fit(light, job.maxLight);
  if (sky) sky = fit(sky, job.maxSky);

  const CROP = [light, sky ?? light].every((m) => m.h % 16 === 0) ? 0.4375 : 0;
  const scale = 1 / Math.max(lum(...mean(light, 0, 2, true)), 1e-9);
  normalise(light, scale, 4, 8);
  const fix = 1 / Math.max(lum(...mean(light, 0, 2, true)), 1e-9);
  normalise(light, fix, 1e3, 2e3);
  const c = mean(light, 0, 2, true), horizon = mean(light, 0.04, 0.2, false);
  let out: Level | null = null;
  const open = cloudMask(light.rgb, light.w, light.h, job.cover ?? 0, dir, seen);
  const clear = (job.cover ?? 0) > 0.95 ? deckSky(light.rgb, light.w, light.h) : dir ? clearSky(light.rgb, light.w, light.h, open, job.cover ?? 0) : null;
  if (sky) {
    normalise(sky, scale, 3, 7);
    if (job.crisp) crispen(sky, job.crisp);
    const edge = Math.floor(sky.h / 2) + Math.max(1, Math.round(sky.h / 256));
    for (let y = Math.floor(sky.h * CROP); y < edge; y++) sky.rgb.copyWithin(y * sky.w * 3, edge * sky.w * 3, (edge + 1) * sky.w * 3);
    out = pack(sky, CROP, clear);
  }
  const stats: Stats = { mean: c, horizon, dir, open };
  if (clear) stats.clear = { level: clear.level, blue: clear.blue, bright: clear.bright };
  return { sky: out, light: pack(light, CROP, clear), v0: CROP, stats };
}
