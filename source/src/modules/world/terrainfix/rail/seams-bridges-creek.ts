
import { CellIndex } from '../../cuts/clip.ts';
import { without, type Cell } from '../../cuts/shape.ts';
import type { Bank, Station } from '../../infra/earthworks/bank.ts';
import { COVER, CREST, FRINGE, SCRUB } from '../../infra/earthworks/shared.ts';
import type { Kit } from '../../infra/kit.ts';
import type { Draw, Sink } from '../../infra/types.ts';
import type { Mesh } from '../../mesh.ts';
import type { Model } from '../../model.ts';
import { bbox, clamp, lerp } from '../../util.ts';

export interface Replaced { readonly any: boolean; bed(x: number, z: number): number; openings(x0: number, z0: number, x1: number, z1: number): Cell[] }
const replaced = new WeakMap<Model, Replaced>();
export const knowReplaced = (M: Model, r: Replaced) => { replaced.set(M, r); };

const GIVE = 0.4;
const STEP = 1, SKIRT = 3.4;
const HAIR = 0.01;

type Surface = (s: number, o: number, g: number) => number;

interface Yield { F: Replaced; cells: Cell[]; X: CellIndex; gives: (x: number, z: number) => boolean }

function judge(B: Bank, a: number, b: number, surface: Surface): Yield | null {
  const F = replaced.get(B.M);
  if (!F?.any) return null;
  const n = Math.max(1, Math.ceil((b - a) / STEP)), q = {} as Station, pts: [number, number][] = [];
  const foot = (q: Station) => lerp(q.foot, q.mid, q.join);
  for (let i = 0; i <= n; i++) {
    B.sect(lerp(a, b, i / n), q);
    for (const o of [CREST - 0.5, foot(q) + SKIRT]) pts.push([q.x + q.nx * o, q.z + q.nz * o]);
  }
  const box = bbox(pts), cells = F.openings(box.minX, box.minZ, box.maxX, box.maxZ);
  if (!cells.length) return null;
  const state = new Uint8Array(n + 1);
  for (let i = 0; i <= n; i++) {
    B.sect(lerp(a, b, i / n), q);
    const end = foot(q);
    for (let o = CREST; o <= end + SKIRT; o += 0.25) {
      const x = q.x + q.nx * o, z = q.z + q.nz * o, c = F.bed(x, z);
      if (Number.isNaN(c)) continue;
      if (!state[i]) state[i] = 1;
      if (o < end && surface(q.s, o, B.M.t.at(x, z)) - c > GIVE) { state[i] = 2; break; }
    }
  }
  if (!state.includes(1)) return null;
  for (let i = 0; i <= n;) {
    if (!state[i]) { i++; continue; }
    let j = i, over = 0;
    while (j <= n && state[j]) { if (state[j] === 2) over++; j++; }
    state.fill(over * 2 > j - i ? 2 : 1, i, j);
    i = j;
  }
  const line = B.st.e.line;
  const gives = (x: number, z: number) => {
    const s = line.project(x, z)[0], i = clamp(Math.round(((s - a) / (b - a)) * n), 0, n);
    for (let d = 0; d <= 3; d++) for (const k of [i - d, i + d]) if (state[k]) return state[k] === 1;
    return false;
  };
  return { F, cells, X: new CellIndex(cells), gives };
}

const corner = (m: Mesh, i: number) => [m.pos[i * 3], m.pos[i * 3 + 2], m.pos[i * 3 + 1], m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2], m.uv[i * 2], m.uv[i * 2 + 1], m.col[i * 4], m.col[i * 4 + 1], m.col[i * 4 + 2], m.col[i * 4 + 3]];
function put(m: Mesh, v: number[], alpha: number, y = v[2], n?: number[]) {
  m.pos.push(v[0], y, v[1]);
  if (n) m.nor.push(n[0], n[1], n[2]); else m.nor.push(v[3], v[4], v[5]);
  m.uv.push(v[6], v[7] + (y - v[2])); m.col.push(v[8], v[9], v[10], alpha);
  return m.n - 1;
}

