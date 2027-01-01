
import { inPoly, type Rect } from '../geom.ts';
import type { Buf, Mat, Mesher } from '../mesher.ts';
import type { Plan, PRoom } from '../plan.ts';

const FT2 = 0.6096;
const GRIDS: [RegExp, number, number][] = [
  [/^ceiling_tile$|acoustic_charcoal_tile/, FT2, FT2],
  [/acoustic_tegular_panel|vinyl_ceiling_tile/, FT2 * 2, FT2],
];
const BOARDS = /^floor_wood$|^lib:(var:)?(wood_plank|luxury_vinyl_plank|vinyl_plank_walnut)(:tint)?$/;

export const gridOf = (k: Mat) => { const g = GRIDS.find(([re]) => re.test(k)); return g && { u: g[1], v: g[2] }; };
export const boarded = (k: Mat) => BOARDS.test(k);

export function balance(a: number, b: number, cell: number) {
  const mid = (a + b) / 2, half = (b - a) / 2 / cell, edge = half - Math.floor(half);
  return edge >= 0.5 || edge < 0.02 ? mid : mid - cell / 2;
}

export const seat = (x: number, o: number, cell: number, n: number) => o + (Math.round((x - o) / cell - n / 2) + n / 2) * cell;

export const crosswise = (w: number, d: number) => d > w * 2;

interface Laid { o: [number, number]; turn: boolean; cell: [number, number] }

function pieces(b: Buf, plan: Plan, up: boolean, fn: (r: PRoom, verts: number[]) => void) {
  const P = b.pos, I = b.idx;
  for (let i = 0; i < I.length;) {
    let lo = I[i], hi = I[i];
    const start = i;
    for (; i < I.length; i += 3) {
      const a = Math.min(I[i], I[i + 1], I[i + 2]), c = Math.max(I[i], I[i + 1], I[i + 2]);
      if (a > hi || c < lo) break;
      lo = Math.min(lo, a); hi = Math.max(hi, c);
    }
    const p = I[start] * 3, q = I[start + 1] * 3, s = I[start + 2] * 3, ny = b.nor[p + 1];
    if (up ? ny < 0.99 : ny > -0.99) continue;
    const r = plan.rooms[plan.roomAt((P[p] + P[q] + P[s]) / 3, (P[p + 2] + P[q + 2] + P[s + 2]) / 3)];
    if (!r || r.kind === 'reserved' || r.src.home || Math.abs(P[p + 1] - (up ? 0 : r.h)) > 0.003) continue;
    if (Math.abs(b.uv[(p / 3) * 2] - P[p]) > 0.01 || Math.abs(b.uv[(p / 3) * 2 + 1] + P[p + 2]) > 0.01) continue;
    const verts: number[] = [];
    for (let v = lo; v <= hi; v++) verts.push(v);
    fn(r, verts);
  }
}

function spans(plan: Plan) {
  const top = plan.rooms.map((r) => r.i), find = (i: number): number => (top[i] === i ? i : (top[i] = find(top[i])));
  for (const r of plan.rooms) for (const d of r.doors) if (d.a >= 0 && d.b >= 0 && (d.kind === 'open' || d.w > 3)) top[find(d.a)] = find(d.b);
  const box = new Map<number, Rect>();
  for (const r of plan.rooms) {
    const k = find(r.i), o = box.get(k), B = r.inner;
    box.set(k, o ? { x0: Math.min(o.x0, B.x0), z0: Math.min(o.z0, B.z0), x1: Math.max(o.x1, B.x1), z1: Math.max(o.z1, B.z1) } : B);
  }
  return (r: PRoom) => box.get(find(r.i))!;
}

