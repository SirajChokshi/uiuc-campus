import type { BufferGeometry, Vector3 } from 'three/webgpu';
import type { Part } from '../../../detail/bind.ts';
import { shin, thigh, type Rig } from '../../../rig.ts';

const soft = (k: number) => k <= 6 && k !== 5 && k !== 3;
const kindAt = (p: Part, i: number) => { const S = p.g.attributes.aSurf; return S && S.count === p.n ? Math.round(S.getX(i)) : p.S[i]; };
const legOf = (p: Part, i: number, s: number) => { let w = 0; for (let c = i * 4; c < i * 4 + 4; c++) if (p.B[c] >= thigh(s) && p.B[c] < thigh(s) + 4) w += p.W[c]; return w; };

export function trousered(R: Vector3[], p: Part) {
  if (p.kind !== 'body') return false;
  let n = 0;
  for (let i = 0; i < p.n; i++) if (p.P[i * 3 + 1] < R[shin(0)].y + 0.05 && soft(kindAt(p, i)) && legOf(p, i, p.P[i * 3] < 0 ? 0 : 1) > 0.6 && ++n > 40) return true;
  return false;
}

const kept = new WeakMap<object, { idx: Int32Array; share: Float32Array; side: Uint8Array }>();

export function keepKnees(rig: Rig, p: Part) {
  const idx: number[] = [], share: number[] = [], side: number[] = [];
  for (let i = 0; i < p.n; i++) {
    const s = p.P[i * 3] < 0 ? 0 : 1;
    if (Math.abs(p.P[i * 3 + 1] - rig.rest[shin(s)].y) > 0.26) continue;
    let a = 0, b = 0;
    for (let c = i * 4; c < i * 4 + 4; c++) { if (p.B[c] === thigh(s)) a += p.W[c]; else if (p.B[c] === shin(s)) b += p.W[c]; }
    if (a + b < 0.9) continue;
    idx.push(i); share.push(b / (a + b)); side.push(s);
  }
  if (idx.length) kept.set(p.g.attributes.aWeights.array, { idx: Int32Array.from(idx), share: Float32Array.from(share), side: Uint8Array.from(side) });
}

export function restoreKnees(geos: BufferGeometry[]) {
  for (const g of geos) {
    const B = g.attributes.aBones?.array as Float32Array | undefined, W = g.attributes.aWeights?.array as Float32Array | undefined;
    const K = W && kept.get(W);
    if (!B || !W || !K) continue;
    kept.delete(W);
    K.idx.forEach((i, k) => {
      const up = thigh(K.side[k]), dn = shin(K.side[k]), f = K.share[k];
      let a = -1, b = -1, free = -1;
      for (let c = i * 4; c < i * 4 + 4; c++) {
        if (W[c] <= 0) { if (free < 0) free = c; } else if (B[c] === up) a = c; else if (B[c] === dn) b = c;
      }
      const sum = (a < 0 ? 0 : W[a]) + (b < 0 ? 0 : W[b]);
      if (sum < 0.5) return;
      if (a < 0) { if (free < 0) return; a = free; B[a] = up; }
      if (b < 0) { if (free < 0) return; b = free; B[b] = dn; }
      W[a] = sum * (1 - f); W[b] = sum * f;
    });
  }
}
