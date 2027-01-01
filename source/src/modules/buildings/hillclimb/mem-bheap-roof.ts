import type { P3 } from '../mesh.ts';
import type { RoofPlan } from '../roof.ts';
import type { SkelEdge } from '../skeleton.ts';



export type Rise = (t: number) => number;
export interface Piece { pts: P3[]; e: SkelEdge }

export const level = (y: number) => () => y;
export const deckLevel = (plan: RoofPlan) => () => plan.flatY;

export const evenRise = (capT: number, slope: number): Rise => (t) => Math.min(t, capT) * slope;
export const mansardRise = (knee: number, low: number, capT: number, H: number): Rise =>
  (t) => (t <= knee ? (t / knee) * low : low + ((Math.min(t, capT) - knee) / (capT - knee || 1)) * (H - low));
export const gambrelRise = (knee: number, Y0: number, capT: number, K: number): Rise =>
  (t) => (t <= knee ? (t / knee) * Y0 : Y0 + (Math.min(t, capT) - knee) * K);

export function inside(f: P3[], x: number, z: number) {
  let pos = false, neg = false;
  for (let i = 0; i < f.length; i++) {
    const a = f[i], b = f[(i + 1) % f.length], c = (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]);
    if (c > 1e-6) pos = true; else if (c < -1e-6) neg = true;
    if (pos && neg) return false;
  }
  return true;
}

export function piecesHeight(plan: RoofPlan, pieces: Piece[], eave: number, yOf: Rise) {
  const n = pieces.length, pts: P3[][] = new Array(n), f: number[] = new Array(n * 8).fill(0.5);
  for (let i = 0, k = 0; i < n; i++, k += 8) {
    const e = pieces[i].e;
    pts[i] = pieces[i].pts;
    f[k + 4] = e.nx; f[k + 5] = e.nz; f[k + 6] = e.c; f[k + 7] = e.w;
  }
  let bound = false;
  return (x: number, z: number) => {
    if (!bound) { bound = true; boundPieces(pts, f); }
    for (let i = 0, k = 0; i < n; i++, k += 8) {
      if (x < f[k] || x > f[k + 2] || z < f[k + 1] || z > f[k + 3]) continue;
      if (inside(pts[i], x, z)) return eave + yOf((f[k + 4] * x + f[k + 5] * z - f[k + 6]) / f[k + 7]);
    }
    return plan.flat.length ? plan.flatY : eave;
  };
}

function boundPieces(pts: P3[][], f: number[]) {
  for (let i = 0, k = 0; i < pts.length; i++, k += 8) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const v of pts[i]) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); z0 = Math.min(z0, v[2]); z1 = Math.max(z1, v[2]); }
    f[k] = x0 - 0.01; f[k + 1] = z0 - 0.01; f[k + 2] = x1 + 0.01; f[k + 3] = z1 + 0.01;
  }
}

const tight = <T>(l: T[]): T[] => (l.length ? l.slice() : l);
export function tighten(R: RoofPlan): RoofPlan {
  R.faces = tight(R.faces); R.walls = tight(R.walls); R.ridges = tight(R.ridges); R.eaves = tight(R.eaves);
  return R;
}

export function letGo(...scratch: unknown[][]) { for (const l of scratch) l.length = 0; }
