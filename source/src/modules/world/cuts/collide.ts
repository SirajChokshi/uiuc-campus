import type { TerrainGrid } from '../../../core/data.ts';
import { GROUP, RAPIER, type Physics } from '../../../core/physics.ts';
import type { Built, Soup } from './build.ts';
import type { Cuts } from './plan.ts';
import { THIN, overlap, without, type Cell } from './shape.ts';

function emit(p: number[][], v: number[], idx: number[]) {
  const o = v.length / 3, f = p.map((q) => [Math.fround(q[0]), Math.fround(q[2]), Math.fround(q[1])]);
  for (const q of f) v.push(q[0], q[1], q[2]);
  const a = f[0], d = (s: number[], t: number[]) => Math.hypot(s[0] - t[0], s[1] - t[1], s[2] - t[2]);
  for (let j = 1; j + 1 < f.length; j++) {
    const b = f[j], c = f[j + 1], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    const twice = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
    if (twice > THIN / 2 * Math.max(d(a, b), d(b, c), d(c, a))) idx.push(o, o + j, o + j + 1);
  }
}

export function patchFor(t: TerrainGrid, C: Cuts) {
  const cells = new Map<number, Cell[]>();
  const ci = (v: number, o: number, n: number) => Math.min(n - 2, Math.max(0, Math.floor((v - o) / t.cell)));
  for (const cell of C.openings(t.minX, t.minZ, t.minX + (t.cols - 1) * t.cell, t.minZ + (t.rows - 1) * t.cell)) {
    const { b } = cell;
    for (let r = ci(b.minZ, t.minZ, t.rows); r <= ci(b.maxZ, t.minZ, t.rows); r++) for (let c = ci(b.minX, t.minX, t.cols); c <= ci(b.maxX, t.minX, t.cols); c++) {
      const k = r * t.cols + c, l = cells.get(k);
      if (l) l.push(cell); else cells.set(k, [cell]);
    }
  }
  const low = new Map<number, number>(), v: number[] = [], idx: number[] = [];
  for (const [k, list] of cells) {
    const r = Math.floor(k / t.cols), c = k % t.cols, x = t.minX + c * t.cell, z = t.minZ + r * t.cell, s = t.cell;
    const P = (dc: number, dr: number) => [x + dc * s, z + dr * s, t.heights[k + dr * t.cols + dc]];
    const depth = Math.min(...list.flatMap((q) => [q.y0, q.y1])) - 2;
    for (const n of [k, k + 1, k + t.cols, k + t.cols + 1]) low.set(n, Math.min(low.get(n) ?? Infinity, depth, t.heights[n]));
    for (const tri of [[P(0, 0), P(0, 1), P(1, 0)], [P(1, 0), P(0, 1), P(1, 1)]]) {
      for (const p of without(list, tri)) emit(p, v, idx);
    }
  }
  const done = new Set(cells.keys());
  for (const n of low.keys()) for (const k of [n - t.cols - 1, n - t.cols, n - 1, n]) {
    const r = Math.floor(k / t.cols), c = k % t.cols;
    if (k < 0 || done.has(k) || r >= t.rows - 1 || c >= t.cols - 1 || Math.abs(c - (n % t.cols)) > 1) continue;
    done.add(k);
    const o = v.length / 3;
    for (const [dc, dr] of [[0, 0], [0, 1], [1, 0], [1, 1]]) v.push(t.minX + (c + dc) * t.cell, t.heights[k + dr * t.cols + dc], t.minZ + (r + dr) * t.cell);
    idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
  }
  return { low, soup: { pos: new Float32Array(v), idx: new Uint32Array(idx) } };
}

const solid = (ph: Physics, s: Soup, kind: string, id: string | undefined, group: number) => (s.idx.length ? ph.addTrimesh(s.pos, s.idx, { kind, id }, group) : undefined);

export function openGround(ph: Physics, t: TerrainGrid, C: Cuts) {
  const { low, soup } = patchFor(t, C);
  if (!low.size) return;
  const h = new Float32Array(t.cols * t.rows);
  for (let c = 0; c < t.cols; c++) for (let r = 0; r < t.rows; r++) h[c * t.rows + r] = t.heights[r * t.cols + c];
  for (const [n, y] of low) h[(n % t.cols) * t.rows + Math.floor(n / t.cols)] = y;
  ph.ground.setShape(new RAPIER.Heightfield(t.rows - 1, t.cols - 1, h, { x: (t.cols - 1) * t.cell, y: 1, z: (t.rows - 1) * t.cell }));
  solid(ph, soup, 'ground', undefined, GROUP.ground);
}

export function collideGroup(ph: Physics, b: Built, id: string) {
  solid(ph, b.floor, 'ground', id, GROUP.ground);
  solid(ph, b.walls, 'wall', id, GROUP.static);
}

export function trimGround(C: Cuts, cx: number, cz: number, r: number, v: number[], i: number[]) {
  const cuts = C.openings(cx - r, cz - r, cx + r, cz + r);
  if (!cuts.length || !i.length) return undefined;
  const pos = v.slice(), idx: number[] = [];
  for (let k = 0; k < i.length; k += 3) {
    const tri = [i[k], i[k + 1], i[k + 2]].map((q) => [v[q * 3], v[q * 3 + 2], v[q * 3 + 1]]);
    const box = { minX: Math.min(tri[0][0], tri[1][0], tri[2][0]), maxX: Math.max(tri[0][0], tri[1][0], tri[2][0]), minZ: Math.min(tri[0][1], tri[1][1], tri[2][1]), maxZ: Math.max(tri[0][1], tri[1][1], tri[2][1]) };
    const near = cuts.filter((c) => overlap(c.b, box));
    const parts = near.length ? without(near, tri) : [tri];
    if (parts.length === 1 && parts[0] === tri) { idx.push(i[k], i[k + 1], i[k + 2]); continue; }
    for (const p of parts) emit(p, pos, idx);
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}
