import { bleed, mips, type Mip, type Pixels } from './pixels.ts';

export interface BakePart { pos: Float32Array; nor: Float32Array; uv: Float32Array; tint: Float32Array; crown: Float32Array; idx: Uint16Array | Uint32Array; px: Pixels | null; cutout: boolean }
export interface Baked { half: number; height: number; albedo: Mip[]; normal: Uint8Array }

export const VIEWS = 8;
export const BAKE_RANGE = 4;

const toLin = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
const srgbLut = new Uint8Array(4096).map((_, i) => { const c = i / 4095; return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)); });
const enc = (c: number) => srgbLut[Math.max(0, Math.min(4095, Math.round((c / BAKE_RANGE) * 4095)))];
const COVER = [0, 110, 165, 215, 255];

export function bakeOne(parts: BakePart[], tile: number): Baked {
  const W = tile * VIEWS, albedo: Pixels = { w: W, h: tile, data: new Uint8Array(W * tile * 4) }, normal = new Uint8Array(W * tile * 4);
  for (let i = 0; i < normal.length; i += 4) { normal[i] = 128; normal[i + 1] = 160; normal[i + 2] = 250; normal[i + 3] = 255; }
  const S = tile * 2, acc = new Float32Array(S * S * 7), zb = new Float32Array(S * S), sum = new Float32Array(8);
  let half = 0.1, height = 0.1;
  for (const { pos: a } of parts) for (let i = 0; i < a.length; i += 3) { half = Math.max(half, Math.hypot(a[i], a[i + 2])); height = Math.max(height, a[i + 1]); }
  half = half * 1.02 + 0.1; height *= 1.02;
  for (let v = 0; v < VIEWS; v++) {
    const a = (v / VIEWS) * Math.PI * 2, ox = v * tile;
    zb.fill(-Infinity);
    for (const p of parts) raster(p, Math.cos(a), Math.sin(a), half, height, S, acc, zb);
    for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) {
      const k0 = y * 2 * S + x * 2;
      if (zb[k0] === -Infinity && zb[k0 + 1] === -Infinity && zb[k0 + S] === -Infinity && zb[k0 + S + 1] === -Infinity) continue;
      sum.fill(0);
      for (let j = 0; j < 4; j++) {
        const k = k0 + (j >> 1) * S + (j & 1);
        if (zb[k] === -Infinity) continue;
        for (let c = 0; c < 7; c++) sum[c] += acc[k * 7 + c];
        sum[7]++;
      }
      const o = (y * W + ox + x) * 4, f = 1 / sum[7], l = Math.hypot(sum[3], sum[4], sum[5]) || 1;
      for (let c = 0; c < 3; c++) { albedo.data[o + c] = enc(sum[c] * f); normal[o + c] = Math.round(((sum[3 + c] / l) * 0.5 + 0.5) * 255); }
      albedo.data[o + 3] = COVER[sum[7]];
      normal[o + 3] = sum[6] * f * 255;
    }
  }
  bleed(albedo, tile);
  return { half, height, albedo: mips(albedo, tile), normal };
}

function raster(p: BakePart, ca: number, sa: number, half: number, height: number, T: number, acc: Float32Array, zb: Float32Array) {
  const { pos: P, nor: N, uv: U, tint: C, crown: K, idx, px } = p;
  const n = P.length / 3, sx = new Float32Array(n), sy = new Float32Array(n), sz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], z = P[i * 3 + 2];
    sx[i] = (((x * ca - z * sa) / half) * 0.5 + 0.5) * T;
    sy[i] = (1 - P[i * 3 + 1] / height) * T;
    sz[i] = x * sa + z * ca;
  }
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const ax = sx[a], ay = sy[a], bx = sx[b] - ax, by = sy[b] - ay, cx = sx[c] - ax, cy = sy[c] - ay;
    const area = bx * cy - cx * by;
    if (Math.abs(area) < 0.05) continue;
    const x0 = Math.max(0, Math.floor(ax + Math.min(0, bx, cx))), x1 = Math.min(T - 1, Math.floor(ax + Math.max(0, bx, cx)));
    const y0 = Math.max(0, Math.floor(ay + Math.min(0, by, cy))), y1 = Math.min(T - 1, Math.floor(ay + Math.max(0, by, cy)));
    const inv = 1 / area, leaf = C[a * 4 + 3] > 0 ? 1 : 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const qx = x + 0.5 - ax, qy = y + 0.5 - ay;
      const w1 = (qx * cy - cx * qy) * inv, w2 = (bx * qy - qx * by) * inv, w0 = 1 - w1 - w2;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const k = y * T + x, z = sz[a] * w0 + sz[b] * w1 + sz[c] * w2;
      if (z <= zb[k]) continue;
      let r = 1, gg = 1, bb = 1;
      if (px) {
        let u = U[a * 2] * w0 + U[b * 2] * w1 + U[c * 2] * w2, v = U[a * 2 + 1] * w0 + U[b * 2 + 1] * w1 + U[c * 2 + 1] * w2;
        u -= Math.floor(u); v -= Math.floor(v);
        const o = (Math.min(px.h - 1, (v * px.h) | 0) * px.w + Math.min(px.w - 1, (u * px.w) | 0)) * 4;
        if (p.cutout && px.data[o + 3] < 110) continue;
        r = toLin[px.data[o]]; gg = toLin[px.data[o + 1]]; bb = toLin[px.data[o + 2]];
      }
      zb[k] = z;
      const o = k * 7, mx = N[a * 3] * w0 + N[b * 3] * w1 + N[c * 3] * w2, mz = N[a * 3 + 2] * w0 + N[b * 3 + 2] * w1 + N[c * 3 + 2] * w2;
      const ao = K ? 0.75 + 0.25 * K[a * 4 + 3] : 1;
      acc[o] = ao * r * (C[a * 4] * w0 + C[b * 4] * w1 + C[c * 4] * w2);
      acc[o + 1] = ao * gg * (C[a * 4 + 1] * w0 + C[b * 4 + 1] * w1 + C[c * 4 + 1] * w2);
      acc[o + 2] = ao * bb * (C[a * 4 + 2] * w0 + C[b * 4 + 2] * w1 + C[c * 4 + 2] * w2);
      acc[o + 3] = mx * ca - mz * sa; acc[o + 4] = N[a * 3 + 1] * w0 + N[b * 3 + 1] * w1 + N[c * 3 + 1] * w2; acc[o + 5] = mx * sa + mz * ca; acc[o + 6] = leaf;
    }
  }
}