function cut(m: Mesh, from: number, Y: Yield, coded: boolean, close: boolean) {
  const I = m.idx, P = m.pos, rest = I.slice(from);
  I.length = from;
  for (let i = 0; i < rest.length; i += 3) {
    const a = rest[i], b = rest[i + 1], c = rest[i + 2];
    const x0 = Math.min(P[a * 3], P[b * 3], P[c * 3]), x1 = Math.max(P[a * 3], P[b * 3], P[c * 3]), z0 = Math.min(P[a * 3 + 2], P[b * 3 + 2], P[c * 3 + 2]), z1 = Math.max(P[a * 3 + 2], P[b * 3 + 2], P[c * 3 + 2]);
    const cells = Y.X.touches(x0, z0, x1, z1) ? Y.X.near(x0, z0, x1, z1) : [];
    if (!cells.length || !Y.gives((P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3)) { I.push(a, b, c); continue; }
    const t = [corner(m, a), corner(m, b), corner(m, c)], parts = without(cells, t);
    if (parts.length === 1 && parts[0] === t) { I.push(a, b, c); continue; }
    const alpha = (v: number[]) => (coded ? t[0][11] : v[11]);
    for (const p of parts) {
      const ids = p.map((v) => put(m, v, alpha(v)));
      for (let k = 1; k + 1 < ids.length; k++) I.push(ids[0], ids[k], ids[k + 1]);
      if (!close) continue;
      const cx = p.reduce((s, v) => s + v[0], 0) / p.length, cz = p.reduce((s, v) => s + v[1], 0) / p.length;
      for (let k = 0; k < p.length; k++) {
        const u = p[k], v = p[(k + 1) % p.length], l = Math.hypot(v[0] - u[0], v[1] - u[1]);
        if (l < 0.01) continue;
        let nx = (v[1] - u[1]) / l, nz = -(v[0] - u[0]) / l;
        const mx = (u[0] + v[0]) / 2, mz = (u[1] + v[1]) / 2;
        if (nx * (mx - cx) + nz * (mz - cz) < 0) { nx = -nx; nz = -nz; }
        if (Number.isNaN(Y.F.bed(mx + nx * 0.03, mz + nz * 0.03))) continue;
        const at = (w: number[]) => { const y = Y.F.bed(lerp(w[0], mx, 0.1) + nx * 0.03, lerp(w[1], mz, 0.1) + nz * 0.03); return Number.isNaN(y) ? w[2] : y; };
        const yu = at(u), yv = at(v);
        if (Math.abs(yu - u[2]) < HAIR && Math.abs(yv - v[2]) < HAIR) continue;
        const sg = yu + yv < u[2] + v[2] ? 1 : -1, N = [nx * sg * 127, 0, nz * sg * 127];
        const q = [put(m, u, alpha(u), u[2], N), put(m, v, alpha(v), v[2], N), put(m, v, alpha(v), yv, N), put(m, u, alpha(u), yu, N)];
        const dy = yu + yv - u[2] - v[2], turn = ((v[0] - u[0]) * nz - (v[1] - u[1]) * nx) * dy * sg;
        if (turn > 0) I.push(q[0], q[1], q[2], q[0], q[2], q[3]); else I.push(q[0], q[2], q[1], q[0], q[3], q[2]);
      }
    }
  }
}

function weed(m: Mesh, from: number, Y: Yield) {
  let w = from;
  for (let i = from; i < m.n; i++) {
    const x = m.pos[i * 3], z = m.pos[i * 3 + 2];
    if (!Number.isNaN(Y.F.bed(x, z)) && Y.gives(x, z)) continue;
    if (w !== i) {
      for (let k = 0; k < 3; k++) { m.pos[w * 3 + k] = m.pos[i * 3 + k]; m.nor[w * 3 + k] = m.nor[i * 3 + k]; }
      for (let k = 0; k < 2; k++) m.uv[w * 2 + k] = m.uv[i * 2 + k];
      for (let k = 0; k < 4; k++) m.col[w * 4 + k] = m.col[i * 4 + k];
    }
    w++;
  }
  m.pos.length = m.nor.length = w * 3; m.uv.length = w * 2; m.col.length = w * 4;
  if (!w) m.idx.length = 0;
}

export function besideCreek(B: Bank, a: number, b: number, surface: Surface, draw: Draw): Draw {
  let Y: Yield | null | undefined;
  return (o) => {
    if (Y === undefined) Y = judge(B, a, b, surface);
    if (!Y) return draw(o);
    const J = Y, g = o.world.g, g0 = g.idx.length, marks = new Map<string, number>();
    const s: Sink = {
      ...o,
      own(name) { const k = o.own(name); if (!marks.has(name)) marks.set(name, name === SCRUB ? k.n : k.idx.length); return k; },
      put(name, x, y, z, ...rest) { if (Number.isNaN(J.F.bed(x, z)) || !J.gives(x, z)) o.put(name, x, y, z, ...rest); },
    };
    draw(s);
    cut(g, g0, J, true, true);
    for (const [name, from] of marks) {
      const k: Kit = o.own(name);
      if (name === COVER) cut(k, from, J, false, true);
      else if (name === FRINGE) cut(k, from, J, false, false);
      else if (name === SCRUB) weed(k, from, J);
    }
  };
}

export function solidBesideCreek(B: Bank, a: number, b: number, surface: Surface, make: () => { pos: number[]; idx: number[] }) {
  return () => {
    const m = make(), Y = judge(B, a, b, surface);
    if (!Y) return m;
    const pos = m.pos.slice(), idx: number[] = [], v = (i: number) => [m.pos[i * 3], m.pos[i * 3 + 2], m.pos[i * 3 + 1]];
    for (let i = 0; i < m.idx.length; i += 3) {
      const t = [v(m.idx[i]), v(m.idx[i + 1]), v(m.idx[i + 2])];
      const parts = Y.gives((t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3) ? without(Y.cells, t) : [t];
      if (parts.length === 1 && parts[0] === t) { idx.push(m.idx[i], m.idx[i + 1], m.idx[i + 2]); continue; }
      for (const p of parts) {
        const n = pos.length / 3;
        for (const q of p) pos.push(q[0], q[2], q[1]);
        for (let k = 1; k + 1 < p.length; k++) idx.push(n, n + k, n + k + 1);
      }
    }
    return { pos, idx };
  };
}
