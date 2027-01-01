import { readPiece, writePiece } from './format.js';

export function splitPiece(p, most) {
  const n = p.cluster.count;
  if (p.buf.byteLength <= most * 1.5 || n < 2) return [p];
  const C = new Uint32Array(p.buf, p.cluster.off, n * 12), I = new Uint32Array(p.buf, p.index.off, p.index.count);
  for (let i = 12; i < C.length; i += 12) if (C[i + 4] < C[i - 8] + C[i - 7] || C[i + 6] < C[i - 6]) return [p];
  const parts = Math.ceil(p.buf.byteLength / most), step = p.buf.byteLength / parts;
  const cuts = [0];
  for (let c = 1; c < n; c++) {
    const at = C[c * 12 + 6] * 32 + C[c * 12 + 4] * 4;
    if (at >= step * cuts.length && C[c * 12 + 6] > C[(c - 1) * 12 + 6]) cuts.push(c);
  }
  cuts.push(n);
  const out = [], bytes = new Uint8Array(p.buf);
  for (let k = 0; k + 1 < cuts.length; k++) {
    const a = cuts[k], b = cuts[k + 1], last = b === n;
    const v0 = k ? C[a * 12 + 6] : 0, v1 = last ? p.vert.count : C[b * 12 + 6];
    const i0 = k ? C[a * 12 + 4] : 0, i1 = last ? p.index.count : C[b * 12 + 4];
    const cl = C.slice(a * 12, b * 12);
    for (let i = 0; i < cl.length; i += 12) {
      const f = cl[i + 4], e = f + cl[i + 5], base = cl[i + 6];
      if (e > i1) return [p];
      for (let j = f; j < e; j++) if (base + I[j] >= v1) return [p];
      cl[i + 4] = f - i0; cl[i + 6] = base - v0;
    }
    out.push(readPiece(writePiece({
      vert: bytes.subarray(p.vert.off + v0 * 32, p.vert.off + v1 * 32),
      index: bytes.subarray(p.index.off + i0 * 4, p.index.off + i1 * 4),
      cluster: cl,
      inst: last ? bytes.subarray(p.inst.off, p.inst.off + p.inst.bytes) : undefined,
    })));
  }
  return out;
}
