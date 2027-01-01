import type { Bounds } from '../../../core/data.ts';
import { cellOf, inCell, overlap, type Cell } from '../cuts/shape.ts';
import { COVER } from '../infra/earthworks/shared.ts';
import type { Kit } from '../infra/kit.ts';
import { SHARED } from '../infra/layers.ts';
import type { Draw, Sink } from '../infra/types.ts';
import { PATH_Y, ROAD_Y, type Street } from '../layout.ts';
import { tintBytes, type Mesh } from '../mesh.ts';
import type { Model } from '../model.ts';
import { pathKind } from '../realism/trails-paths.ts';
import { L } from '../surfaces.ts';
import { Grid, area, bbox, clamp, dist, inRing, lerp, segDist, smooth } from '../util.ts';
import type { Creek } from './build.ts';
import { soft } from './course.ts';
import type { Field } from './field.ts';
import type { Greenery } from './greenery.ts';
import { cutFaces, facesIn, liftFaces, lying, type Corner } from './seams-creek-mesh.ts';
import type { XZ } from './types.ts';
import type { Channel } from './water.ts';

const layerOf = (id: string) => SHARED.findIndex((l) => l.id === id);
const EARTH = layerOf('earth'), TURF = layerOf('turf'), BALLAST = layerOf('ballast');
const SOFT_GROUND = new Set<number>([L.grass, L.dirt, L.mulch]);
const codeOf = (m: Mesh, i: number) => m.col[m.idx[i] * 4 + 3] >> 3;
const heightOf = (m: Mesh, i: number) => (m.pos[m.idx[i] * 3 + 1] + m.pos[m.idx[i + 1] * 3 + 1] + m.pos[m.idx[i + 2] * 3 + 1]) / 3;
const grow = (b: Bounds, d: number): Bounds => ({ minX: b.minX - d, minZ: b.minZ - d, maxX: b.maxX + d, maxZ: b.maxZ + d });
const union = (cells: Cell[]): Bounds => bbox(cells.flatMap((c): XZ[] => [[c.b.minX, c.b.minZ], [c.b.maxX, c.b.maxZ]]));

 
const OVER = 0.4, UNDER = 0.15;
const TUCK = 0.04;

export function waysOver(M: Model, F: Field): Cell[] {
  const cells: Cell[] = [], seen = new Set<Street>();
  for (const p of F.patches) {
    if (p.spec.cutPaths) continue;
    for (const { st } of M.L.cover.box(p.b.minX, p.b.minZ, p.b.maxX, p.b.maxZ)) {
      const e = st.e;
      if (seen.has(st) || st.prof || e.hidden || e.bridge || e.cls === 'rail' || e.hw < 0.4) continue;
      seen.add(st);
      if (e.cls === 'walk' && (/soft|deck/.test(pathKind(st) ?? '') || M.terraces?.on(st))) continue;
      const lift = e.cls === 'drive' ? ROAD_Y : PATH_Y, w = e.hw - TUCK;
      const level = (s: number) => {
        for (const u of [-0.8, 0, 0.8]) {
          const [x, z] = e.line.pt(s, u * e.hw), q = F.patchAt(x, z);
          if (!q || q.spec.cutPaths) continue;
          const d = q.at(x, z) - (M.t.at(x, z) + lift);
          if (d > -UNDER && d < OVER) return true;
        }
        return false;
      };
      for (const [a, b] of e.cls === 'drive' ? [[0, e.line.len]] : st.vis ?? []) {
        const n = Math.max(1, Math.ceil((b - a) / 1));
        for (let i = 0; i < n; i++) {
          const s0 = lerp(a, b, i / n), s1 = lerp(a, b, (i + 1) / n);
          if (!level((s0 + s1) / 2)) continue;
          const A = e.line.pt(s0), B = e.line.pt(s1), l = dist(A, B);
          if (l < 0.05) continue;
          const nx = (-(B[1] - A[1]) / l) * w, nz = ((B[0] - A[0]) / l) * w, ex = ((B[0] - A[0]) / l) * 0.05, ez = ((B[1] - A[1]) / l) * 0.05;
          cells.push(cellOf([[A[0] - ex - nx, A[1] - ez - nz], [B[0] + ex - nx, B[1] + ez - nz], [B[0] + ex + nx, B[1] + ez + nz], [A[0] - ex + nx, A[1] - ez + nz]], M.t.at(...A) + lift));
        }
      }
    }
  }
  return cells;
}

