
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const ENC = Uint8Array.from({ length: 4096 }, (_, i) => { const x = i / 4095; return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)); });
const enc = (x: number) => ENC[x <= 0 ? 0 : x >= 1 ? 4095 : (x * 4095 + 0.5) | 0];

export interface Verts { f: Float32Array; u: Uint32Array; s: Int8Array; b: Uint8Array }
export const vertsOf = (buf: ArrayBuffer): Verts => ({ f: new Float32Array(buf), u: new Uint32Array(buf), s: new Int8Array(buf), b: new Uint8Array(buf) });

export function place(S: Verts, n: number, D: Verts, at: number, X: ArrayLike<number>, o: number): boolean {
  const a0 = X[o], a1 = X[o + 1], a2 = X[o + 2], a3 = X[o + 3], b0 = X[o + 4], b1 = X[o + 5], b2 = X[o + 6], b3 = X[o + 7], c0 = X[o + 8], c1 = X[o + 9], c2 = X[o + 10], c3 = X[o + 11];
  const tr = X[o + 12], tg = X[o + 13], tb = X[o + 14], white = tr === 1 && tg === 1 && tb === 1;
  const k0 = b1 * c2 - b2 * c1, k1 = b2 * c0 - b0 * c2, k2 = b0 * c1 - b1 * c0;
  const k3 = c1 * a2 - c2 * a1, k4 = c2 * a0 - c0 * a2, k5 = c0 * a1 - c1 * a0;
  const k6 = a1 * b2 - a2 * b1, k7 = a2 * b0 - a0 * b2, k8 = a0 * b1 - a1 * b0;
  const flip = a0 * k0 + a1 * k1 + a2 * k2 < 0, sg = flip ? -127 : 127;
  const F = S.f, T = D.f, N = S.s, M = D.s, U = S.u, W = D.u, B = S.b, C = D.b;
  for (let i = 0, p = 0, q = at * 8; i < n; i++, p += 8, q += 8) {
    const x = F[p], y = F[p + 1], z = F[p + 2];
    T[q] = a0 * x + a1 * y + a2 * z + a3; T[q + 1] = b0 * x + b1 * y + b2 * z + b3; T[q + 2] = c0 * x + c1 * y + c2 * z + c3;
    const e = p * 4 + 12, g = q * 4 + 12, nx = N[e], ny = N[e + 1], nz = N[e + 2];
    const mx = k0 * nx + k1 * ny + k2 * nz, my = k3 * nx + k4 * ny + k5 * nz, mz = k6 * nx + k7 * ny + k8 * nz;
    const l = sg / (Math.sqrt(mx * mx + my * my + mz * mz) || 1);
    M[g] = Math.round(mx * l); M[g + 1] = Math.round(my * l); M[g + 2] = Math.round(mz * l); M[g + 3] = N[e + 3];
    W[q + 4] = U[p + 4]; W[q + 5] = U[p + 5]; W[q + 7] = U[p + 7];
    if (white) W[q + 6] = U[p + 6];
    else { C[g + 12] = enc(LIN[B[e + 12]] * tr); C[g + 13] = enc(LIN[B[e + 13]] * tg); C[g + 14] = enc(LIN[B[e + 14]] * tb); C[g + 15] = B[e + 15]; }
  }
  return flip;
}
