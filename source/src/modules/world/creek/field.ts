import type { Bounds } from '../../../core/data.ts';
import { cellOf, convex, inCell, overlap, type Cell } from '../cuts/shape.ts';
import { CellIndex, clipMesh } from '../cuts/clip.ts';
import type { Mesh } from '../mesh.ts';
import type { Model } from '../model.ts';
import type { Terrain } from '../terrain.ts';
import { Grid, bbox, clamp, lerp } from '../util.ts';
import { RIM, SHORE, across, between, heightOn, type Half, type Section, type Stretch } from './course.ts';
import type { Patch } from './patch.ts';
import type { Segment, XZ } from './types.ts';
import { knowReplaced } from '../terrainfix/rail/seams-bridges-creek.ts';
import { bindProbe, type Probe } from './water.ts';

export const WADE = 0.3;

export interface Built { S: Stretch; seg: Segment; secs: Section[]; cells: Cell[]; b: Bounds; open: [boolean, boolean] }
interface Span { B: Built; i: number; cell: Cell }

export const onHalf = (q: Section, k: number, o: number): XZ => across(q.st, k ? o : -o);
export const point = (q: Section, k: number, j: number) => { const h = q.halves[k], p = onHalf(q, k, h.o[j]); return [p[0], h.y[j], p[1]]; };

export function strip(a: Section, b: Section, l: (q: Section) => number, r: (q: Section) => number): XZ[] {
  return [across(a.st, -l(a)), across(b.st, -l(b)), across(b.st, r(b)), across(a.st, r(a))];
}
export function cellsOf(ring: XZ[], y: number): Cell[] {
  const c = cellOf(ring, y);
  return convex(c.ring) ? [c] : [cellOf([ring[0], ring[1], ring[2]], y), cellOf([ring[0], ring[2], ring[3]], y)];
}

export const floorOf = (q: Section, h: Half, o: number) => Math.max(heightOn(h, o), q.level - WADE);

class Zone {
  private on = new Uint8Array(0);
  private i0 = 0; private j0 = 0; private w = 0; private h = 0;
  private boxes: Bounds[] = [];
  add(b: Bounds) { this.boxes.push({ minX: b.minX - 1, minZ: b.minZ - 1, maxX: b.maxX + 1, maxZ: b.maxZ + 1 }); this.w = -1; }
  has(x: number, z: number) {
    if (this.w < 0) this.fill();
    const i = Math.floor(x / 32) - this.i0, j = Math.floor(z / 32) - this.j0;
    return i >= 0 && j >= 0 && i < this.w && j < this.h && this.on[j * this.w + i] === 1;
  }
  private fill() {
    const L = this.boxes, f = (v: number) => Math.floor(v / 32);
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
    for (const b of L) { i0 = Math.min(i0, f(b.minX)); j0 = Math.min(j0, f(b.minZ)); i1 = Math.max(i1, f(b.maxX)); j1 = Math.max(j1, f(b.maxZ)); }
    this.i0 = i0; this.j0 = j0; this.w = L.length ? i1 - i0 + 1 : 0; this.h = L.length ? j1 - j0 + 1 : 0;
    this.on = new Uint8Array(this.w * this.h);
    for (const b of L) for (let j = f(b.minZ); j <= f(b.maxZ); j++) this.on.fill(1, (j - j0) * this.w + f(b.minX) - i0, (j - j0) * this.w + f(b.maxX) - i0 + 1);
  }
}

const everywhere = () => 1e9;

export function cutFrom(g: Mesh, cells: Cell[], from = 0) {
  const I = g.idx, P = g.pos;
  if (!cells.length || I.length <= from) return;
  const X = new CellIndex(cells), f = Math.fround, hit: number[] = [];
  for (let i = from; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ax = P[a], bx = P[b], cx = P[c], az = P[a + 2], bz = P[b + 2], cz = P[c + 2];
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
    if (x0 > X.x1 + 0.01 || x1 < X.x0 - 0.01 || z0 > X.z1 + 0.01 || z1 < X.z0 - 0.01) continue;
    if (X.touches(f(x0), f(z0), f(x1), f(z1))) hit.push(i);
  }
  if (!hit.length) return;
  const T = hit.length * 3, d = { pos: new Float32Array(T * 3), nor: new Int8Array(T * 3), uv: new Float32Array(T * 2), col: new Uint8Array(T * 4), idx: new Uint32Array(T) }, runs = new Array<number>(T / 3);
  for (let t = 0; t < hit.length; t++) {
    runs[t] = t * 3 + 3;
    for (let e = 0; e < 3; e++) {
      const k = t * 3 + e, v = I[hit[t] + e];
      d.idx[k] = k;
      for (let q = 0; q < 3; q++) { d.pos[k * 3 + q] = P[v * 3 + q]; d.nor[k * 3 + q] = g.nor[v * 3 + q]; }
      d.uv[k * 2] = g.uv[v * 2]; d.uv[k * 2 + 1] = g.uv[v * 2 + 1];
      for (let q = 0; q < 4; q++) d.col[k * 4 + q] = g.col[v * 4 + q];
    }
  }
  const before = d.idx;
  clipMesh(d, cells, everywhere, runs, undefined, X);
  if (d.idx === before) return;
  const n = g.n, shift = n - T;
  for (let i = T * 3; i < d.pos.length; i++) { P.push(d.pos[i]); g.nor.push(d.nor[i]); }
  for (let i = T * 2; i < d.uv.length; i++) g.uv.push(d.uv[i]);
  for (let i = T * 4; i < d.col.length; i++) g.col.push(d.col[i]);
  const rest = I.slice(hit[0]);
  I.length = hit[0];
  let at = hit[0], r = 0;
  for (let t = 0; t < hit.length; t++) {
    const i = hit[t];
    for (; at < i; at++) I.push(rest[at - hit[0]]);
    const e = runs[t];
    if (e - r === 3 && d.idx[r] < T) I.push(rest[i - hit[0]], rest[i + 1 - hit[0]], rest[i + 2 - hit[0]]);
    else for (let k = r; k < e; k++) I.push(d.idx[k] + shift);
    r = e; at = i + 3;
  }
  for (; at < hit[0] + rest.length; at++) I.push(rest[at - hit[0]]);
}

