
export interface Pixels { w: number; h: number; data: Uint8Array }
export interface Mip { data: Uint8Array; width: number; height: number }

export function bleed(p: Pixels, tile: number) {
  const { w, h, data } = p;
  for (let ty = 0; ty < h; ty += tile) for (let tx = 0; tx < w; tx += tile) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = ty; y < ty + tile; y++) for (let x = tx; x < tx + tile; x++) {
      const k = (y * w + x) * 4, a = data[k + 3];
      if (a > 128) { r += data[k]; g += data[k + 1]; b += data[k + 2]; n++; }
    }
    if (!n) continue;
    r /= n; g /= n; b /= n;
    for (let y = ty; y < ty + tile; y++) for (let x = tx; x < tx + tile; x++) {
      const k = (y * w + x) * 4, a = data[k + 3] / 255;
      if (a < 1) { data[k] = r + (data[k] - r) * a; data[k + 1] = g + (data[k + 1] - g) * a; data[k + 2] = b + (data[k + 2] - b) * a; }
    }
  }
}

export function mips(p: Pixels, tile: number, cutout = true, most = 4): Mip[] {
  const levels: Mip[] = [{ data: p.data, width: p.w, height: p.h }], hist = new Uint32Array(256);
  const count = (d: Uint8Array, w: number, tx: number, ty: number, t: number) => {
    hist.fill(0);
    for (let y = ty; y < ty + t; y++) { let k = (y * w + tx) * 4 + 3; for (const e = k + t * 4; k < e; k += 4) hist[d[k]]++; }
    for (let a = 254; a >= 0; a--) hist[a] += hist[a + 1];
  };
  const coverage = (t: number, s: number) => { const a = Math.floor(127 / s) + 1; return a > 255 ? 0 : hist[a] / (t * t); };
  const cols = p.w / tile, rows = p.h / tile;
  const target: number[] = [];
  if (cutout) for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { count(p.data, p.w, i * tile, j * tile, tile); target.push(coverage(tile, 1)); }
  let src = p.data, w = p.w, h = p.h, t = tile;
  while (w > 1 || h > 1) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), raw = new Uint8Array(nw * nh * 4), dx = w > 1 ? 4 : 0, dy = h > 1 ? w * 4 : 0;
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const a = y * 2 * w * 4 + x * 8, b = a + dx, c = a + dy, d = c + dx, o = (y * nw + x) * 4;
      raw[o] = (src[a] + src[b] + src[c] + src[d] + 2) >> 2;
      raw[o + 1] = (src[a + 1] + src[b + 1] + src[c + 1] + src[d + 1] + 2) >> 2;
      raw[o + 2] = (src[a + 2] + src[b + 2] + src[c + 2] + src[d + 2] + 2) >> 2;
      raw[o + 3] = (src[a + 3] + src[b + 3] + src[c + 3] + src[d + 3] + 2) >> 2;
    }
    t >>= 1;
    let out = raw;
    if (cutout && t >= 4) {
      out = raw.slice();
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const want = target[j * cols + i];
        if (want <= 0 || want >= 0.999) continue;
        count(raw, nw, i * t, j * t, t);
        let lo = 0.5, hi = most;
        for (let it = 0; it < 8; it++) { const m = (lo + hi) / 2; if (coverage(t, m) < want) lo = m; else hi = m; }
        const s = (lo + hi) / 2;
        for (let y = j * t; y < (j + 1) * t; y++) for (let x = i * t; x < (i + 1) * t; x++) { const k = (y * nw + x) * 4 + 3; out[k] = Math.min(255, raw[k] * s); }
      }
    }
    levels.push({ data: out, width: nw, height: nh });
    src = raw; w = nw; h = nh;
  }
  return levels;
}

function temper(p: Pixels) {
  const d = p.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    const warm = r > g * 0.95, excess = (hi - lo) / (hi + 1) - (warm ? 0.45 : 0.55);
    if (excess <= 0) continue;
    const k = (excess * (warm ? 0.75 : 0.6) * (hi + 1)) / (hi - lo), y = r * 0.3 + g * 0.59 + b * 0.11;
    const s = warm ? 0.9 : 1;
    d[i] = (r + (y - r) * k) * s; d[i + 1] = (g + (y - g) * k) * s; d[i + 2] = (b + (y - b) * k) * s;
  }
}

function fill(p: Pixels) {
  const d = p.data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 128) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  if (!n) return;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 40) { d[i] = r / n; d[i + 1] = g / n; d[i + 2] = b / n; }
}

export interface Recipe { max: number; cut?: number; most?: number; calm?: boolean }

export const sizeFor = (v: number, max: number) => Math.min(max, 2 ** Math.round(Math.log2(v)));

export function prepare(p: Pixels, r: Recipe): Mip[] {
  const d = p.data;
  if (r.cut !== undefined || r.calm) fill(p);
  if (r.calm) temper(p);
  if (r.cut === undefined) {
    for (let i = 3; i < d.length; i += 4) d[i] = 255;
    return [{ data: d, width: p.w, height: p.h }];
  }
  const c = r.cut * 255, lut = new Uint8Array(256).map((_, i) => (i < c ? (i / c) * 127 : 128 + ((i - c) / (255 - c + 1e-6)) * 127));
  for (let i = 3; i < d.length; i += 4) d[i] = lut[d[i]];
  const most = r.most ?? 4, side = Math.min(p.w, p.h);
  return mips(p, most === 4 ? Math.max(1, side / 2) : side, true, most);
}
