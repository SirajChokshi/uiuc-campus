import type { Bounds } from '../../../core/data.ts';
import { inside, without, type Cell } from '../cuts/shape.ts';
import type { Mesh } from '../mesh.ts';

export type Corner = number[];

export function corner(m: Mesh, i: number): Corner {
  const P = m.pos, N = m.nor, C = m.col;
  return [P[i * 3], P[i * 3 + 2], P[i * 3 + 1], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], m.uv[i * 2], m.uv[i * 2 + 1], C[i * 4], C[i * 4 + 1], C[i * 4 + 2], C[i * 4 + 3]];
}
function emit(m: Mesh, v: Corner, code: number) {
  m.pos.push(v[0], v[2], v[1]); m.nor.push(v[3], v[4], v[5]); m.uv.push(v[6], v[7]); m.col.push(v[8], v[9], v[10], code);
  return m.n - 1;
}
function fan(m: Mesh, out: number[], q: Corner[], code: number) {
  if (q.length < 3) return;
  const a = emit(m, q[0], code);
  let b = emit(m, q[1], code);
  for (let k = 2; k < q.length; k++) { const c = emit(m, q[k], code); out.push(a, b, c); b = c; }
}
const mix = (a: Corner, b: Corner): Corner => a.map((v, k) => (v + b[k]) / 2);

export function lying(m: Mesh, i: number) {
  const P = m.pos, I = m.idx, a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  return Math.abs(ny) > 0.5 * Math.hypot(nx, ny, nz);
}

export function facesIn(m: Mesh, from: number, b: Bounds, pick: (i: number) => boolean) {
  const P = m.pos, I = m.idx, out: number[] = [];
  for (let i = from; i < I.length; i += 3) {
    const p = I[i] * 3, q = I[i + 1] * 3, r = I[i + 2] * 3;
    if ((P[p] < b.minX && P[q] < b.minX && P[r] < b.minX) || (P[p] > b.maxX && P[q] > b.maxX && P[r] > b.maxX)) continue;
    if ((P[p + 2] < b.minZ && P[q + 2] < b.minZ && P[r + 2] < b.minZ) || (P[p + 2] > b.maxZ && P[q + 2] > b.maxZ && P[r + 2] > b.maxZ)) continue;
    if (pick(i)) out.push(i);
  }
  return out;
}

function replace(m: Mesh, faces: number[], make: (t: Corner[]) => Corner[][] | null) {
  if (!faces.length) return;
  const I = m.idx, rest = I.slice(faces[0]), out: number[] = [];
  let at = faces[0];
  for (const i of faces) {
    const t = [corner(m, I[i]), corner(m, I[i + 1]), corner(m, I[i + 2])], parts = make(t);
    if (!parts) continue;
    for (; at < i; at++) out.push(rest[at - faces[0]]);
    for (const q of parts) fan(m, out, q, t[0][11]);
    at = i + 3;
  }
  for (; at < faces[0] + rest.length; at++) out.push(rest[at - faces[0]]);
  I.length = faces[0];
  for (const v of out) I.push(v);
}

export function cutFaces(m: Mesh, faces: number[], cells: Cell[]) {
  replace(m, faces, (t) => { const parts = without(cells, t); return parts.length === 1 && parts[0] === t ? null : parts; });
}

export function liftFaces(m: Mesh, faces: number[], cell: Cell, step: number, lift: (v: Corner) => void) {
  const split = (a: Corner, b: Corner, c: Corner, out: Corner[][], depth: number) => {
    const l = [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1])];
    const k = l[0] >= l[1] && l[0] >= l[2] ? 0 : l[1] >= l[2] ? 1 : 2;
    if (l[k] <= step || depth > 12) { out.push([a, b, c]); return; }
    const [p, q, r] = k === 0 ? [a, b, c] : k === 1 ? [b, c, a] : [c, a, b], h = mix(p, q);
    split(p, h, r, out, depth + 1); split(h, q, r, out, depth + 1);
  };
  replace(m, faces, (t) => {
    const inn = inside(cell.planes, t);
    if (inn.length < 3) return null;
    const fine: Corner[][] = [];
    for (let k = 1; k + 1 < inn.length; k++) split(inn[0], inn[k], inn[k + 1], fine, 0);
    const done = new Map<Corner, Corner>();
    const up = (v: Corner) => { let w = done.get(v); if (!w) { w = v.slice(); lift(w); done.set(v, w); } return w; };
    return [...without([cell], t), ...fine.map((q) => q.map(up))];
  });
}
