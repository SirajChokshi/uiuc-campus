// Order in which the clusters of a landmark change level, so that the change is spread over several steps.
//
// Fine clusters come in from the ground up. A coarse cluster stays until every fine cluster that touches it is
// in, so no hole opens between the two levels.

export const STEPS = 12;
const PAD = 0.25, G = 12;

const area = (b, o) => { const x = b[o + 3] - b[o], y = b[o + 4] - b[o + 1], z = b[o + 5] - b[o + 2]; return x * y + y * z + x * z + 0.01; };
const rise = (b, o) => (b[o + 1] + b[o + 4]) * 0.5 + (b[o] + b[o + 3]) * 0.05 + (b[o + 2] + b[o + 5]) * 0.03;

/** Boxes [x0 y0 z0 x1 y1 z1] of the clusters of a resident piece. */
export function boxesOf(P) {
  const out = new Float32Array(P.nc * 6);
  for (let k = 0; k < P.nc; k++) {
    const t = k * 16, r = P.cf[t + 3] / 255, w = P.rec[t + 14];
    for (let a = 0; a < 3; a++) { const e = ((w >> (a * 8)) & 255) * r; out[k * 6 + a] = P.cf[t + a] - e; out[k * 6 + a + 3] = P.cf[t + a] + e; }
  }
  return out;
}

/** fine, coarse: flat boxes. Returns the step 0..n-1 at which each fine cluster comes in and each coarse one goes. */
export function steps(fine, coarse, n = STEPS) {
  const g = stepping(fine, coarse, n);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

/** The same in short stretches, so that it can be spread over frames. */
export function* stepping(fine, coarse, n = STEPS) {
  const nf = fine.length / 6, nc = coarse.length / 6;
  const fs = new Uint8Array(nf), cs = new Uint8Array(nc);
  if (!nf) return { fs, cs };
  const order = new Uint32Array(nf), key = new Float32Array(nf), w = new Float32Array(nf);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let total = 0;
  for (let i = 0; i < nf; i++) {
    const o = i * 6;
    order[i] = i; key[i] = rise(fine, o); total += w[i] = area(fine, o);
    for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], fine[o + a]); hi[a] = Math.max(hi[a], fine[o + a + 3]); }
  }
  order.sort((a, b) => key[a] - key[b] || a - b);
  let acc = 0;
  for (const i of order) { acc += w[i] * 0.5; fs[i] = Math.min(n - 1, Math.floor((acc / total) * n)); acc += w[i] * 0.5; }

  const sc = [0, 1, 2].map((a) => G / Math.max(1, hi[a] - lo[a]));
  const at = (v, a) => Math.max(0, Math.min(G - 1, Math.floor((v - lo[a]) * sc[a])));
  const each = (B, o, pad, f) => {
    const a1 = at(B[o + 3] + pad, 0), b0 = at(B[o + 1] - pad, 1), b1 = at(B[o + 4] + pad, 1), c0 = at(B[o + 2] - pad, 2), c1 = at(B[o + 5] + pad, 2);
    for (let a = at(B[o] - pad, 0); a <= a1; a++) for (let b = b0; b <= b1; b++) for (let c = c0; c <= c1; c++) f((a * G + b) * G + c);
  };
  const grid = Array.from({ length: G * G * G }, () => []);
  yield;
  for (let k = nf - 1; k >= 0; k--) { const i = order[k]; each(fine, i * 6, 0, (g) => grid[g].push(i)); if ((k & 511) === 0) yield; }
  const cw = new Float32Array(nc), load = new Float32Array(n), by = Array.from({ length: n }, () => []);
  let ct = 0;
  for (let i = 0; i < nc; i++) {
    if ((i & 31) === 0) yield;
    const o = i * 6;
    let s = -1;
    each(coarse, o, PAD, (g) => {
      const l = grid[g];
      for (let k = 0; k < l.length; k++) {
        const j = l[k];
        if (fs[j] <= s) break;
        const q = j * 6;
        if (fine[q] <= coarse[o + 3] + PAD && fine[q + 3] >= coarse[o] - PAD && fine[q + 1] <= coarse[o + 4] + PAD && fine[q + 4] >= coarse[o + 1] - PAD && fine[q + 2] <= coarse[o + 5] + PAD && fine[q + 5] >= coarse[o + 2] - PAD) { s = fs[j]; break; }
      }
    });
    if (s < 0) s = Math.max(0, Math.min(n - 1, Math.floor(((coarse[o + 1] + coarse[o + 4]) * 0.5 - lo[1]) / Math.max(1, hi[1] - lo[1]) * n)));
    cs[i] = s; ct += cw[i] = area(coarse, o); load[s] += cw[i]; by[s].push(i);
  }
  // A coarse cluster that stays longer still covers, so crowded steps hand some on.
  const cap = ct / n;
  for (let k = 0; k < n - 1; k++) {
    if (load[k] <= cap) continue;
    by[k].sort((a, b) => cw[b] - cw[a]);
    for (const i of by[k]) {
      if (load[k] <= cap) break;
      if (load[k] - cw[i] * 0.5 < cap) continue;
      load[k] -= cw[i]; load[k + 1] += cw[i]; cs[i] = k + 1; by[k + 1].push(i);
    }
  }
  return { fs, cs };
}
