import type { XZ } from '../../../core/data.ts';

const CELL = 8, REACH = 1.6;
const covers = (v: number, c: number) => Math.floor((v - REACH) / CELL) === c || Math.floor((v + REACH) / CELL) === c;

export function propsNear(props: readonly { at?: XZ }[]): (x: number, z: number) => boolean {
  const xs: number[] = [];
  let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
  for (const p of props) {
    if (!p.at || !Number.isFinite(p.at[0])) continue;
    const i = Math.floor(p.at[0] / CELL), j = Math.floor(p.at[1] / CELL);
    if (!Number.isFinite(j)) continue;
    xs.push(p.at[0], p.at[1]);
    if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
  }
  const n = xs.length / 2;
  if (!n) return () => false;
  const w = i1 - i0 + 3, h = j1 - j0 + 1;
  if (w * h > 2 ** 31) return sparse(props);
  const key = (i: number, j: number) => (j - j0) * w + i - i0 + 1;
  const of = new Int32Array(n), order = new Int32Array(n);
  for (let k = 0; k < n; k++) { of[k] = key(Math.floor(xs[k * 2] / CELL), Math.floor(xs[k * 2 + 1] / CELL)); order[k] = k; }
  order.sort((a, b) => of[a] - of[b]);
  const keys = new Int32Array(n), pts = new Float64Array(n * 2);
  for (let k = 0; k < n; k++) { const o = order[k]; keys[k] = of[o]; pts[k * 2] = xs[o * 2]; pts[k * 2 + 1] = xs[o * 2 + 1]; }
  return (x, z) => {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    if (!(i >= i0 - 1 && i <= i1 + 1 && j >= j0 - 1 && j <= j1 + 1)) return false;
    for (let b = Math.max(j0, j - 1); b <= Math.min(j1, j + 1); b++) {
      const c = key(i, b);
      let lo = 0, hi = n;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (keys[mid] < c - 1) lo = mid + 1; else hi = mid; }
      for (let k = lo; k < n && keys[k] <= c + 1; k++) {
        const px = pts[k * 2], pz = pts[k * 2 + 1];
        if (Math.hypot(px - x, pz - z) < REACH && covers(px, i) && covers(pz, j)) return true;
      }
    }
    return false;
  };
}

function sparse(props: readonly { at?: XZ }[]) {
  const cells = new Map<string, XZ[]>();
  for (const p of props) {
    if (!p.at || !Number.isFinite(p.at[0])) continue;
    for (const dx of [-REACH, REACH]) for (const dz of [-REACH, REACH]) {
      const k = `${Math.floor((p.at[0] + dx) / CELL)}_${Math.floor((p.at[1] + dz) / CELL)}`;
      let l = cells.get(k); if (!l) cells.set(k, (l = []));
      if (l[l.length - 1] !== p.at) l.push(p.at);
    }
  }
  return (x: number, z: number) => {
    for (const [px, pz] of cells.get(`${Math.floor(x / CELL)}_${Math.floor(z / CELL)}`) ?? []) if (Math.hypot(px - x, pz - z) < REACH) return true;
    return false;
  };
}