export function assemble(list: (Baked | null)[], tile: number, tight = false) {
  const perRow = 2, W = tile * VIEWS * perRow;
  let H = tile * 2;
  if (tight) H = Math.max(2, Math.ceil(list.length / perRow)) * tile;
  while (H < Math.ceil(list.length / perRow) * tile) H *= 2;
  const count = Math.log2(Math.max(W, H)) + 1, albedo: Mip[] = [];
  for (let l = 0; l < count; l++) {
    const th = tile >> l, tw = (tile * VIEWS) >> l;
    if (!th) {
      if (tight) { for (let u = albedo[l - 1]; u.width > 1 || u.height > 1;) albedo.push((u = below(u))); break; }
      const u = albedo[l - 1]; albedo.push(...mips({ w: u.width, h: u.height, data: u.data }, 1, false).slice(1)); break;
    }
    const w = W >> l, h = H >> l, data = new Uint8Array(w * h * 4);
    list.forEach((b, i) => {
      if (!b) return;
      const ox = (i % perRow) * tw, oy = Math.floor(i / perRow) * th, m = b.albedo[l];
      for (let y = 0; y < th; y++) data.set(m.data.subarray(y * tw * 4, (y + 1) * tw * 4), ((oy + y) * w + ox) * 4);
    });
    albedo.push({ data, width: w, height: h });
  }
  const normal = new Uint8Array(W * H * 4), row = tile * VIEWS * 4;
  for (let i = 0; i < list.length; i++) if (list[i]) for (let y = 0; y < tile; y++) normal.set(list[i]!.normal.subarray(y * row, (y + 1) * row), ((Math.floor(i / perRow) * tile + y) * W * 4) + (i % perRow) * row);
  return { albedo, normal, w: W, h: H };
}

export function insert(sheet: { albedo: Mip[]; normal: Uint8Array; w: number }, i: number, b: Baked, tile: number) {
  const perRow = sheet.w / (tile * VIEWS);
  const copy = (to: Uint8Array, w: number, from: Uint8Array, tw: number, th: number) => {
    const ox = (i % perRow) * tw, oy = Math.floor(i / perRow) * th;
    for (let y = 0; y < th; y++) to.set(from.subarray(y * tw * 4, (y + 1) * tw * 4), ((oy + y) * w + ox) * 4);
  };
  for (let l = 0; tile >> l; l++) copy(sheet.albedo[l].data, sheet.w >> l, b.albedo[l].data, (tile * VIEWS) >> l, tile >> l);
  copy(sheet.normal, sheet.w, b.normal, tile * VIEWS, tile);
}

export function below({ data, width: w, height: h }: Mip): Mip {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1), y0 = Math.min(h - 1, y * 2) * w, y1 = Math.min(h - 1, y * 2 + 1) * w;
    for (let c = 0; c < 4; c++) out[(y * W + x) * 4 + c] = (data[(y0 + x0) * 4 + c] + data[(y0 + x1) * 4 + c] + data[(y1 + x0) * 4 + c] + data[(y1 + x1) * 4 + c] + 2) >> 2;
  }
  return { data: out, width: W, height: H };
}
