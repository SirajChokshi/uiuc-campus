
import * as THREE from 'three/webgpu';
import { SQUEEZE, STRETCH } from './walkin-dh-polish.ts';

interface Frame { x: number; y: number; z: number; nx: number; nz: number }
interface Hung { f: Frame; s0: number; s1: number; y0: number; y1: number; leaves: readonly { s0: number; s1: number; side: number }[] }

export interface Span { x: number; z: number; width: number; foot: number; head: number }

export interface Refit { k: number; shift: number[]; y0: number; dy: number; h: number }

const spans = new WeakMap<object, Span>();
export const hangIn = (F: object, s: Span | null) => { if (s) spans.set(F, s); else spans.delete(F); };

const hinge = (L: Hung['leaves'][number]) => (L.side < 0 ? L.s0 : L.s1);

export function refitOf(F: Hung, seat: { dy: number; k: number } | null): Refit | null {
  const S = spans.get(F);
  if (!S) return null;
  const f = F.f, c1 = (S.z - f.z) * f.nx - (S.x - f.x) * f.nz, c0 = (F.s0 + F.s1) / 2, was = Math.max(0.3, F.s1 - F.s0);
  let k = Math.max(1 - (STRETCH - 1), Math.min(STRETCH, S.width / was));
  if (Math.abs(k - 1) < 0.03) k = 1;
  const shift = F.leaves.map((L) => c1 + ((hinge(L) - c0) * S.width) / was - hinge(L));
  const y0 = Math.min(F.y0, 0), tall = F.y1 - y0;
  const dy = seat?.dy ?? 0;
  let h = seat?.k ?? 1;
  const foot = S.foot - f.y, want = (S.head - S.foot) / tall;
  if (!seat?.dy && Math.abs(foot - y0) < 0.15 && Math.abs(want - 1) > 0.03) h = Math.max(SQUEEZE, Math.min(STRETCH, want));
  if (k === 1 && h === (seat?.k ?? 1) && shift.every((v) => Math.abs(v) < 0.03)) return null;
  return { k, shift, y0, dy, h };
}

export const hingeAt = (F: Hung, R: Refit, l: number) => hinge(F.leaves[l]) + R.shift[l];

const A = new THREE.Matrix4(), B = new THREE.Matrix4();
export function before(F: Hung, R: Refit, l: number, out: THREE.Matrix4) {
  const f = F.f, ux = -f.nz, uz = f.nx, k = R.k - 1, at = hinge(F.leaves[l]);
  const shift = at + R.shift[l] - at * R.k, y = f.y + R.y0;
  out.set(1 + k * ux * ux, 0, k * ux * uz, 0, 0, R.h, 0, 0, k * ux * uz, 0, 1 + k * uz * uz, 0, 0, 0, 0, 1);
  return out.premultiply(A.makeTranslation(f.x + ux * shift, y + R.dy - y * R.h, f.z + uz * shift)).multiply(B.makeTranslation(-f.x, 0, -f.z));
}
