
import type { ArmAsset } from './asset.ts';

export function formOfMesh(a: ArmAsset): Float32Array {
  const n = a.pos.length / 3, id = new Int32Array(n), seen = new Map<number, number>();
  let m = 0;
  const first: number[] = [];
  for (let i = 0; i < n; i++) {
    const k = (Math.round(a.pos[i * 3] * 4000) + 2048) * 16777216 + (Math.round(a.pos[i * 3 + 1] * 4000) + 2048) * 4096 + Math.round(a.pos[i * 3 + 2] * 4000) + 2048;
    let w = seen.get(k);
    if (w === undefined) { seen.set(k, (w = m++)); first.push(i); }
    id[i] = w;
  }
  const I = a.index, deg = new Int32Array(m + 1);
  for (let t = 0; t < I.length; t++) deg[id[I[t]] + 1] += 2;
  for (let i = 0; i < m; i++) deg[i + 1] += deg[i];
  const nb = new Int32Array(deg[m]), fill = deg.slice(0, m);
  for (let t = 0; t + 2 < I.length; t += 3) for (let k = 0; k < 3; k++) {
    const p = id[I[t + k]];
    nb[fill[p]++] = id[I[t + ((k + 1) % 3)]]; nb[fill[p]++] = id[I[t + ((k + 2) % 3)]];
  }
  const blur = (x: Float32Array, c: number, it: number) => {
    let s = x.slice(), d = new Float32Array(x.length);
    for (let r = 0; r < it; r++) {
      for (let i = 0; i < m; i++) {
        const cnt = deg[i + 1] - deg[i];
        for (let j = 0; j < c; j++) {
          let sum = 0;
          for (let e = deg[i]; e < deg[i + 1]; e++) sum += s[nb[e] * c + j];
          d[i * c + j] = cnt ? 0.5 * s[i * c + j] + (0.5 * sum) / cnt : s[i * c + j];
        }
      }
      [s, d] = [d, s];
    }
    return s;
  };
  const shape = (dp: Float32Array | null, dn: Float32Array | null) => {
    const P = new Float32Array(m * 3), N = new Float32Array(m * 3);
    for (let i = 0; i < m; i++) for (let c = 0; c < 3; c++) { const o = first[i] * 3 + c; P[i * 3 + c] = a.pos[o] + (dp ? dp[o] : 0); N[i * 3 + c] = a.nrm[o] + (dn ? dn[o] : 0); }
    const near = blur(P, 3, 3), far = blur(P, 3, 24), h = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      const o = i * 3, l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1;
      h[i] = ((near[o] - far[o]) * N[o] + (near[o + 1] - far[o + 1]) * N[o + 1] + (near[o + 2] - far[o + 2]) * N[o + 2]) / l;
    }
    const around = blur(h, 1, 30);
    for (let i = 0; i < m; i++) h[i] -= around[i];
    return blur(h, 1, 2);
  };
  const open = shape(null, null), shut = a.fist ? shape(a.fist.pos, a.fist.nrm) : open;
  const scale = (h: Float32Array) => {
    let q = 0, c = 0;
    for (let i = 0; i < m; i++) if (a.pos[first[i] * 3 + 2] < 0) { q += h[i] * h[i]; c++; }
    return 1 / Math.max(Math.sqrt(q / Math.max(c, 1)), 1e-5);
  };
  const ko = scale(open), ks = scale(shut), out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    out[i * 2] = 0.5 + 0.5 * Math.tanh(open[id[i]] * ko * 0.7);
    out[i * 2 + 1] = 0.5 + 0.5 * Math.tanh(shut[id[i]] * ks * 0.7);
  }
  return out;
}
