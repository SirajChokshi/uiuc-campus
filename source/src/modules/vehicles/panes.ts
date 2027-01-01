import type * as THREE from 'three';
import { guideOf } from './drive-models/guide.ts';
import { RIG } from './mesh.ts';
import { refit } from './packed.ts';

export const PANE = { none: 0, front: 1, rear: 2, side: 3 } as const;
export const GONE = { front: 1, rear: 2, left: 4, right: 8 } as const;
export type PaneName = keyof typeof GONE;
type P3 = [number, number, number];
export interface PaneShape { corners: [P3, P3, P3, P3]; normal: P3 }

const STRIDE = 19, COL = 6, UV = 13, SURF = 9, POSE = 18, ROOF = 9;

interface Piece { verts: number[]; area: number; cx: number; cy: number; cz: number; nx: number; ny: number; nz: number; kind: number; lo: number[]; hi: number[] }

const fitted = new WeakMap<THREE.InterleavedBuffer, Partial<Record<PaneName, PaneShape>>>();

export function fitPanes(geo: THREE.BufferGeometry): Partial<Record<PaneName, PaneShape>> {
  const at = geo.attributes.position as THREE.InterleavedBufferAttribute | undefined, idx = geo.index?.array;
  if (!at?.isInterleavedBufferAttribute || at.data.stride !== STRIDE || !idx) return {};
  const known = fitted.get(at.data);
  if (known) return known;
  const b = at.data.array as Float32Array, shapes: Partial<Record<PaneName, PaneShape>> = {};
  fitted.set(at.data, shapes);
  const n = at.count;

  let up = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  const join = (i: number, j: number) => { up[find(i)] = find(j); };
  const seen = new Map<number, number>(), twin = new Int32Array(n).fill(-1);
  const used = new Uint8Array(n);
  for (let i = 0; i + 2 < idx.length; i += 3) { join(idx[i], idx[i + 1]); join(idx[i], idx[i + 2]); used[idx[i]] = used[idx[i + 1]] = used[idx[i + 2]] = 1; }
  for (let i = 0; i < n; i++) {
    if (!used[i]) continue;
    const o = i * STRIDE, key = (Math.round(b[o] * 200) + 2000) + (Math.round(b[o + 1] * 200) + 2000) * 4096 + (Math.round(b[o + 2] * 200) + 4000) * 16777216;
    const j = seen.get(key);
    if (j === undefined) seen.set(key, i); else { join(i, j); twin[i] = j; }
  }

  const extent = new Map<number, { z0: number; z1: number; x0: number; x1: number }>();
  for (let i = 0; i < n; i++) {
    if (!used[i]) continue;
    const o = i * STRIDE, r = find(i), x = b[o], z = b[o + 2], e = extent.get(r);
    if (!e) extent.set(r, { z0: z, z1: z, x0: x, x1: x });
    else { e.z0 = Math.min(e.z0, z); e.z1 = Math.max(e.z1, z); e.x0 = Math.min(e.x0, x); e.x1 = Math.max(e.x1, x); }
  }
  const cut = new Uint8Array(n);
  let any = false;
  for (let i = 0; i < n; i++) {
    const e = used[i] ? extent.get(find(i)) : undefined;
    if (!e || e.z1 - e.z0 < 1.8 || e.x0 > -0.3 || e.x1 < 0.3) continue;
    const o = i * STRIDE, x = Math.abs(b[o + 3]), y = Math.abs(b[o + 4]), z = Math.abs(b[o + 5]);
    cut[i] = x > z && x > y * 0.8 ? (b[o] < 0 ? PANE.side : ROOF + 1) : z < 0.22 ? ROOF : b[o + 2] < (e.z0 + e.z1) / 2 ? PANE.front : PANE.rear;
    any = true;
  }
  const guide = guideOf(at.data);
  if (guide?.part(b, cut)) any = true;
  if (any) {
    up = Int32Array.from({ length: n }, (_, i) => i);
    const link = (i: number, j: number) => { if (cut[i] === cut[j]) join(i, j); };
    for (let i = 0; i + 2 < idx.length; i += 3) { link(idx[i], idx[i + 1]); link(idx[i], idx[i + 2]); link(idx[i + 1], idx[i + 2]); }
    for (let i = 0; i < n; i++) if (twin[i] >= 0) link(i, twin[i]);
  }

  const pieces = new Map<number, Piece>();
  let top = -Infinity, bottom = Infinity;
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const A = idx[i] * STRIDE, B = idx[i + 1] * STRIDE, C = idx[i + 2] * STRIDE, root = find(idx[i]);
    let q = pieces.get(root);
    if (!q) pieces.set(root, (q = { verts: [], area: 0, cx: 0, cy: 0, cz: 0, nx: 0, ny: 0, nz: 0, kind: PANE.none, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }));
    const ux = b[B] - b[A], uy = b[B + 1] - b[A + 1], uz = b[B + 2] - b[A + 2], vx = b[C] - b[A], vy = b[C + 1] - b[A + 1], vz = b[C + 2] - b[A + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const a = Math.hypot(x, y, z) / 2;
    if (a < 1e-9) continue;
    if (x * q.nx + y * q.ny + z * q.nz < 0) { x = -x; y = -y; z = -z; }
    q.nx += x; q.ny += y; q.nz += z; q.area += a;
    q.cx += ((b[A] + b[B] + b[C]) / 3) * a; q.cy += ((b[A + 1] + b[B + 1] + b[C + 1]) / 3) * a; q.cz += ((b[A + 2] + b[B + 2] + b[C + 2]) / 3) * a;
  }
  let zMid = 0, zAll = 0;
  for (const q of pieces.values()) { if (q.area > 0) { q.cx /= q.area; q.cy /= q.area; q.cz /= q.area; } }
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE, q = used[i] ? pieces.get(find(i)) : undefined;
    b[o + UV] = b[o + UV + 1] = 0; b[o + COL] = PANE.none; b[o + COL + 1] = b[o + COL + 2] = 1; b[o + SURF] = b[o + SURF + 3] = 0;
    if (!q) continue;
    q.verts.push(i);
    for (let k = 0; k < 3; k++) { q.lo[k] = Math.min(q.lo[k], b[o + k]); q.hi[k] = Math.max(q.hi[k], b[o + k]); }
  }
  const all = [...pieces.values()].filter((q) => q.area > 0.03);
  const biggest = Math.max(0, ...all.map((q) => q.area));
  for (const q of all) if (q.area > biggest * 0.15) { top = Math.max(top, q.hi[1]); bottom = Math.min(bottom, q.lo[1]); zMid += q.cz * q.area; zAll += q.area; }
  zMid /= zAll || 1;

  for (const q of all) {
    const l = Math.hypot(q.nx, q.ny, q.nz) || 1;
    if (q.nx * q.cx + q.nz * (q.cz - zMid) + q.ny * 0.1 < 0) { q.nx = -q.nx; q.ny = -q.ny; q.nz = -q.nz; }
    const ax = Math.abs(q.nx) / l, ay = Math.abs(q.ny) / l, az = Math.abs(q.nz) / l;
    if ((cut[q.verts[0]] & 15) === ROOF || q.hi[1] < bottom - 0.02 || q.hi[1] < 0.85 || q.hi[1] < top - 1.6 || ay > 0.97) continue;
    if (ax > az) { if (Math.abs(q.cx) > 0.35) q.kind = PANE.side; }
    else if (q.hi[0] - q.lo[0] > 0.25) q.kind = (az > 0.45 && Math.abs(q.cz - zMid) < 0.2 ? q.nz : q.cz - zMid) < 0 ? PANE.front : PANE.rear;
  }

  const groups: Piece[][] = [];
  const overlap = (g: Piece, h: Piece) => (!guide || guide.alike(g, h)) && Math.sign(g.cx) === Math.sign(h.cx) && Math.min(g.hi[2], h.hi[2]) - Math.max(g.lo[2], h.lo[2]) > 0.5 * Math.min(g.hi[2] - g.lo[2], h.hi[2] - h.lo[2]);
  for (const kind of [PANE.front, PANE.rear]) {
    const g = all.filter((q) => q.kind === kind).sort((p, q) => q.area - p.area);
    if (!g.length) continue;
    const main = g[0];
    groups.push(g.filter((q) => Math.abs(q.cz - main.cz) < 0.8 && Math.abs(q.cy - main.cy) < 0.8));
  }
  const sides: Piece[][] = [];
  for (const q of all.filter((q) => q.kind === PANE.side).sort((p, q) => q.area - p.area)) {
    const g = sides.find((s) => overlap(s[0], q));
    if (g) g.push(q); else sides.push([q]);
  }
  guide?.gather(pieces.values(), sides);
  groups.push(...sides);
  const fixed = (g: Piece[]) => (g.some((q) => b[q.verts[0] * STRIDE + POSE] === RIG.door) ? 0 : 1);
  const doors = [-1, 1].map((sd) => {
    const mine = sides.filter((g) => Math.sign(g[0].cx) === sd), big = Math.max(0, ...mine.map((g) => g[0].area));
    const was = mine.filter((g) => g[0].area > big * (fixed(g) ? 0.3 : 0.1)).sort((g, h) => fixed(g) - fixed(h) || g[0].cz - h[0].cz)[0];
    return guide ? guide.pick(b, sides, sd, was) : was;
  });

  for (const g of groups) {
    const kind = g[0].kind, side = kind === PANE.side;
    let uy = 1, uz = 0;
    if (!side) {
      let ny = 0, nz = 0;
      for (const q of g) { ny += Math.abs(q.ny); nz += Math.abs(q.nz); }
      const l = Math.hypot(ny, nz) || 1;
      uz = (ny / l) * (kind === PANE.front ? 1 : -1); uy = nz / l;
    }
    const across = (o: number) => (side ? b[o + 2] : b[o]), high = (o: number) => b[o + 1] * uy + b[o + 2] * uz;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const q of g) for (const i of q.verts) { const o = i * STRIDE, u = across(o), v = high(o); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    for (const q of g) for (const i of q.verts) {
      const o = i * STRIDE;
      b[o + UV] = across(o) - (u0 + u1) / 2; b[o + UV + 1] = high(o) - (v0 + v1) / 2;
      b[o + COL] = kind; b[o + COL + 1] = Math.max(0.05, (u1 - u0) / 2); b[o + COL + 2] = Math.max(0.05, (v1 - v0) / 2);
    }
    const name: PaneName | null = kind === PANE.front ? 'front' : kind === PANE.rear ? 'rear' : g === doors[0] ? 'left' : g === doors[1] ? 'right' : null;
    if (!name) continue;
    const verts = g.flatMap((q) => q.verts).map((i) => i * STRIDE);
    shapes[name] = outline(b, verts, name);
  }
  refit(geo);
  return shapes;
}

