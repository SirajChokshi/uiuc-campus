
import type { Columns } from './ground-codec.ts';
import { BENT, KEEP, SIZE, SPLIT, type FixPart } from './ground-fix.ts';
import { LANE } from './ground-lanes.ts';
import { TABLES } from './ground-tables.ts';
import { AR, CO, JU, ST } from './ground-vector.ts';

type Cols = [string, number][];
export const VECTOR_COLS: Cols = [['st', ST.n], ['stN', 0], ['stXY', 2], ['runN', 0], ['run', 2], ['ju', JU.n], ['juN', 0], ['juXY', 2], ['co', CO.n], ['coN', 0], ['coXY', 2], ['ar', AR.n], ['arO', 1], ['arR', 0], ['arN', 0], ['arXY', 2]];
export const TABLE_COLS: Cols = [
  ...Object.entries(TABLES).flatMap(([k, T]): Cols => [[`${k}.xz`, 2], [`${k}.f`, T.f.length], [`${k}.s`, T.s]]),
  ['name.n', 0], ['name.xz', 2], ['name.f', 2], ['way.n', 0], ['way.xz', 2], ['way.f', 4], ['way.y', 1], ['junc.n', 0], ['junc.xz', 2], ['junc.f', 0], ['lanes', LANE],
];

const EMPTY = new Int32Array(0);
function cat(parts: Columns[], name: string) {
  let n = 0;
  for (const p of parts) n += p.cols[name]?.length ?? 0;
  const out = new Int32Array(n);
  n = 0;
  for (const p of parts) { const v = p.cols[name] ?? EMPTY; out.set(v, n); n += v.length; }
  return out;
}
function namer(first: string[] = []) {
  const list = [...first], ids = new Map(list.map((k, i) => [k, i]));
  return { list, id: (k: string) => { let i = ids.get(k); if (i === undefined) ids.set(k, (i = list.push(k) - 1)); return i; } };
}

export interface Joined { all: Columns; fix: FixPart[]; wet: FixPart[]; sunk: FixPart[] }

export function join(all: Columns, parts: Columns[]): Joined {
  const keys = namer(all.head.keys as string[]), names = namer(), fix: FixPart[] = [], wet: FixPart[] = [], sunk: FixPart[] = [];
  let runs = 0;
  for (const { head, cols: c } of parts) {
    const K = ((head.keys as string[]) ?? []).map(keys.id), N = ((head.names as string[]) ?? []).map(names.id);
    const each = (name: string, w: number, f: (v: Int32Array, o: number) => void) => { const v = c[name] ?? EMPTY; for (let o = 0; o < v.length; o += w) f(v, o); };
    const run = (v: Int32Array, o: number) => { if (v[o] >= 0) v[o] += runs; };
    each('st', ST.n, (v, o) => { v[o + ST.key] = K[v[o + ST.key]]; for (let i = ST.prof; i <= ST.gap1; i++) run(v, o + i); });
    each('co', CO.n, (v, o) => run(v, o + CO.cut));
    each('ju', JU.n, (v, o) => { v[o] = K[v[o]]; });
    each('ar', AR.n, (v, o) => { v[o] = K[v[o]]; });
    runs += c.runN?.length ?? 0;
    for (const [k, T] of Object.entries(TABLES)) if (T.s) each(`${k}.s`, 1, (v, o) => { v[o] = N[v[o]]; });
    each('name.f', 2, (v, o) => { v[o] = N[v[o]]; });
    if (c.fix?.length) {
      const v = c.fixNodes, re = (k: number) => (k === KEEP ? k : (k & 192) | K[k & 63]);
      for (let i = 0; i < v.length;) {
        const kind = v[i] >> 8;
        v[i] = (kind << 8) | re(v[i] & 255);
        if (kind === SPLIT || kind === BENT) v[i + 3] = re(v[i + 3]);
        i += SIZE[kind];
      }
      fix.push({ cells: c.fix, shape: c.fixShape, nodes: v });
    }
    if (c.sunk?.length) sunk.push({ cells: c.sunk, shape: new Int32Array(c.sunk.length).fill(1), nodes: c.sunkNodes });
    if (c.wet?.length) wet.push({ cells: c.wet, shape: new Int32Array(c.wet.length).fill(2), nodes: c.wetNodes });
  }
  const cols = { ...all.cols };
  for (const [k] of [...VECTOR_COLS, ...TABLE_COLS]) cols[k] = cat(parts, k);
  return { all: { head: { ...all.head, keys: keys.list, names: names.list }, cols }, fix, wet, sunk };
}