function clearWays(m: Mesh, from: number, cells: Cell[], b: Bounds, isSoft: (i: number) => boolean) {
  const faces = facesIn(m, from, b, (i) => isSoft(i) && lying(m, i));
  if (!faces.length) return;
  const I = m.idx, P = m.pos;
  const hit = faces.filter((i) => {
    const y = heightOf(m, i), xs = [0, 1, 2].map((k) => P[I[i + k] * 3]), zs = [0, 1, 2].map((k) => P[I[i + k] * 3 + 2]);
    const t = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
    return cells.some((c) => overlap(c.b, t) && Math.abs(c.y0 - y) < 1);
  });
  cutFaces(m, hit, cells);
}

 
const NEAR = 14;
const OPEN = 0.1, MOST = 0.8;
const STEP = 0.5, RISE = 0.1, REACH = 5;

interface Water { c: Channel; b: Bounds }
interface Shore { x: number; z: number; nx: number; nz: number; level: number; ext: number; w: number; reach: number }

function levelAt(c: Channel, x: number, z: number) {
  let best = Infinity, y = c.course[0].level;
  for (let i = 0; i + 1 < c.course.length; i++) {
    const a = c.course[i], b = c.course[i + 1], ex = b.at[0] - a.at[0], ez = b.at[1] - a.at[1];
    const t = clamp(((x - a.at[0]) * ex + (z - a.at[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1), d = Math.hypot(x - a.at[0] - ex * t, z - a.at[1] - ez * t);
    if (d < best) { best = d; y = lerp(a.level, b.level, t); }
  }
  return y;
}
const inBox = (b: Bounds, x: number, z: number) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;

export class Bank {
  cell: Cell; grid: Grid<Shore>; pos: number[] = []; idx: number[] = [];
  readonly at: XZ; readonly length: number;
  private wet: (x: number, z: number) => boolean;
  constructor(list: Shore[], wet: (x: number, z: number) => boolean, bed: (x: number, z: number) => number) {
    this.wet = wet; this.grid = new Grid<Shore>(4);
    for (const s of list) this.grid.add(s, s.x - REACH, s.z - REACH, s.x + REACH, s.z + REACH);
    const b = grow(bbox(list.map((s): XZ => [s.x, s.z])), REACH), m = list[list.length >> 1];
    this.cell = cellOf([[b.minX, b.minZ], [b.maxX, b.minZ], [b.maxX, b.maxZ], [b.minX, b.maxZ]], m.level);
    this.at = [m.x, m.z]; this.length = list.filter((s) => s.w >= 1).length * STEP;
    const G = STEP / 2, n = Math.ceil((b.maxX - b.minX) / G), k = Math.ceil((b.maxZ - b.minZ) / G), up = new Uint8Array((n + 1) * (k + 1));
    for (let j = 0; j <= k; j++) for (let i = 0; i <= n; i++) {
      const x = b.minX + i * G, z = b.minZ + j * G, y = bed(x, z), h = this.height(x, z, y);
      up[j * (n + 1) + i] = h > y + 0.005 ? 1 : 0;
      this.pos.push(x, h, z);
    }
    for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, c = a + n + 1;
      if (up[a] || up[a + 1] || up[c] || up[c + 1]) this.idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  height(x: number, z: number, y: number) {
    let best = y;
    for (const s of this.grid.at(x, z)) {
      const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz);
      if (d > s.reach || dx * s.nx + dz * s.nz < -0.6) continue;
      const crest = s.ext + 0.3, top = d < crest ? lerp(s.level - 0.2, s.level + RISE, d / crest) : s.level + RISE + (d - crest) * 0.06;
      const h = lerp(y, Math.max(y, top), s.w * (1 - smooth(s.reach * 0.5, s.reach, d)));
      if (h > best) best = h;
    }
    return best > y && this.wet(x, z) ? y : best;
  }
}

export function banksAt(M: Model, F: Field, built: Creek[], channels: Channel[]): Bank[] {
  const seams = F.list.filter((B) => B.open[1]).map((B) => B.secs[B.secs.length - 1].st);
  const waters: Water[] = channels.filter((c) => (c.mode ?? 'water') === 'water' && c.outline?.[0]?.length > 2 && c.course?.length > 1).map((c) => ({ c, b: bbox(c.outline[0]) }));
  const wet = (x: number, z: number) => waters.some((w) => inBox(w.b, x, z) && inRing(w.c.outline[0], x, z) && !w.c.outline.slice(1).some((r) => inRing(r, x, z)));
  const bed = (x: number, z: number) => { const y = F.bed(x, z); return y === y ? y : M.t.at(x, z); };
  const nearSeam = (x: number, z: number) => seams.some((s) => Math.hypot(s.x - x, s.z - z) < NEAR);
  const decks = built.flatMap((c) => c.bridges.filter((b) => !b.removed));
  const bridged = (x: number, z: number) => decks.some((b) => {
    const [mx, , mz] = b.at(b.len / 2);
    if (Math.hypot(mx - x, mz - z) > b.len / 2 + 12) return false;
    for (let t = 0; t <= b.len; t += 1) { const [px, , pz] = b.at(t); if (Math.hypot(px - x, pz - z) < Math.max(b.outer[0], b.outer[1]) + 3) return true; }
    return false;
  });
  const found: Shore[][] = [];
  for (const { c, b } of waters) {
    if (!soft(c.edge ?? 'natural') || !seams.some((s) => inBox(grow(b, NEAR), s.x, s.z))) continue;
    const r = c.outline[0], sg = area(r) > 0 ? 1 : -1, ext = c.extend ?? 0.3, all: (Shore & { open: boolean })[] = [];
    for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length], l = dist(p, q);
      if (l < 1e-3) continue;
      const nx = ((q[1] - p[1]) / l) * sg, nz = (-(q[0] - p[0]) / l) * sg, n = Math.ceil(l / STEP);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, x = lerp(p[0], q[0], t), z = lerp(p[1], q[1], t);
        if (!nearSeam(x, z)) { all.push({ x, z, nx, nz, level: 0, ext, w: 0, reach: 0, open: false }); continue; }
        const level = levelAt(c, x, z), o = ext + 0.2, ox = x + nx * o, oz = z + nz * o, patch = F.patchAt(ox, oz);
        const drop = level - Math.max(bed(ox, oz), bed(x + nx * (o + 0.4), z + nz * (o + 0.4)));
        const hard = c.edges?.some((e) => !soft(e.edge) && e.line.some((v, j) => j > 0 && segDist(x, z, e.line[j - 1], v) < 1));
        const open = drop > OPEN && drop < MOST && !!patch && patch.spec.key !== 'water' && !hard && !wet(ox, oz) && !wet(x + nx * 1.5, z + nz * 1.5)
          && !c.covers?.some((v) => inRing(v.outline, x, z) || v.outline.some((u, j) => segDist(x, z, u, v.outline[(j + 1) % v.outline.length]) < 2)) && !bridged(x, z);
        all.push({ x, z, nx, nz, level, ext, w: 0, reach: 0, open });
      }
    }
    for (let i = 0; i < all.length; i++) {
      if (!all[i].open) continue;
      let j = i;
      while (j + 1 < all.length && (all[j + 1].open || all[j + 2]?.open)) j++;
      if (j - i >= 2) {
        const list: Shore[] = [];
        for (let k = Math.max(0, i - 4); k <= Math.min(all.length - 1, j + 4); k++) {
          const s = all[k];
          if (!s.level) continue;
          s.w = k < i ? (k - i + 5) / 5 : k > j ? (j + 5 - k) / 5 : 1;
          let d = 1;
          while (d < REACH - 2 && bed(s.x + s.nx * d, s.z + s.nz * d) < s.level + RISE + 0.06 * d) d += 0.5;
          s.reach = Math.min(REACH, d / 0.5 + 0.5);
          list.push(s);
        }
        const reach = Math.max(...list.map((s) => s.reach));
        for (const s of list) s.reach = reach;
        const by = found.find((l) => l.some((s) => list.some((q) => Math.hypot(s.x - q.x, s.z - q.z) < 3)));
        if (by) by.push(...list); else found.push(list);
      }
      i = j;
    }
  }
  return found.map((l) => new Bank(l, wet, bed));
}