export function keepPanes(geo: THREE.BufferGeometry) {
  const at = geo.attributes.position as THREE.InterleavedBufferAttribute | undefined;
  if (at?.data && !fitted.has(at.data)) fitted.set(at.data, {});
}

function outline(b: Float32Array, verts: number[], name: PaneName): PaneShape {
  const side = name === 'left' || name === 'right';
  const dir = name === 'front' || name === 'right' ? 1 : -1, hh = b[verts[0] + COL + 2];
  const ROWS = 12, lo = new Array<number>(ROWS).fill(Infinity), hi = new Array<number>(ROWS).fill(-Infinity);
  const row = (o: number) => Math.min(ROWS - 1, Math.max(0, Math.floor(((b[o + UV + 1] / hh) * 0.5 + 0.5) * ROWS)));
  const ends = [verts[0], verts[0], verts[0], verts[0]], best = [-Infinity, -Infinity, -Infinity, -Infinity];
  const hw = b[verts[0] + COL + 1];
  for (const o of verts) {
    const u = b[o + UV] / hw, v = b[o + UV + 1] / hh, k = row(o);
    lo[k] = Math.min(lo[k], u); hi[k] = Math.max(hi[k], u);
    for (let c = 0; c < 4; c++) {
      const su = (c === 1 || c === 2 ? 1 : -1) * dir, sv = c < 2 ? -1 : 1, score = u * su + v * sv;
      if (score > best[c]) { best[c] = score; ends[c] = o; }
    }
  }
  for (let k = 0; k < ROWS; k++) {
    if (hi[k] - lo[k] > 0.5) continue;
    let i = k - 1, j = k + 1;
    while (i >= 0 && !(hi[i] - lo[i] > 0.5)) i--;
    while (j < ROWS && !(hi[j] - lo[j] > 0.5)) j++;
    if (j >= ROWS && i < 0) { lo[k] = -1; hi[k] = 1; } else if (i < 0 || j >= ROWS) { const m = i < 0 ? j : i; lo[k] = lo[m]; hi[k] = hi[m]; }
    else { const t = (k - i) / (j - i); lo[k] = lo[i] + (lo[j] - lo[i]) * t; hi[k] = hi[i] + (hi[j] - hi[i]) * t; }
  }
  for (const o of verts) {
    const k = row(o), u = (b[o + UV] / hw - (lo[k] + hi[k]) / 2) / ((hi[k] - lo[k]) / 2);
    b[o + SURF] = GONE[name];
    b[o + SURF + 3] = Math.max(-1, Math.min(1, u));
  }
  const corners = ends.map((o): P3 => [b[o], b[o + 1], b[o + 2]]);
  const d1 = corners[2].map((x, i) => x - corners[0][i]), d2 = corners[3].map((x, i) => x - corners[1][i]);
  let n: P3 = [-(d1[1] * d2[2] - d1[2] * d2[1]), -(d1[2] * d2[0] - d1[0] * d2[2]), -(d1[0] * d2[1] - d1[1] * d2[0])];
  const l = Math.hypot(...n);
  n = l > 1e-6 ? (n.map((x) => x / l) as P3) : side ? [name === 'left' ? -1 : 1, 0, 0] : [0, 0, dir * -1];
  return { corners: [corners[0], corners[1], corners[2], corners[3]], normal: n };
}
