import type { MeshBuf } from '../../../mesh.ts';
import type { Model } from '../../../model.ts';
import { FIN } from '../../roofwork-kit.ts';
import { STRIDE, type Fit } from '../../weathering-fit.ts';

function even(b: MeshBuf, v0: number) {
  const f = b.f;
  for (let i = v0 * 10, n = b.nv * 10; i < n; i += 10) if (!(f[i + 4] > 0.31) || f[i + 9] !== FIN.courses) return false;
  return true;
}

export function fitRoof(fit: Fit, m: Model, b: MeshBuf, v0: number, i0: number) {
  if (b.drips || !even(b, v0)) { fit.add(m, b, v0, i0, true); return; }
  const I = b.idx;
  let lo = I[i0], hi = I[i0], k = i0;
  for (; k < b.ni; k += 3) {
    const p = Math.min(I[k], I[k + 1], I[k + 2]), q = Math.max(I[k], I[k + 1], I[k + 2]);
    if (k > i0 && (p > hi || q < lo)) break;
    lo = Math.min(lo, p); hi = Math.max(hi, q);
  }
  if (lo !== v0 || k === b.ni) { fit.add(m, b, v0, i0, true); return; }
  const nv = b.nv, ni = b.ni;
  b.nv = hi + 1; b.ni = k;
  try { fit.add(m, b, v0, i0, true); } finally { b.nv = nv; b.ni = ni; }
  const from = v0 * STRIDE, end = nv * STRIDE;
  if (fit.data.length < end) { const d = new Int16Array(Math.max(end, fit.data.length * 2)); d.set(fit.data); fit.data = d; }
  const out = fit.data;
  for (let at = from + STRIDE; at < end;) { const n = Math.min(at - from, end - at); out.copyWithin(at, from, from + n); at += n; }
}
