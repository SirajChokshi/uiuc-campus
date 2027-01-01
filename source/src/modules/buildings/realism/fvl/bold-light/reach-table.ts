import { WHOLE, type Region } from './reach.ts';

export const MOST = 256, SLABS = 64;
export const MARGIN = 3, BEHIND = 0.6;

const SLAB0 = 1, HOST0 = SLAB0 + SLABS / 2;
export const ROWS = HOST0 + MOST * 2;
export const AT = { slab: SLAB0, host: HOST0 };
export const PLAIN = 16;

export const table = new Float32Array(ROWS * 4);
export const rows: { fromArray(a: Float32Array, o: number): unknown }[] = [];
const sync = () => rows.forEach((r, i) => r.fromArray(table, i * 4));

const span = (r: Region, along: 'x' | 'z'): [number, number] => {
  const c = along === 'x' ? r.cx : r.cz, e = Math.abs(along === 'x' ? r.ux : r.uz) * r.hl + Math.abs(along === 'x' ? r.uz : r.ux) * r.hw + MARGIN;
  return [c - e, c + e];
};

let laid: Region[] = [];

export function fillTable(list: readonly Region[]): boolean {
  table.fill(0);
  laid = [];
  const ok = list.length <= MOST;
  if (ok && list.length) lay(list);
  sync();
  return ok;
}

function lay(list: readonly Region[]) {
  const ext = (k: 'x' | 'z') => [Math.min(...list.map((r) => span(r, k)[0])), Math.max(...list.map((r) => span(r, k)[1]))];
  const X = ext('x'), Z = ext('z'), along = X[1] - X[0] >= Z[1] - Z[0] ? 'x' : 'z', [lo, hi] = along === 'x' ? X : Z;
  const k = SLABS / Math.max(hi - lo, 1), slab = (v: number) => Math.min(SLABS - 1, Math.max(0, Math.floor((v - lo) * k)));
  laid = [...list].sort((p, q) => span(p, along)[0] - span(q, along)[0]);
  laid.forEach((r, i) => {
    const [a, b] = span(r, along);
    for (let s = slab(a); s <= slab(b); s++) {
      const o = SLAB0 * 4 + s * 2;
      if (!table[o + 1]) table[o] = i;
      table[o + 1] = i + 1;
    }
    table.set([r.cx, r.cz, r.ux, r.uz, r.hl, r.hw, r.top, r.sides | (r.plain ? PLAIN : 0)], (HOST0 + i * 2) * 4);
  });
  table.set([lo, k, along === 'x' ? 1 : 0, along === 'x' ? 0 : 1]);
}

export function regionAt(x: number, z: number): Region | undefined {
  const s = Math.min(SLABS - 1, Math.max(0, Math.floor((x * table[2] + z * table[3] - table[0]) * table[1])));
  let best = -MARGIN, found: Region | undefined;
  for (let j = table[SLAB0 * 4 + s * 2]; j < table[SLAB0 * 4 + s * 2 + 1]; j++) {
    const o = (HOST0 + j * 2) * 4, dx = x - table[o], dz = z - table[o + 1];
    const d = Math.min(table[o + 4] - Math.abs(dx * table[o + 2] + dz * table[o + 3]), table[o + 5] - Math.abs(dz * table[o + 2] - dx * table[o + 3]));
    if (d > best) { best = d; found = laid[j]; }
  }
  return found;
}

export const topAt = (x: number, z: number) => regionAt(x, z)?.top ?? WHOLE;
