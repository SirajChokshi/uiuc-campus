import { vehicleGeometry } from '../../../mesh.ts';
import type { Part } from '../../../model.ts';
import { LID } from '../code.ts';
import type { Mesh } from '../survey.ts';

const S = 19;
let kept = new Int32Array(0);
function table(n: number) { if (kept.length < n) kept = new Int32Array(n); return kept; }

export function copyOf({ b, I, part }: Mesh, lists: number[][], hy: number, hz: number): Part {
  let total = 0;
  for (const l of lists) total += l.length * 3;
  const K = table(b.length / S), from = new Int32Array(total), idx = new Uint32Array(total);
  let n = 0, c = 0;
  for (const l of lists) for (let i = 0; i < l.length; i++) {
    const t = l[i];
    for (let j = 0; j < 3; j++) {
      const v = I[t + j];
      if (K[v] === 0) { from[n++] = v; K[v] = n; }
      idx[c++] = K[v] - 1;
    }
  }
  const buf = new Float32Array(n * S);
  for (let i = 0, w = 0; i < n; i++, w += S) {
    const v = from[i], o = v * S;
    K[v] = 0;
    buf[w] = b[o] + b[o + 3] * 0.006; buf[w + 1] = b[o + 1] + b[o + 4] * 0.006; buf[w + 2] = b[o + 2] + b[o + 5] * 0.006;
    for (let q = 3; q < 15; q++) buf[w + q] = b[o + q];
    buf[w + 15] = hy; buf[w + 16] = LID; buf[w + 17] = hz;
  }
  return { geo: vehicleGeometry(buf, n > 65535 ? idx : new Uint16Array(idx)), skin: part.skin };
}

export function hingeOf({ b, I }: Mesh, tris: number[], inner: number, acc: Float64Array) {
  const K = table(b.length / S);
  let hy = acc[0], hn = acc[1];
  for (let i = 0; i < tris.length; i++) {
    const t = tris[i];
    for (let j = 0; j < 3; j++) {
      const v = I[t + j], o = v * S;
      if (K[v] !== 0 || !(Math.abs(b[o + 2] - inner) < 0.1)) continue;
      K[v] = 1; hy += b[o + 1]; hn++;
    }
  }
  if (hn > acc[1]) for (let i = 0; i < tris.length; i++) { const t = tris[i]; K[I[t]] = 0; K[I[t + 1]] = 0; K[I[t + 2]] = 0; }
  acc[0] = hy; acc[1] = hn;
}