export class Field {
  list: Built[] = [];
  patches: Patch[] = [];
  private over = new Grid<Patch>(16);
  private cuts = false;
  private zone = new Zone();
  private cutBox: Bounds = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  private grid = new Grid<Span>(8);
  private floorT?: Terrain;
  M: Model;
  constructor(M: Model) { this.M = M; knowReplaced(M, this); }

  add(B: Built) {
    this.list.push(B); this.zone.add(B.b);
    for (let i = 0; i + 1 < B.secs.length; i++) {
      const a = B.secs[i], b = B.secs[i + 1], rim = (k: number) => (q: Section) => q.halves[k].o[RIM];
      for (const cell of cellsOf(strip(a, b, rim(0), rim(1)), a.level - 1)) { B.cells.push(cell); this.grid.addB({ B, i, cell }, cell.b); }
    }
    bindProbe((x, z) => this.probe(x, z));
  }

  find(x: number, z: number): { B: Built; q: Section; k: number; o: number } | undefined {
    const list = this.grid.at(x, z);
    for (let n = 0; n < list.length; n++) {
      const { B, i, cell } = list[n];
      if (!inCell(cell, x, z)) continue;
      const a = B.secs[i], b = B.secs[i + 1];
      const da = (x - a.st.x) * a.st.nz - (z - a.st.z) * a.st.nx, db = (x - b.st.x) * b.st.nz - (z - b.st.z) * b.st.nx;
      const t = clamp(da / (da - db || 1), 0, 1), cx = lerp(a.st.x, b.st.x, t), cz = lerp(a.st.z, b.st.z, t);
      const o = (x - cx) * lerp(a.st.nx, b.st.nx, t) + (z - cz) * lerp(a.st.nz, b.st.nz, t), k = o < 0 ? 0 : 1;
      const h = between(a.halves[k], b.halves[k], t);
      return { B, k, o: Math.abs(o), q: { st: a.st, s: lerp(a.s, b.s, t), level: lerp(a.level, b.level, t), halves: k ? [a.halves[0], h] : [h, a.halves[1]], seam: a.seam } };
    }
    return undefined;
  }
  private levelAt(x: number, z: number) {
    const list = this.grid.at(x, z);
    for (let n = 0; n < list.length; n++) {
      const { B, i, cell } = list[n];
      if (!inCell(cell, x, z)) continue;
      const a = B.secs[i], b = B.secs[i + 1];
      const da = (x - a.st.x) * a.st.nz - (z - a.st.z) * a.st.nx, db = (x - b.st.x) * b.st.nz - (z - b.st.z) * b.st.nx;
      const t = clamp(da / (da - db || 1), 0, 1), cx = lerp(a.st.x, b.st.x, t), cz = lerp(a.st.z, b.st.z, t);
      const o = (x - cx) * lerp(a.st.nx, b.st.nx, t) + (z - cz) * lerp(a.st.nz, b.st.nz, t), k = o < 0 ? 0 : 1, A = a.halves[k], C = b.halves[k], d = Math.abs(o);
      this.lv = lerp(a.level, b.level, t); this.ht = lerp(A.y[0], C.y[0], t);
      const e = (t < 0.5 ? A : C).edge;
      this.key = d < lerp(A.o[SHORE], C.o[SHORE], t) ? 'water' : e === 'natural' || e === 'mown' ? 'grass' : 'concrete';
      for (let j = RIM; j > 0; j--) {
        const o0 = lerp(A.o[j - 1], C.o[j - 1], t), o1 = lerp(A.o[j], C.o[j], t);
        if (d >= o0 && o1 > o0) { this.ht = lerp(lerp(A.y[j - 1], C.y[j - 1], t), lerp(A.y[j], C.y[j], t), clamp((d - o0) / (o1 - o0), 0, 1)); break; }
      }
      return true;
    }
    return false;
  }
  private lv = 0; private ht = 0;
  key = '';
  has(x: number, z: number) { const l = this.grid.at(x, z); for (let n = 0; n < l.length; n++) if (inCell(l[n].cell, x, z)) return true; return false; }
  get any() { return this.list.length > 0 || this.patches.length > 0; }
  addPatch(p: Patch) { this.zone.add(p.b); p.rank = this.patches.length; this.patches.push(p); if (p.spec.cutPaths) { const c = this.cutBox; this.cuts = true; c.minX = Math.min(c.minX, p.b.minX); c.minZ = Math.min(c.minZ, p.b.minZ); c.maxX = Math.max(c.maxX, p.b.maxX); c.maxZ = Math.max(c.maxZ, p.b.maxZ); } this.over.addB(p, p.b); }
  patchAt(x: number, z: number): Patch | undefined {
    const l = this.over.at(x, z);
    for (let i = l.length - 1; i >= 0; i--) if (l[i].has(x, z)) return l[i];
    return undefined;
  }
  floor(x: number, z: number) {
    if (!this.zone.has(x, z)) return NaN;
    return this.floorOn(this.patches.length ? this.patchAt(x, z) : undefined, x, z);
  }
  floorOn(p: Patch | undefined, x: number, z: number, bed = p ? p.at(x, z) : NaN) {
    const f = this.levelAt(x, z), low = this.lv - WADE;
    if (p) return f ? Math.max(bed, low) : bed;
    return f ? Math.max(this.ht, low) : NaN;
  }
  bed(x: number, z: number) {
    const p = this.patches.length ? this.patchAt(x, z) : undefined;
    if (p) return p.at(x, z);
    return this.levelAt(x, z) ? this.ht : NaN;
  }
  patchCells(b: Bounds, only?: (p: Patch) => boolean): Cell[] {
    return this.patches.flatMap((p) => (overlap(p.b, b) && (!only || only(p)) ? p.cells.filter((c) => overlap(c.b, b)) : []));
  }
  probe(x: number, z: number): Probe | undefined {
    const f = this.find(x, z);
    if (!f) return undefined;
    const h = f.q.halves[f.k], shore = h.o[SHORE] - f.o, sp = f.q.st.pond ? 0.05 : f.B.seg.water?.speed ?? f.B.S.reach.speed;
    return { level: f.q.level, depth: clamp(f.q.level - heightOn(h, f.o), 0, 3), shore, flow: [f.q.st.nz * sp, -f.q.st.nx * sp], edge: h.edge, ways: f.B.S.reach.ways };
  }
  openings(x0: number, z0: number, x1: number, z1: number): Cell[] {
    const b = { minX: x0, minZ: z0, maxX: x1, maxZ: z1 };
    const out = this.list.flatMap((B) => (overlap(B.b, b) ? B.cells.filter((c) => overlap(c.b, b)) : []));
    return this.patches.length ? out.concat(this.patchCells(b)) : out;
  }
  get terrain(): Terrain {
    if (this.floorT) return this.floorT;
    const t = this.M.t, f: Terrain = Object.create(t);
    f.at = (x, z) => { const y = this.floor(x, z); return Number.isNaN(y) ? t.at(x, z) : y; };
    return (this.floorT = f);
  }
  carve(g: Mesh, b: Bounds) {
    cutFrom(g, this.openings(b.minX, b.minZ, b.maxX, b.maxZ));
  }
  cutPaths(g: Mesh, b: Bounds, from: number) {
    if (!this.cuts || g.idx.length <= from || !overlap(this.cutBox, b, 64)) return;
    const box = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity }, I = g.idx, P = g.pos;
    for (let i = from; i < I.length; i++) { const x = P[I[i] * 3], z = P[I[i] * 3 + 2]; if (x < box.minX) box.minX = x; if (x > box.maxX) box.maxX = x; if (z < box.minZ) box.minZ = z; if (z > box.maxZ) box.maxZ = z; }
    if (overlap(box, b, 64) && overlap(box, this.cutBox)) cutFrom(g, this.patchCells(box, (p) => !!p.spec.cutPaths), from);
  }
  trim<T extends { pos: Float32Array; idx: Uint32Array; tiles?: Float32Array }>(m: T | null, x: number, z: number, size: number): T | null {
    if (!m) return m;
    const cells = this.openings(x, z, x + size, z + size);
    if (cells.length) clipMesh(m, cells, (a, b) => this.M.t.at(a, b), undefined, m.tiles);
    return m.idx.length ? m : null;
  }
}

export const boundsOf = (secs: Section[]) => bbox(secs.flatMap((q) => [onHalf(q, 0, q.halves[0].o[RIM]), onHalf(q, 1, q.halves[1].o[RIM])]));
