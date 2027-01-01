import type { Part } from '../model.ts';

export interface Frame { at: readonly [number, number, number]; yaw: number }
export interface Soup { p: Float32Array; glass: Uint8Array; n: number }

export function soup(parts: Part[], f: Frame, lo: readonly number[], hi: readonly number[]): Soup {
  const c = Math.round(Math.cos(f.yaw) * 1e6) / 1e6, s = Math.round(Math.sin(f.yaw) * 1e6) / 1e6, [ox, oy, oz] = f.at;
  let cap = 4096, n = 0, p = new Float32Array(cap * 9), glass = new Uint8Array(cap);
  const [x0, y0, z0] = lo, [x1, y1, z1] = hi;
  let V = new Float32Array(0);
  for (const q of parts) {
    const a = q.geo.attributes.position as { array: ArrayLike<number>; count: number; data?: { stride: number } } | undefined, I = q.geo.index?.array as Uint16Array | Uint32Array | undefined;
    if (!a || !I) continue;
    const b = a.array, st = a.data?.stride ?? 3, g = q.glass ? 1 : 0;
    if (V.length < a.count * 3) V = new Float32Array(a.count * 3);
    for (let i = 0, o = 0; i < a.count * 3; i += 3, o += st) {
      const dx = b[o] - ox, dz = b[o + 2] - oz;
      V[i] = dx * c - dz * s; V[i + 1] = b[o + 1] - oy; V[i + 2] = dx * s + dz * c;
    }
    for (let i = 0; i < I.length; i += 3) {
      const A = I[i] * 3, B = I[i + 1] * 3, C = I[i + 2] * 3, az = V[A + 2], bz = V[B + 2], cz = V[C + 2];
      if ((az < z0 && bz < z0 && cz < z0) || (az > z1 && bz > z1 && cz > z1)) continue;
      const ax = V[A], bx = V[B], cx = V[C];
      if ((ax < x0 && bx < x0 && cx < x0) || (ax > x1 && bx > x1 && cx > x1)) continue;
      const ay = V[A + 1], by = V[B + 1], cy = V[C + 1];
      if ((ay < y0 && by < y0 && cy < y0) || (ay > y1 && by > y1 && cy > y1)) continue;
      if (n === cap) { cap *= 2; const P2 = new Float32Array(cap * 9); P2.set(p); p = P2; const G2 = new Uint8Array(cap); G2.set(glass); glass = G2; }
      const o = n * 9;
      p[o] = ax; p[o + 1] = ay; p[o + 2] = az; p[o + 3] = bx; p[o + 4] = by; p[o + 5] = bz; p[o + 6] = cx; p[o + 7] = cy; p[o + 8] = cz;
      glass[n++] = g;
    }
  }
  return { p, glass, n };
}

export class Bundle {
  u0: number; v0: number; step: number; nu: number; nv: number;
  start: Int32Array; d: Float32Array; glass: Uint8Array;

  constructor(S: Soup, u: number, v: number, w: number, u0: number, u1: number, v0: number, v1: number, step: number) {
    this.u0 = u0 + 0.00071; this.v0 = v0 + 0.00053; this.step = step;
    const nu = (this.nu = Math.round((u1 - u0) / step) + 1), nv = (this.nv = Math.round((v1 - v0) / step) + 1), N = nu * nv;
    const count = new Int32Array(N + 1), p = S.p, inv = 1 / step, U = this.u0, W = this.v0, E = 1e-5;
    let D = new Float32Array(0), G = new Uint8Array(0), fill = count;
    for (let pass = 0; pass < 2; pass++) {
      if (pass) {
        for (let i = 0; i < N; i++) count[i + 1] += count[i];
        for (let i = N; i > 0; i--) count[i] = count[i - 1];
        count[0] = 0;
        D = new Float32Array(count[N]); G = new Uint8Array(count[N]); fill = count.slice();
      }
      for (let t = 0, o = 0; t < S.n; t++, o += 9) {
        const au = (p[o + u] - U) * inv, bu = (p[o + 3 + u] - U) * inv, cu = (p[o + 6 + u] - U) * inv;
        let i0 = Math.ceil(Math.min(au, bu, cu) - E), i1 = Math.floor(Math.max(au, bu, cu) + E);
        if (i0 < 0) i0 = 0; if (i1 >= nu) i1 = nu - 1;
        if (i0 > i1) continue;
        const av = (p[o + v] - W) * inv, bv = (p[o + 3 + v] - W) * inv, cv = (p[o + 6 + v] - W) * inv;
        let j0 = Math.ceil(Math.min(av, bv, cv) - E), j1 = Math.floor(Math.max(av, bv, cv) + E);
        if (j0 < 0) j0 = 0; if (j1 >= nv) j1 = nv - 1;
        if (j0 > j1) continue;
        const eu = bu - au, ev = bv - av, fu = cu - au, fv = cv - av, det = eu * fv - fu * ev;
        if (det > -1e-9 && det < 1e-9) continue;
        const k = 1 / det, aw = p[o + w], db = p[o + 3 + w] - aw, dc = p[o + 6 + w] - aw;
        for (let j = j0; j <= j1; j++) {
          const dv = j - av;
          for (let i = i0; i <= i1; i++) {
            const du = i - au, s = (du * fv - fu * dv) * k;
            if (s < -E || s > 1 + E) continue;
            const r = (eu * dv - du * ev) * k;
            if (r < -E || s + r > 1 + E) continue;
            const cell = j * nu + i;
            if (!pass) count[cell]++;
            else {
              const x = aw + s * db + r * dc;
              let h = fill[cell]++;
              while (h > count[cell] && D[h - 1] > x) { D[h] = D[h - 1]; G[h] = G[h - 1]; h--; }
              D[h] = x; G[h] = S.glass[t];
            }
          }
        }
      }
    }
    this.start = count; this.d = D; this.glass = G;
  }
  cell(u: number, v: number) {
    const i = Math.min(this.nu - 1, Math.max(0, Math.round((u - this.u0) / this.step))), j = Math.min(this.nv - 1, Math.max(0, Math.round((v - this.v0) / this.step)));
    return j * this.nu + i;
  }
}