export function layOut(M: Mesher, plan: Plan) {
  const grids = new Map<number, Laid>(), span = spans(plan);
  let floors = 0, panels = 0;
  for (const [k, b] of M.bufs) {
    const g = gridOf(k);
    if (g) pieces(b, plan, false, (r, verts) => {
      const B = span(r), turn = g.u !== g.v && B.z1 - B.z0 > B.x1 - B.x0, cell: [number, number] = turn ? [g.v, g.u] : [g.u, g.v];
      const o: [number, number] = [balance(B.x0, B.x1, cell[0]), balance(B.z0, B.z1, cell[1])];
      grids.set(r.i, { o, turn, cell });
      for (const v of verts) {
        const x = b.pos[v * 3] - o[0], z = b.pos[v * 3 + 2] - o[1];
        b.uv[v * 2] = turn ? z : x; b.uv[v * 2 + 1] = turn ? x : -z;
      }
    });
    else if (boarded(k)) pieces(b, plan, true, (r, verts) => {
      const B = span(r);
      if (B !== r.inner || !crosswise(B.x1 - B.x0, B.z1 - B.z0)) return;
      floors++;
      for (const v of verts) { b.uv[v * 2] = b.pos[v * 3 + 2]; b.uv[v * 2 + 1] = b.pos[v * 3]; }
    });
  }
  const L = M.bufs.get('glow'), lit = new Map<number, [number, number, number, number][]>();
  let vents = 0;
  if (L && grids.size) {
    const taken = new Set<string>(), P = L.pos;
    for (let i = 0; i < L.idx.length; i += 3) {
      const v0 = L.idx[i];
      if (L.idx[i + 1] !== v0 + 1 || L.idx[i + 2] !== v0 + 2 || L.idx[i + 5] !== v0 + 3 || L.nor[v0 * 3 + 1] > -0.99) continue;
      const xs = [0, 1, 2, 3].map((k) => P[(v0 + k) * 3]), zs = [0, 1, 2, 3].map((k) => P[(v0 + k) * 3 + 2]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), w = x1 - x0, d = z1 - z0;
      if (Math.abs(Math.max(w, d) - 1.2) > 0.01 || Math.abs(Math.min(w, d) - 0.6) > 0.01) continue;
      i += 3;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = plan.rooms[plan.roomAt(cx, cz)], g = r && grids.get(r.i);
      if (!g || Math.abs(P[v0 * 3 + 1] - (r.h - 0.008)) > 0.003) continue;
      const alongX = g.cell[0] === g.cell[1] ? w > d : g.cell[0] > g.cell[1], hw = (alongX ? FT2 : FT2 / 2) - 0.012, hd = (alongX ? FT2 / 2 : FT2) - 0.012;
      const x = seat(cx, g.o[0], g.cell[0], Math.round((hw * 2) / g.cell[0])), z = seat(cz, g.o[1], g.cell[1], Math.round((hd * 2) / g.cell[1]));
      const key = `${r.i}:${x.toFixed(2)}:${z.toFixed(2)}`;
      if (taken.has(key) || ![[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, c]) => inPoly(r.poly, x + a * (hw + 0.05), z + c * (hd + 0.05)))) continue;
      taken.add(key); panels++;
      const l = lit.get(r.i) ?? []; l.push([x, z, hw, hd]); lit.set(r.i, l);
      for (let k = 0; k < 4; k++) { P[(v0 + k) * 3] = x + (xs[k] > cx ? hw : -hw); P[(v0 + k) * 3 + 2] = z + (zs[k] > cz ? hd : -hd); }
    }
  }
  const V = M.bufs.get('paint');
  if (V && grids.size) {
    const P = V.pos, at = (v: number, k: number) => P[v * 3 + k];
    for (let i = 0; i + 30 <= V.idx.length; i += 3) {
      const v0 = V.idx[i];
      if (V.idx[i + 5] !== v0 + 3 || V.idx[i + 29] !== v0 + 19 || V.nor[v0 * 3 + 1] > -0.99) continue;
      const w = Math.abs(at(v0 + 2, 0) - at(v0, 0)), d = Math.abs(at(v0 + 2, 2) - at(v0, 2));
      if (Math.abs(w - 0.56) > 0.005 || Math.abs(d - 0.56) > 0.005 || Math.abs(at(v0, 1) - at(v0 + 16, 1) - 0.012) > 0.001) continue;
      i += 27;
      const cx = (at(v0, 0) + at(v0 + 2, 0)) / 2, cz = (at(v0, 2) + at(v0 + 2, 2)) / 2, r = plan.rooms[plan.roomAt(cx, cz)], g = r && grids.get(r.i);
      if (!g || Math.abs(at(v0, 1) - (r.h - 0.006)) > 0.002) continue;
      const x0 = seat(cx, g.o[0], FT2, 1), z0 = seat(cz, g.o[1], FT2, 1), h = FT2 / 2;
      const free = ([a, c]: number[]) => !(lit.get(r.i) ?? []).some(([x, z, hw, hd]) => Math.abs(x - a) < hw + h && Math.abs(z - c) < hd + h)
        && [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([m, n]) => inPoly(r.poly, a + m * h, c + n * h));
      const to = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]].map(([a, c]) => [x0 + a * FT2, z0 + c * FT2]).find(free);
      if (!to) continue;
      vents++;
      for (let k = 0; k < 20; k++) { P[(v0 + k) * 3] += to[0] - cx; P[(v0 + k) * 3 + 2] += to[1] - cz; }
      const l = lit.get(r.i) ?? []; l.push([to[0], to[1], h - 0.01, h - 0.01]); lit.set(r.i, l);
    }
  }
  return { grids: grids.size, floors, panels, vents };
}
