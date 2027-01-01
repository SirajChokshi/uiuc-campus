// Unpacks the bricks of gi-walls into one rgba8 3D texture. Layout in bake/gi-walls-pack.mjs.
// Index: one word per facing and block of 4x4x4 cells, holding where that block's 64 entries start (0 = none).
// Entry: level + 1 << 24 | slot.

/** Places bricks of each level in the atlas after the index. */
export function layout(M) {
  const [TW, TH] = M.size;
  let z = Math.ceil(M.grid.words / (TW * TH));
  const shapes = M.shapes.map((S) => {
    const d = S.n.map((v) => v + 1), ax = Math.floor(TW / d[0]), ay = Math.floor(TH / d[1]);
    const L = { n: S.n, d, ax, ay, z, count: S.count };
    z += Math.ceil(S.count / (ax * ay)) * d[2];
    return L;
  });
  return { shapes, depth: Math.max(1, z) };
}

export const origin = (L, slot) => [(slot % L.ax) * L.d[0], (Math.floor(slot / L.ax) % L.ay) * L.d[1], L.z + Math.floor(slot / (L.ax * L.ay)) * L.d[2]];

/** Prediction of voxel (a, b, c) in channel q from voxels already decoded in the brick. */
export function predict(v, k, a, b, c, sx, sxy, q) {
  let s = 0, n = 0;
  if (a) { s += v[(k - 1) * 4 + q]; n++; }
  if (b) { s += v[(k - sx) * 4 + q]; n++; }
  if (c) { s += v[(k - sxy) * 4 + q]; n++; }
  return n ? ((s + (n >> 1)) / n) | 0 : 64 >> (q >> 1);
}

/** `each(img, origin, L, d)`, when given, sees every brick once decoded, with its facing d. */
export function expand(M, src, each) {
  const [TW, TH, TD] = M.size, img = new Uint8Array(TW * TH * TD * 4), U = new Uint32Array(img.buffer);
  const { shapes } = layout(M), used = shapes.map(() => 0), [nx, ny, nz] = M.grid.n;
  const dirs = shapes.map((L) => new Uint8Array(L.count));
  let at = 0, key = -1, next = nx * ny * nz * 6;
  for (let i = 0; i < M.cells; i++) {
    let d = 0, m = 1, b;
    do { b = src[at++]; d += (b & 127) * m; m *= 128; } while (b & 128);
    key += d;
    const top = Math.floor(key / 64), s = src[at++];
    if (!U[top]) { U[top] = next; next += 64; }
    dirs[s][used[s]] = Math.floor(top / (nx * ny * nz));
    U[U[top] + (key % 64)] = (((s + 1) << 24) | used[s]++) >>> 0;
  }
  const lut = M.quant.map((st) => Uint8Array.from({ length: 256 }, (_, i) => Math.min(255, i * st)));
  const planes = [0, 1, 2, 3].map((q) => at + q * M.voxels);
  const v = new Int16Array(Math.max(...shapes.map((L) => L.d[0] * L.d[1] * L.d[2])) * 4);
  for (const [li, L] of shapes.entries()) {
    const [sx, sy, sz] = L.d, sxy = sx * sy;
    for (let i = 0; i < L.count; i++) {
      const [bx, by, bz] = origin(L, i);
      let k = 0;
      for (let c = 0; c < sz; c++) for (let b = 0; b < sy; b++) {
        let o = (((bz + c) * TH + by + b) * TW + bx) * 4;
        for (let a = 0; a < sx; a++, k++, o += 4) for (let q = 0; q < 4; q++) {
          const r = src[planes[q]++], x = predict(v, k, a, b, c, sx, sxy, q) + (r & 1 ? -((r + 1) >> 1) : r >> 1);
          v[k * 4 + q] = x; img[o + q] = lut[q][x & 255];
        }
      }
      each?.(img, [bx, by, bz], L, dirs[li][i]);
    }
  }
  return img;
}

