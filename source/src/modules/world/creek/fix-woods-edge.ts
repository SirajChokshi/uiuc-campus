
import type { InfraPlan } from '../infra/plan.ts';
import type { Draw } from '../infra/types.ts';
import type { Mesh } from '../mesh.ts';
import { L } from '../surfaces.ts';
import { corner, type Corner } from './seams-creek-mesh.ts';

const GREEN = 9, EDGE = 0.6 * 128;
const BARE = Math.floor(EDGE), TURF = BARE + 1;
export const isBare = (g: number) => Math.floor(g) <= BARE;

function emit(m: Mesh, v: Corner, code: number) {
  m.pos.push(v[0], v[2], v[1]); m.nor.push(v[3], v[4], v[5]); m.uv.push(v[6], v[7]); m.col.push(v[8], v[9], v[10], code);
  return m.n - 1;
}

export function cutWoodsEdge(m: Mesh, from = 0) {
  const I = m.idx, code = (i: number) => m.col[i * 4 + 3], bare = (i: number) => isBare(m.col[i * 4 + 1]);
  const crosses = (t: number) => {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    return code(a) >> 3 === L.grass && code(a) === code(b) && code(a) === code(c) && (bare(a) !== bare(b) || bare(a) !== bare(c));
  };
  let t = from;
  while (t < I.length && !crosses(t)) t += 3;
  if (t >= I.length) return 0;
  const rest = I.slice(t), cuts = new Map<string, number[]>();
  const crossing: boolean[] = [];
  for (let k = t; k < I.length; k += 3) crossing.push(crosses(k));
  I.length = t;
  const cut = (a: number, b: number) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    let got = cuts.get(key);
    if (got) return got;
    const A = corner(m, a), B = corner(m, b), ga = Math.floor(A[GREEN]), gb = Math.floor(B[GREEN]), f = (EDGE - ga) / (gb - ga);
    const v = A.map((x, k) => x + (B[k] - x) * f);
    v[GREEN] = BARE; const lo = emit(m, v, code(a));
    v[GREEN] = TURF; got = [lo, emit(m, v, code(a))];
    cuts.set(key, got);
    return got;
  };
  let n = 0;
  for (let k = 0; k < rest.length; k += 3) {
    const q = [rest[k], rest[k + 1], rest[k + 2]];
    if (!crossing[k / 3]) { I.push(q[0], q[1], q[2]); continue; }
    n++;
    const s = q.findIndex((v, j) => bare(v) !== bare(q[(j + 1) % 3]) && bare(v) !== bare(q[(j + 2) % 3]));
    const a = q[s], b = q[(s + 1) % 3], c = q[(s + 2) % 3], one = bare(a) ? 0 : 1, two = 1 - one;
    const ab = cut(a, b), ac = cut(a, c);
    I.push(a, ab[one], ac[one], ab[two], b, c, ab[two], c, ac[two]);
  }
  return n;
}

export function keepWoodsEdges(p: InfraPlan) {
  for (const jobs of p.jobs.values()) for (const j of jobs) {
    if (j.part !== 'creek') continue;
    const d: Draw = j.draw;
    j.draw = (o) => {
      const from = o.world?.g?.idx.length ?? 0;
      d(o);
      if (o.world?.g) cutWoodsEdge(o.world.g, from);
    };
  }
}