const DIRT = tintBytes(0xffffff, 0.85);
function raise(m: Mesh, from: number, B: Bank, kit: boolean) {
  const faces = facesIn(m, from, B.cell.b, (i) => {
    const c = codeOf(m, i);
    return (kit ? c === EARTH || c === TURF || c === BALLAST : SOFT_GROUND.has(c)) && lying(m, i) && heightOf(m, i) < B.cell.y0 + 1.5;
  });
  liftFaces(m, faces, B.cell, STEP, (v: Corner) => {
    const y = B.height(v[0], v[1], v[2]);
    if (y <= v[2] + 0.005) return;
    const e = 0.3, hx = B.height(v[0] + e, v[1], v[2]) - B.height(v[0] - e, v[1], v[2]), hz = B.height(v[0], v[1] + e, v[2]) - B.height(v[0], v[1] - e, v[2]);
    const l = Math.hypot(hx, 2 * e, hz);
    v[3] = (-hx / l) * 127; v[4] = ((2 * e) / l) * 127; v[5] = (-hz / l) * 127;
    v[2] = y;
  });
  if (!kit) return;
  for (let i = from; i < m.idx.length; i += 3) {
    if (codeOf(m, i) !== BALLAST) continue;
    const a = m.idx[i] * 3, x = m.pos[a], z = m.pos[a + 2];
    if (!inCell(B.cell, x, z) || heightOf(m, i) < B.cell.y0 + 0.02) continue;
    for (let k = 0; k < 3; k++) {
      const v = m.idx[i + k], n = m.n;
      m.pos.push(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]); m.nor.push(m.nor[v * 3], m.nor[v * 3 + 1], m.nor[v * 3 + 2]); m.uv.push(m.uv[v * 2], m.uv[v * 2 + 1]);
      m.col.push(DIRT[0], DIRT[1], DIRT[2], EARTH * 8 + 2);
      m.idx[i + k] = n;
    }
  }
}

