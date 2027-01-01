import type { Piece } from '../../authored.ts';
import type { KitLevel } from '../../kit/assemble.ts';

const FADE = 0.2;
const MOST = 0.06;

const off = (low: number) => Math.abs(low) >= 0.003 && Math.abs(low) <= MOST;

function seat(P: Float32Array, from: number, to: number, low: number) {
  if (!off(low)) return;
  for (let v = from; v < to; v++) {
    const y = P[v * 3 + 1];
    if (y < low + FADE) P[v * 3 + 1] = y - low * (1 - Math.max(0, (y - low) / FADE));
  }
}

export function seatSoles(pieces: readonly Piece[], kit: KitLevel | null) {
  if (kit) {
    for (const s of kit.shared) {
      if (s.piece.geometry.userData.seated) continue;
      s.piece.geometry.userData.seated = true;
      const A = s.piece.geometry.attributes.position, P = A.array;
      if (!(P instanceof Float32Array) || P.length !== A.count * 3) continue;
      let sum = 0, n = 0;
      for (const [k, rs] of s.of) {
        if (!k.startsWith('shoes/')) continue;
        let low = Infinity;
        for (const r of rs) {
          const q = s.layout.ranges[r];
          for (let t = q.i; t < q.i + q.n; t++) low = Math.min(low, P[s.all[t] * 3 + 1]);
        }
        if (!Number.isFinite(low)) continue;
        for (const r of rs) { const q = s.layout.ranges[r]; seat(P, q.v, q.v + q.vn, low); }
        sum += off(low) ? low : 0; n++;
      }
      if (!n || !sum) continue;
      for (const q of s.layout.ranges) if (q.slot === 'bottom') seat(P, q.v, q.v + q.vn, sum / n);
      A.needsUpdate = true;
    }
    return;
  }
  if (pieces.every((p) => p.geometry.userData.seated)) return;
  let low = Infinity;
  for (const { geometry: g, material } of pieces) {
    if (g.userData.seated) continue;
    const A = g.attributes.position, B = g.attributes.aBones;
    if (!g.index || !B || material.alphaTest > 0 || material.transparent) continue;
    const I = g.index.array, P = A.array;
    if (!(P instanceof Float32Array) || P.length !== A.count * 3) continue;
    for (let t = 0; t < I.length; t++) {
      const v = I[t], y = P[v * 3 + 1];
      if (y < low && B.getX(v) >= 17) low = y;
    }
  }
  for (const { geometry: g } of pieces) {
    if (g.userData.seated) continue;
    g.userData.seated = true;
    const A = g.attributes.position, P = A.array;
    if (!off(low) || !(P instanceof Float32Array) || P.length !== A.count * 3) continue;
    seat(P, 0, A.count, low);
    A.needsUpdate = true;
  }
}
