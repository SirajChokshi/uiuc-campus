// The direction light comes from at every probe of the fine gi volume, derived from its six faces and kept in
// texels of the same texture that the coarser tier leaves empty.

/** Largest component the texels hold. */
export const RANGE = 1.25;

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const srgb = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
const ENC = Uint8Array.from({ length: 2049 }, (_, i) => srgb(i / 2048));
const enc = (v) => ENC[Math.round(Math.min(1, Math.max(0, (v / RANGE) * 0.5 + 0.5)) * 2048)];

/**
 * Gradient of luminance over direction, (E+ - E-) / 2 per axis, divided by the brightest axis mean.
 * `f` holds the luminance of the six faces +x -x +y -y +z -z.
 */
export function gradient(f, out = [0, 0, 0]) {
  const top = Math.max(f[0] + f[1], f[2] + f[3], f[4] + f[5], 1e-5);
  for (let a = 0; a < 3; a++) out[a] = (f[a * 2] - f[a * 2 + 1]) / top;
  return out;
}

/**
 * Room for one more texel per probe of the first tier in the part of the volume texture the coarser tier leaves
 * empty. The grid is cut along x into overlapping pieces stacked in depth.
 */
export function room(M) {
  const [t0, t1] = M.tiers, [W, H, D] = M.vol.size;
  if (!t1 || t0.n[2] > H) return null;
  const [nx, ny] = t0.n, left = t1.n[0] + 1, wide = W - left, deep = D - t1.slab;
  if (wide < 16) return null;
  const pieces = Math.ceil((nx - 1) / (wide - 1)), span = Math.ceil((nx - 1) / pieces);
  if (pieces * ny > deep) return null;
  return { left, top: t1.slab, span, pieces, ny };
}

/** Whether that room is still untouched. */
export function vacant(M, vol, R) {
  const [W, H] = M.vol.size;
  for (let d = R.top; d < R.top + R.pieces * R.ny; d += 3) for (let z = 0; z < H; z += 7) for (let x = R.left; x < W; x += 13) {
    const o = ((d * H + z) * W + x) * 4;
    if (vol[o] | vol[o + 1] | vol[o + 2] | vol[o + 3]) return false;
  }
  return true;
}

/** Unpacks relief.bin: mean facing per probe in -1..1. */
export function facings(b, nx) {
  const n = b.length / 3, o = new Float32Array(n * 3);
  for (let k = 0; k < 3; k++) { let v = 0; for (let i = 0; i < n; i++) { if (i % nx === 0) v = 0; v = (v + b[k * n + i]) & 255; o[i * 3 + k] = (v - 32) / 31; } }
  return o;
}

const B3 = [0, 0, 0];
/** Mean of the gradients of luminance and of sky visibility, so that both bounce and open sky steer it. */
export function traced(f, v, out = [0, 0, 0]) {
  const b = gradient(v, B3);
  gradient(f, out);
  for (let a = 0; a < 3; a++) out[a] = 0.5 * (out[a] + b[a]);
  return out;
}

/** Traced directions over the whole first tier, eased between neighbours so that broad walls stay even. */
export function directions(M, vol) {
  const [W, H] = M.vol.size, t = M.tiers[0], [nx, ny, nz] = t.n, slab = ny * W * H * 4, f = new Float32Array(6), v = new Float32Array(6), g = [0, 0, 0];
  let A = new Float32Array(nx * ny * nz * 3);
  for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
    const row = ((t.slab + y) * H + z) * W * 4;
    for (let x = 0; x < nx; x++) {
      for (let k = 0; k < 6; k++) { const s = row + x * 4 + k * slab; f[k] = 0.2126 * LIN[vol[s]] + 0.7152 * LIN[vol[s + 1]] + 0.0722 * LIN[vol[s + 2]]; v[k] = vol[s + 3] / 255; }
      traced(f, v, g); const o = ((y * nz + z) * nx + x) * 3; A[o] = g[0]; A[o + 1] = g[1]; A[o + 2] = g[2];
    }
  }
  for (const [stride, len] of [[1, nx], [nx, nz]]) {
    const B = new Float32Array(A.length), n = nx * ny * nz;
    for (let i = 0; i < n; i++) {
      const c = ((i / stride) | 0) % len, l = (c > 0 ? i - stride : i) * 3, r = (c < len - 1 ? i + stride : i) * 3, o = i * 3;
      for (let k = 0; k < 3; k++) B[o + k] = 0.5 * A[o + k] + 0.25 * (A[l + k] + A[r + k]);
    }
    A = B;
  }
  return A;
}

/**
 * Writes per probe the direction the form is lit from (rgb) and how far the prevailing facing leans into it (a).
 * `shape(d)` turns the traced direction into the one used; `ref(r)` settles the prevailing facing.
 */
export function fill(M, vol, R, face, shape, ref) {
  const [W, H] = M.vol.size, [nx, ny, nz] = M.tiers[0].n, D = directions(M, vol), g = [0, 0, 0], q3 = [0, 0, 0];
  for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const i = ((y * nz + z) * nx + x) * 3;
    for (let k = 0; k < 3; k++) { g[k] = D[i + k]; q3[k] = face[i + k]; }
    shape(g); ref(q3);
    const c = g[0] * q3[0] + g[1] * q3[1] + g[2] * q3[2];
    const r = enc(g[0]), gg = enc(g[1]), b = enc(g[2]), a = Math.round(Math.min(1, Math.max(0, (c / RANGE) * 0.5 + 0.5)) * 255);
    const p = Math.min(R.pieces - 1, Math.floor(x / R.span));
    for (let q = x > 0 && x === p * R.span ? p - 1 : p; q <= p; q++) {
      const d = (((R.top + q * ny + y) * H + z) * W + R.left + x - q * R.span) * 4;
      vol[d] = r; vol[d + 1] = gg; vol[d + 2] = b; vol[d + 3] = a;
    }
  }
}