export interface Mended { ways: Cell[]; banks: Bank[] }

export function mend(M: Model, F: Field, built: Creek[], channels: Channel[], green: Greenery): Mended & { wrap(d: Draw, x: number, z: number): Draw } {
  const ways = waysOver(M, F), banks = banksAt(M, F, built, channels);
  for (const B of banks) for (const p of [...green.plants, ...green.copies, ...green.trees]) if (inCell(B.cell, p.x, p.z)) p.y = B.height(p.x, p.z, p.y);
  const wrap = (d: Draw, x: number, z: number): Draw => {
    const box = { minX: x - 80, minZ: z - 80, maxX: x + 80, maxZ: z + 80 };
    const cells = ways.filter((c) => overlap(c.b, box)), near = banks.filter((B) => overlap(B.cell.b, box));
    if (!cells.length && !near.length) return d;
    const b = cells.length ? union(cells) : box;
    return (o: Sink) => {
      let cover: Kit | undefined, c0 = 0;
      const sink: Sink = cells.length ? { ...o, own: (name) => { const k = o.own(name); if (name === COVER && !cover) { cover = k; c0 = k.idx.length; } return k; } } : o;
      const g0 = o.world.g.idx.length, f0 = o.flat.idx.length;
      d(sink);
      const g = o.world.g;
      for (const B of near) { raise(g, g0, B, false); raise(o.flat, f0, B, true); }
      if (!cells.length) return;
      clearWays(g, g0, cells, b, (i) => SOFT_GROUND.has(codeOf(g, i)));
      clearWays(o.flat, f0, cells, b, (i) => { const c = codeOf(o.flat, i); return c === EARTH || c === TURF; });
      if (cover) clearWays(cover, c0, cells, b, () => true);
    };
  };
  return { ways, banks, wrap };
}