/**
 * Shaping of local contrast at depth 1.
 * lift: share of broad brightening kept on open faces, none below openness liftFrom.
 * broad, dark, bright: extra gain on broad darkening, local darkening and local brightening.
 * calm: share of that extra gain left on fully open faces.
 * crease, under: stops taken from enclosed spots, and more under ledges, over enclosure from..to.
 * raise: stops given back to open faces, which holds the overall level.
 */
export const SHAPE = { lift: 0.4, liftFrom: 0.6, liftTo: 0.95, broad: 0.25, dark: 1.2, bright: 0.5, calm: 0.3, crease: 1.6, under: 0.3, from: 0.1, to: 0.6, raise: 0.1, floor: -3, knee: -1.2 };
// Darkening beyond `knee` stops is compressed toward `floor`.

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Shaped ratio in stops. depth 0 returns the traced ratio. */
export function shape(b, l, open, depth, down = 0) {
  const S = SHAPE, k = Math.min(1, depth), shut = 1 - open;
  const keep = S.lift * ss(S.liftFrom, S.liftTo, open);
  const B = b > 0 ? b * (1 + (keep - 1) * k) : b * (1 + S.broad * depth);
  const g = S.calm + (1 - S.calm) * ss(0.03, 0.25, shut);
  const Lc = l * (1 + (l < 0 ? S.dark : S.bright) * depth * g);
  const crease = depth * (S.crease + S.under * down) * ss(S.from, S.to, shut);
  const L = B + Lc - crease + depth * S.raise * ss(0.8, 1, open);
  if (L >= S.knee || depth <= 0) return Math.max(S.floor, L);
  const r = S.knee - S.floor, soft = S.knee - r * (1 - Math.exp((L - S.knee) / r));
  return Math.max(S.floor, L + (soft - L) * k);
}

/** Stops held in the red channel of the runtime atlas. */
export const SPAN = [-3, 2.5];

/**
 * The atlas as the runtime reads it: shaping baked in (r shaped stops, g warmth, b openness) and each entry
 * holding its brick's corner (x 8 bits, y 8, z 12, level 4).
 */
export function ready(M, src, depth = 1) {
  const [TW, TH] = M.size, { shapes } = layout(M);
  const br = Float32Array.from({ length: 256 }, (_, i) => M.broad[0] + (i / 254) * (M.broad[1] - M.broad[0]));
  const lc = Float32Array.from({ length: 256 }, (_, i) => ((i - 126) / 126) * M.local);
  const k = 255 / (SPAN[1] - SPAN[0]);
  // Inputs are quantised, so few combinations occur.
  const seen = new Int16Array(1 << 20).fill(-1);
  const img = expand(M, src, (img, [bx, by, bz], L, d) => {
    const down = d === 3 ? 1 : 0;
    for (let c = 0; c < L.d[2]; c++) for (let b = 0; b < L.d[1]; b++) {
      let o = (((bz + c) * TH + by + b) * TW + bx) * 4;
      for (let a = 0; a < L.d[0]; a++, o += 4) {
        const r = img[o] >> 1, l = img[o + 1] >> 1, a = img[o + 3] >> 3, key = (((down * 128 + r) * 128 + l) * 32) + a;
        let v = seen[key];
        if (v < 0) { v = Math.round((shape(br[r * 2], lc[l * 2], Math.min(1, (a * 8) / 252), depth, down) - SPAN[0]) * k); seen[key] = v = v < 0 ? 0 : v > 255 ? 255 : v; }
        img[o] = v; img[o + 1] = img[o + 2]; img[o + 2] = Math.min(255, img[o + 3]);
      }
    }
  });
  const U = new Uint32Array(img.buffer), [nx, ny, nz] = M.grid.n;
  for (let i = nx * ny * nz * 6; i < M.grid.words; i++) {
    const e = U[i]; if (!e) continue;
    const l = (e >>> 24) - 1, [x, y, z] = origin(shapes[l], e & 0xffffff);
    U[i] = (x | (y << 8) | (z << 16) | ((l + 1) << 28)) >>> 0;
  }
  return img;
}
