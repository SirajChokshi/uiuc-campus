import type { Body } from './body.ts';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export interface Drape { off: Float32Array; nrm: Float32Array; packed: Float32Array; ao: Float32Array }

export function packNormal(x: number, y: number, z: number) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / l, v = y / l;
  if (z < 0) { const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1); v = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); u = a; }
  return Math.round((u * 0.5 + 0.5) * 4095) * 4096 + Math.round((v * 0.5 + 0.5) * 4095);
}

export function tailor(b: Body): Drape & { fem: Float32Array } {
  const m = b.meta, n = m.count, idx = b.lods[0], P = b.pos, [fem, , , , base] = b.morphs;
  const cnt = new Int32Array(n + 1);
  for (const i of idx) cnt[i + 1] += 2;
  for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
  const nb = new Uint16Array(cnt[n]), fill = cnt.slice(0, n);
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const i = idx[t + k]; nb[fill[i]++] = idx[t + ((k + 1) % 3)]; nb[fill[i]++] = idx[t + ((k + 2) % 3)]; }
  const J = (i: number) => m.joints.slice(i * 3, i * 3 + 3), sh = J(7), el = J(8), wr = J(9), hip = J(16), knee = J(17), ank = J(18), neck = J(3);
  const tmp = new Float32Array(n * 3), live: number[] = [];
  for (let i = m.nface; i < n; i++) if (cnt[i + 1] > cnt[i]) live.push(i);
  const smooth = (A: Float32Array, times: number, k = 0.6) => {
    for (let it = 0; it < times; it++) {
      tmp.set(A);
      for (const i of live) {
        const a = cnt[i], c = cnt[i + 1]; let x = 0, y = 0, z = 0;
        for (let j = a; j < c; j++) { const o = nb[j] * 3; x += tmp[o]; y += tmp[o + 1]; z += tmp[o + 2]; }
        const d = c - a, o = i * 3;
        A[o] += (x / d - A[o]) * k; A[o + 1] += (y / d - A[o + 1]) * k; A[o + 2] += (z / d - A[o + 2]) * k;
      }
    }
  };
  const normals = (A: Float32Array) => {
    const N = new Float32Array(n * 3);
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, c = idx[t + 1] * 3, d = idx[t + 2] * 3;
      const ux = A[c] - A[a], uy = A[c + 1] - A[a + 1], uz = A[c + 2] - A[a + 2], vx = A[d] - A[a], vy = A[d + 1] - A[a + 1], vz = A[d + 2] - A[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const o of [a, c, d]) { N[o] += nx; N[o + 1] += ny; N[o + 2] += nz; }
    }
    return unit(N);
  };
  const unit = (N: Float32Array) => { for (let o = 0; o < N.length; o += 3) { const l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1; N[o] /= l; N[o + 1] /= l; N[o + 2] /= l; } return N; };

  const limb = (A: Float32Array, i: number, cx: number, cz: number, rx: number, rz: number, k: number) => {
    const o = i * 3, dx = A[o] - cx, dz = A[o + 2] - cz, e = Math.hypot(dx / rx, dz / rz);
    if (e < 1e-3 || e > 2.5) return;
    const s = mix(1, 1 / e, k); A[o] = cx + dx * s; A[o + 2] = cz + dz * s;
  };

  const fit = (S: Float32Array, female: number) => {
    const A = new Float32Array(n * 3), N0 = normals(S), arm = (i: number) => b.mask[i * 4] / 255, leg = (i: number) => b.mask[i * 4 + 1] / 255;
    for (let k = 0; k < A.length; k++) A[k] = S[k] + base[k] * 0.6;
    const centre = (sel: (i: number) => boolean, y: number, fx: number, fz: number) => {
      let x0 = 9, x1 = -9, z0 = 9, z1 = -9;
      for (const i of live) { const o = i * 3; if (S[o] > 0 && Math.abs(S[o + 1] - y) < 0.03 && sel(i)) { x0 = Math.min(x0, S[o]); x1 = Math.max(x1, S[o]); z0 = Math.min(z0, S[o + 2]); z1 = Math.max(z1, S[o + 2]); } }
      return x0 > x1 ? [fx, fz, 0, 0] : [(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2];
    };
    const isLeg = (i: number) => leg(i) > 0.8, isArm = (i: number) => arm(i) > 0.8;
    const L0 = centre(isLeg, hip[1] - 0.16, Math.abs(hip[0]), hip[2]), L1 = centre(isLeg, knee[1], Math.abs(knee[0]), knee[2]), L2 = centre(isLeg, ank[1] + 0.08, Math.abs(ank[0]), ank[2]);
    const A0 = centre(isArm, sh[1] - 0.13, Math.abs(sh[0]), sh[2]), A1 = centre(isArm, el[1], Math.abs(el[0]), el[2]), A2 = centre(isArm, wr[1] + 0.04, Math.abs(wr[0]), wr[2]);

    const top = sh[1] - 0.07, low = hip[1] - 0.1, H = 28, dy = (top - low) / (H - 1), y0 = (j: number) => top - j * dy, zc = mix(hip[2], sh[2], 0.5);
    const G = 6, prof = Array.from({ length: H }, () => new Float32Array(G * 2 + 1));
    const colOf = (x: number) => clamp(Math.abs(x) / 0.16) * (G - 1);
    for (const i of live) {
      const o = i * 3; if (arm(i) > 0.3 || leg(i) > 0.7) continue;
      const f = (top - S[o + 1]) / dy; if (f < -1.5 || f > H + 0.5) continue;
      const back = S[o + 2] > zc - 0.04 ? G : 0, c = colOf(S[o]);
      for (let j = Math.max(0, Math.floor(f - 1)); j <= Math.min(H - 1, f + 1); j++) for (let g = 0; g < G; g++) if (Math.abs(g - c) < 1.3) {
        const d = back ? S[o + 2] - zc : zc - S[o + 2]; prof[j][back + g] = Math.max(prof[j][back + g], d);
      }
      const j = clamp(Math.round(f), 0, H - 1); prof[j][G * 2] = Math.max(prof[j][G * 2], Math.abs(S[o]));
    }
    const stop = Math.round((top - hip[1]) / dy);
    for (let g = 0; g <= G * 2; g++) {
      for (let j = 1; j < H; j++) if (!prof[j][g]) prof[j][g] = prof[j - 1][g];
      for (let j = H - 2; j >= 0; j--) if (!prof[j][g]) prof[j][g] = prof[j + 1][g];
      const fall = g === G * 2 ? mix(0.12, 0.2, female) : g < G ? mix(0.12, 0.24, female) : 0.35;
      for (let j = 1; j <= stop; j++) if (y0(j) < sh[1] - (g === G * 2 ? 0.16 : 0.08)) prof[j][g] = Math.max(prof[j][g], prof[j - 1][g] - fall * dy);
    }
    for (let j = 0; j <= stop; j++) for (const s of [0, G]) for (let g = G - 2; g >= 0; g--) prof[j][s + g] = Math.max(prof[j][s + g], prof[j][s + g + 1] - 0.004);
    const at = (y: number, g: number, s: number) => {
      const f = clamp((top - y) / dy, 0, H - 1.001), j = Math.floor(f), c = Math.min(G - 2, Math.floor(g)), u = g - c, v = f - j;
      const r = (q: number) => mix(prof[q][s + c], prof[q][s + c + 1], u);
      return mix(r(j), r(j + 1), v);
    };

    for (const i of live) {
      const o = i * 3, x = S[o], y = S[o + 1], z = S[o + 2], sg = x < 0 ? -1 : 1, a = arm(i), l = leg(i);
      if (a > 0.4 && y > wr[1]) {
        const t = (sh[1] - y) / (sh[1] - wr[1]), [p, q, u] = y > el[1] ? [A0, A1, clamp((sh[1] - 0.13 - y) / (sh[1] - 0.13 - el[1]))] : [A1, A2, clamp((el[1] - y) / (el[1] - wr[1] - 0.04))];
        const ease = 0.007;
        limb(A, i, sg * mix(p[0], q[0], u), mix(p[1], q[1], u), Math.max(mix(p[2], q[2], u) + ease, 0.037), Math.max(mix(p[3], q[3], u) + ease + 0.003, 0.04), 0.75 * sm(0.4, 0.9, a) * sm(0.05, 0.3, t) * sm(1.0, 0.93, t));
      } else if (l > 0.4 && y < hip[1] - 0.05) {
        const [p, q, u] = y > knee[1] ? [L0, L1, clamp((hip[1] - 0.16 - y) / (hip[1] - 0.16 - knee[1]))] : [L1, L2, clamp((knee[1] - y) / (knee[1] - ank[1] - 0.08))];
        const rx = Math.max(mix(p[2], q[2], u) + 0.01, mix(0.064, 0.056, (hip[1] - y))), rz = Math.max(mix(p[3], q[3], u) + 0.013, mix(0.074, 0.066, (hip[1] - y)));
        limb(A, i, sg * Math.max(mix(p[0], q[0], u), rx + 0.006), mix(p[1], q[1], u), rx, rz, 0.85 * sm(hip[1] - 0.08, hip[1] - 0.24, y) * sm(0.4, 0.9, l));
      } else if (a < 0.4 && y < top + 0.03) {
        const w = sm(top + 0.03, top - 0.03, y) * sm(hip[1] - 0.12, hip[1] - 0.01, y) * (1 - sm(0.1, 0.4, a)), ax = Math.abs(x);
        const back = z > zc - 0.04, want = at(y, colOf(x), back ? G : 0) + 0.008, have = back ? A[o + 2] - zc : zc - A[o + 2];
        const push = clamp(want - have, 0, 0.06) * w * sm(0.17, 0.1, ax);
        A[o + 2] += back ? push : -push;
        const f = clamp((top - y) / dy, 0, H - 1.001), j = Math.floor(f), wd = mix(prof[j][G * 2], prof[j + 1][G * 2], f - j) + 0.01;
        A[o] += sg * clamp(wd - Math.abs(A[o]), 0, 0.02) * w * sm(0.3, 0.8, Math.abs(N0[o])) * sm(sh[1] - 0.14, sh[1] - 0.2, y);
      }
    }
    for (let it = 0; it < 6; it++) {
      smooth(A, 2);
      for (const i of live) {
        const o = i * 3, gap = (A[o] - S[o]) * N0[o] + (A[o + 1] - S[o + 1]) * N0[o + 1] + (A[o + 2] - S[o + 2]) * N0[o + 2], need = S[o + 1] > neck[1] - 0.06 || S[o + 1] > sh[1] - 0.06 ? 0.005 : 0.007;
        if (gap < need) for (let c = 0; c < 3; c++) A[o + c] += N0[o + c] * (need - gap);
      }
    }
    smooth(A, 2);
    return A;
  };

  const M = fit(P, 0), F0 = P.map((v, i) => v + fem[i]), F = fit(F0, 1);
  const off = new Float32Array(base), femOut = new Float32Array(fem);
  for (const i of live) {
    const o = i * 3, worn = sm(0.001, 0.005, Math.hypot(base[o], base[o + 1], base[o + 2])), y = P[o + 1];
    const covered = (1 - sm(0.2, 0.5, b.mask[i * 4] / 255)) * sm(hip[1] - 0.2, hip[1] - 0.1, y) * worn;
    for (let c = 0; c < 3; c++) { off[o + c] = clamp(M[o + c] - P[o + c], -0.08, 0.08) * worn; femOut[o + c] = mix(fem[o + c], clamp(F[o + c] - M[o + c], -0.09, 0.09), covered); }
  }
  const Q = P.map((v, i) => v + off[i]), nrm = normals(Q);
  for (let o = 0; o < n * 3; o++) if (!nrm[o]) nrm[o] = b.nrm[o] * 1e-3;
  smooth(nrm, 2); unit(nrm);
  const ao = new Float32Array(n).fill(1), packed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 3, x = Math.abs(Q[o]), y = Q[o + 1];
    if (i < m.nface) { packed[i] = packNormal(b.nrm[o], b.nrm[o + 1], b.nrm[o + 2]); continue; }
    packed[i] = packNormal(nrm[o], nrm[o + 1], nrm[o + 2]);
    const a = b.mask[i * 4] / 255, side = sm(0.17, 0.11, x);
    const pit = sm(0.2, 0.02, Math.hypot(x - Math.abs(sh[0]) + 0.03, (y - sh[1] + 0.14) * 0.6)) * (a > 0.5 ? sm(0, 0.6, -Math.sign(Q[o]) * nrm[o]) : sm(0, 0.6, Math.sign(Q[o]) * nrm[o]));
    const inner = sm(hip[1] - 0.6, hip[1] - 0.1, y) * sm(hip[1] - 0.02, hip[1] - 0.1, y) * sm(0, 0.7, -Math.sign(Q[o]) * nrm[o]) * side;
    const chin = sm(0.09, 0.02, Math.hypot(x, (y - neck[1] + 0.02) * 1.5));
    ao[i] = 1 - 0.4 * pit - 0.35 * inner - 0.25 * chin;
  }
  return { off, nrm, packed, ao, fem: femOut };
}
