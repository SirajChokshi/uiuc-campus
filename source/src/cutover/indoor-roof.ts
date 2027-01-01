
export type Roof =
  | [0, number, number, number, number, ...number[]]
  | [1, number, number, number, number[][]]
  | [2, number, number, number, number, number[]];

export type Height = (x: number, z: number) => number;

export function roofOf(r: Roof): Height {
  if (r[0] === 0) {
    const [, x0, z0, ax, az] = r, P = r as number[], n = (P.length - 5) / 2;
    return (x, z) => {
      const t = ((x - x0) * ax + (z - z0) * az) * 100;
      if (t <= P[5]) return P[6] / 100;
      for (let i = 1, k = 7; i < n; i++, k += 2) {
        if (t > P[k]) continue;
        const w = P[k] - P[k - 2];
        return (w > 0 ? P[k - 1] + ((P[k + 1] - P[k - 1]) * (t - P[k - 2])) / w : P[k + 1]) / 100;
      }
      return P[P.length - 1] / 100;
    };
  }
  if (r[0] === 1) {
    const [, x0, z0, rest, list] = r;
    const F = list.map((c) => {
      const n = c.length / 3, X = new Float64Array(n), Z = new Float64Array(n), H = new Float64Array(n);
      let a = 0, b = 0, h = 0, lo0 = Infinity, lo1 = Infinity, hi0 = -Infinity, hi1 = -Infinity, mx = 0, mz = 0, mh = 0;
      for (let i = 0; i < n; i++) {
        X[i] = a += c[i * 3]; Z[i] = b += c[i * 3 + 1]; H[i] = h += c[i * 3 + 2];
        lo0 = Math.min(lo0, a); hi0 = Math.max(hi0, a); lo1 = Math.min(lo1, b); hi1 = Math.max(hi1, b);
        mx += a / n; mz += b / n; mh += h / n;
      }
      let xx = 0, xz = 0, zz = 0, xh = 0, zh = 0;
      for (let i = 0; i < n; i++) { const u = X[i] - mx, v = Z[i] - mz, w = H[i] - mh; xx += u * u; xz += u * v; zz += v * v; xh += u * w; zh += v * w; }
      const det = xx * zz - xz * xz, gx = det > 1e-6 ? (xh * zz - zh * xz) / det : 0, gz = det > 1e-6 ? (zh * xx - xh * xz) / det : 0;
      return { n, X, Z, lo0, lo1, hi0, hi1, mx, mz, mh, gx, gz };
    });
    return (x, z) => {
      const u = (x - x0) * 100, v = (z - z0) * 100;
      for (const f of F) {
        if (u < f.lo0 || u > f.hi0 || v < f.lo1 || v > f.hi1) continue;
        let odd = false;
        for (let i = 0, j = f.n - 1; i < f.n; j = i++) if ((f.Z[i] > v) !== (f.Z[j] > v) && u < ((f.X[j] - f.X[i]) * (v - f.Z[i])) / (f.Z[j] - f.Z[i]) + f.X[i]) odd = !odd;
        if (odd) return (f.mh + f.gx * (u - f.mx) + f.gz * (v - f.mz)) / 100;
      }
      return rest / 100;
    };
  }
  const [, x0, z0, d, w, c] = r, rows = c.length / w, h = new Float32Array(c.length);
  for (let k = 0; k < c.length; k++) { const i = k % w; h[k] = c[k] + (k < w ? (i ? h[k - 1] : 0) : i ? h[k - 1] + h[k - w] - h[k - w - 1] : h[k - w]); }
  return (x, z) => {
    const u = Math.min(w - 1, Math.max(0, (x - x0) / d)), v = Math.min(rows - 1, Math.max(0, (z - z0) / d));
    const i = Math.min(w - 2, Math.floor(u)), j = Math.min(rows - 2, Math.floor(v)), fu = u - i, fv = v - j, k = j * w + i;
    if (i < 0 || j < 0) return h[0] / 100;
    const a = h[k], b = h[k + 1], e = h[k + w], f = h[k + w + 1];
    if (Math.max(a, b, e, f) - Math.min(a, b, e, f) > Math.max(150, 150 * d)) return h[Math.round(v) * w + Math.round(u)] / 100;
    return ((a + (b - a) * fu) * (1 - fv) + (e + (f - e) * fu) * fv) / 100;
  };
}
