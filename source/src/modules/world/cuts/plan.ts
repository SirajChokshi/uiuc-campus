import type { Bounds, XZ } from '../../../core/data.ts';
import type { Patch } from '../grounds.ts';
import { surf, surfaceOf } from '../surfaces.ts';
import type { Terrain } from '../terrain.ts';
import { islands } from '../terrainfix/cuts/islands.ts';
import { Grid, Line, area, bbox, clamp, cleanRing, dist, edgeDist, inRing, lerp, miters, offsetLine, segDist } from '../util.ts';
import { climbOver } from './climb.ts';
import type { Declared } from './declare.ts';
import { Paved } from './paved.ts';
import { cellOf, cellY, inCell, overlap, pieces, ringX, SEAM, seams, span, without, type Cell } from './shape.ts';
import type { CutSpec, CutY } from './spec.ts';

export interface Cut {
  id: string; site: string; kind: 'pit' | 'stairs' | 'ramp'; owner?: string;
  ring: XZ[]; b: Bounds;
  cells: Cell[];
  line?: Line; ys?: number[]; hw: number;
  y: number; top: number;
  build: 'model' | 'floor';
  key: string; spec: CutSpec;
  n: number;
  group: number;
}
export interface Part { cell: Cell; cut: Cut;   own: XZ[][];   over?: Cell[] }
export interface Edge {
  cut: Cut; a: XZ; b: XZ; nx: number; nz: number;
  lo: [number, number]; hi: [number, number];
  inner: boolean;
}

const floorKey = (c: CutSpec) => surfaceOf(c.surface, surf(c.drive ? 'asphalt' : 'concrete')).key;
const median = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1];

export class Cuts {
  readonly list: Cut[] = [];
  readonly parts: Part[] = [];
  readonly edges: Edge[] = [];
  readonly patches: Patch[] = [];
  readonly problems: string[] = [];
  readonly paved = new Paved();
  readonly any: boolean;
  private box: Bounds = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  y = 0; cut: Cut | undefined;
  private grid = new Grid<Part>(16);
  private keep = new Grid<{ r: XZ[]; b: Bounds }>(32);
  private t: Terrain;

  constructor(sites: Declared[], t: Terrain) {
    this.t = t;
    const pend: { c: CutSpec; s: Declared; id: string }[] = [];
    let any = false;
    for (const s of sites) s.cuts.forEach((c, i) => {
      const id = c.id ?? `${s.id}#${i}`;
      if (c.kind === 'grade') {
        const r = c.polygon ? cleanRing(c.polygon) : c.path && c.path.length > 1 ? band(c.path.map(([x, z]): XZ => [x, z]), (c.width ?? 3) / 2) : [];
        if (r.length < 3) return;
        const own = c.build === 'model' || c.build === 'floor';
        const key = c.surface ? surfaceOf(c.surface, surf('concrete')).key : '';
        this.patches.push({ id: `grade:${id}`, polygon: [r], clear: own || key !== 'grass', ...(own ? { felled: true } : {}), surface: own ? undefined : c.surface, border: clamp(c.border ?? 0, 0, 1), order: 1 + (i % 8) });
        if (own) { any = true; this.keep.addB({ r, b: bbox(r) }, bbox(r), 2); if (!s.owner || s.id !== s.owner) this.paved.add(r); }
      } else if ((c.polygon || c.path) && c.kind !== 'tunnel' && (c.build === 'floor' || c.build === 'model')) pend.push({ c, s, id });
    });
    const fixed = (c: CutSpec) => (c.polygon ? 0 : (c.y !== undefined || c.depth !== undefined || ((c.from ?? c.path![0]?.[2]) !== undefined && (c.to ?? c.path![c.path!.length - 1]?.[2]) !== undefined)) ? 1 : 2);
    pend.sort((a, b) => fixed(a.c) - fixed(b.c));
    for (const p of pend) this.add(p.c, p.s, p.id);
    this.join();
    for (const c of this.list) this.patches.push({ id: `cut:${c.id}`, polygon: [grow(c.ring, 0.35)], clear: true, border: 0, order: 0, felled: true });
    this.any = any || this.list.length > 0;
  }

  private add(c: CutSpec, s: Declared, id: string) {
    const G = (x: number, z: number) => this.t.at(x, z), kind = c.kind === 'pit' || c.kind === 'stairs' || c.kind === 'ramp' ? c.kind : c.polygon ? 'pit' : 'ramp';
    const Y = (v: CutY, p: XZ) => (v === 'grade' ? G(p[0], p[1]) : v);
    let ring: XZ[], cells: Cell[], line: Line | undefined, ys: number[] | undefined, hw = 0;
    if (c.polygon) {
      ring = ringX(cleanRing(c.polygon));
      if (ring.length < 3 || area(ring) < 0.5) return;
      const rim = median(ring.map((p) => G(p[0], p[1])));
      const y = c.y !== undefined ? Y(c.y, ring[0]) : rim - (c.depth ?? 3);
      cells = pieces(ring).filter((r) => r.length > 2).map((r) => cellOf(r, y));
    } else {
      const src = c.path!.filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 0.05);
      if (src.length < 2) return;
      const pts = src.map(([x, z]): XZ => [x, z]);
      line = new Line(pts);
      hw = clamp(c.width ?? (c.drive ? 5 : 3), 0.8, 30) / 2;
      const level = c.y !== undefined ? Y(c.y, pts[0]) : c.depth !== undefined ? median(pts.map((p) => G(p[0], p[1]))) - c.depth : undefined;
      const n = pts.length, given: (number | undefined)[] = src.map((p, i) => {
        const v = (i === 0 ? c.from : i === n - 1 ? c.to : undefined) ?? p[2];
        return (v !== undefined ? Y(v, pts[i]) : undefined) ?? level;
      });
      for (const i of [0, n - 1]) if (given[i] === undefined) {
        const [x, z] = pts[i], [qx, qz] = line.at(i ? line.len - Math.min(0.3, line.len / 2) : Math.min(0.3, line.len / 2));
        given[i] = (this.at(x, z) ?? this.at(x + (x - qx), z + (z - qz)))?.y ?? G(x, z);
      }
      ys = given as number[];
      for (let i = 0; i < n - 1;) {
        let j = i + 1; while (given[j] === undefined) j++;
        for (let k = i + 1; k < j; k++) ys[k] = lerp(ys[i], ys[j], (line.s[k] - line.s[i]) / (line.s[j] - line.s[i]));
        i = j;
      }
      const m = miters(pts), R = offsetLine(pts, hw, m), L = offsetLine(pts, -hw, m);
      ring = ringX([...L, ...[...R].reverse()]);
      cells = [];
      for (let i = 0; i < n - 1; i++) {
        const len = line.s[i + 1] - line.s[i], u: XZ = [(pts[i + 1][0] - pts[i][0]) / len, (pts[i + 1][1] - pts[i][1]) / len];
        cells.push(cellOf([L[i], R[i], R[i + 1], L[i + 1]], ys[i], ys[i + 1], pts[i], u, len));
      }
    }
    if (!cells.length) return;
    let y = Infinity; for (const q of cells) y = Math.min(y, q.y0, q.y1);
    const top = Math.max(...ring.map((p) => G(p[0], p[1])));
    if (top - y < 0.05) { this.problems.push(`${id}: floor is not below grade`); return; }
    const cut: Cut = { id, site: s.id, kind, owner: s.owner, ring, b: bbox(ring), cells, line, ys, hw, y, top, build: c.build === 'model' ? 'model' : 'floor', key: floorKey(c), spec: c, n: this.list.length, group: this.list.length };
    this.list.push(cut);
    const B = this.box; B.minX = Math.min(B.minX, cut.b.minX - 1); B.minZ = Math.min(B.minZ, cut.b.minZ - 1); B.maxX = Math.max(B.maxX, cut.b.maxX + 1); B.maxZ = Math.max(B.maxZ, cut.b.maxZ + 1);
    const runs = new Map<Cut, Set<Cell>>();
    for (const cell of cells) {
      const climbs = (p: Part) => {
        if (p.cell.y0 !== p.cell.y1) return false;
        if (cell.y0 !== cell.y1 && Math.abs(Math.min(cell.y0, cell.y1) - p.cell.y0) < 0.3 && Math.max(cell.y0, cell.y1) - p.cell.y0 > 0.6) return true;
        if (!line || !ys || p.cut.line) return false;
        let up = runs.get(p.cut);
        if (!up) runs.set(p.cut, (up = climbOver(cells, line.p, ys, p.cut.ring, p.cell.y0)));
        return up.has(cell);
      };
      for (const p of this.grid.box(cell.b.minX, cell.b.minZ, cell.b.maxX, cell.b.maxZ)) if (overlap(p.cell.b, cell.b) && climbs(p)) {
        p.own = p.own.flatMap((q) => without([{ b: cell.b, planes: cell.planes }], q) as XZ[][]);
        (p.over ??= []).push(cell);
      }
      const before = this.grid.box(cell.b.minX, cell.b.minZ, cell.b.maxX, cell.b.maxZ).filter((p) => overlap(p.cell.b, cell.b) && !climbs(p) && Math.abs(cellY(p.cell, ...cell.ring[0]) - cellY(cell, ...cell.ring[0])) < 2.2).map((p) => p.cell);
      const part: Part = { cell, cut, own: without(before, cell.ring.map((p) => [p[0], p[1]])) as XZ[][] };
      this.parts.push(part);
      this.grid.addB(part, cell.b, 1.5);
    }
  }

  readonly grade = (x: number, z: number) => this.t.at(x, z);
  at(x: number, z: number): { cut: Cut; y: number } | undefined {
    return this.probe(x, z) ? { cut: this.cut!, y: this.y } : undefined;
  }
  floor(x: number, z: number) { return this.probe(x, z) ? this.y : NaN; }
  probe(x: number, z: number) {
    const B = this.box;
    if (x < B.minX || x > B.maxX || z < B.minZ || z > B.maxZ) return false;
    const l = this.grid.at(x, z);
    if (!l.length) return false;
    let hit = false;
    for (let i = 0; i < l.length; i++) {
      const p = l[i];
      if (!inCell(p.cell, x, z) || (p.over && buried(p, x, z))) continue;
      const v = cellY(p.cell, x, z);
      if (!hit || v < this.y - 0.05) { this.y = v; this.cut = p.cut; hit = true; }
    }
    return hit;
  }

  over(x: number, z: number): Cut | undefined {
    const l = this.grid.at(x, z);
    let hit: Cut | undefined, y = Infinity;
    for (let i = 0; i < l.length; i++) {
      const c = l[i].cell;
      if (!inCell(c, x, z, 0.01) || (l[i].over && buried(l[i], x, z))) continue;
      const v = cellY(c, x, z);
      if (v < y - 0.05) { y = v; hit = l[i].cut; }
    }
    return hit;
  }

  clears(x: number, z: number, m = 0.5) {
    for (const k of this.keep.at(x, z)) if (x > k.b.minX - m && x < k.b.maxX + m && z > k.b.minZ - m && z < k.b.maxZ + m && (inRing(k.r, x, z) || (m > 0 && edgeDist([k.r], x, z) < m))) return true;
    if (m > 1.5) return this.grid.near(x, z, m).some((p) => (inCell(p.cell, x, z) || edgeDist([p.cell.ring], x, z) < m));
    for (const p of this.grid.at(x, z)) {
      const b = p.cell.b;
      if (x < b.minX - m || x > b.maxX + m || z < b.minZ - m || z > b.maxZ + m) continue;
      if (inCell(p.cell, x, z) || (m > 0 && edgeDist([p.cell.ring], x, z) < m)) return true;
    }
    return false;
  }

  private seams?: Cell[];
  openings(x0: number, z0: number, x1: number, z1: number): Cell[] {
    if (!this.seams) {
      this.seams = [];
      for (const p of this.parts) for (const q of this.grid.box(p.cell.b.minX, p.cell.b.minZ, p.cell.b.maxX, p.cell.b.maxZ)) if (q !== p) this.seams.push(...seams(p.cell, q.cell));
      for (const site of new Set(this.list.map((c) => c.site))) this.seams.push(...islands(this.parts.filter((p) => p.cut.site === site).map((p) => p.cell)));
    }
    const hit = (c: Cell) => c.b.minX <= x1 && c.b.maxX >= x0 && c.b.minZ <= z1 && c.b.maxZ >= z0;
    return [...this.grid.box(x0, z0, x1, z1).filter((p) => hit(p.cell)).map((p) => p.cell), ...this.seams.filter(hit)];
  }

  private join() {
    const root = this.list.map((_, i) => i), find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
    for (const c of this.list) {
      const others = this.grid.box(c.b.minX - 0.2, c.b.minZ - 0.2, c.b.maxX + 0.2, c.b.maxZ + 0.2).filter((p) => p.cut !== c && overlap(p.cell.b, c.b, 0.2));
      for (let i = 0; i < c.ring.length; i++) {
        const a = c.ring[i], b = c.ring[(i + 1) % c.ring.length], len = dist(a, b);
        if (len < 0.02) continue;
        const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, nx = -dz, nz = dx, E = SEAM;
        const ts = [0, 1], near = others.filter((p) => overlap(p.cell.b, bbox([a, b]), 0.2));
        for (const p of near) for (const o of [E, -E]) {
          const r = span(p.cell, [a[0] + nx * o, a[1] + nz * o], [b[0] + nx * o, b[1] + nz * o]);
          if (r) ts.push(r[0], r[1]);
        }
        const n = Math.ceil(len / 6);
        if (!this.t.flat) for (let k = 1; k < n; k++) ts.push(k / n);
        ts.sort((p, q) => p - q);
        for (let k = 0; k + 1 < ts.length; k++) {
          const t0 = ts[k], t1 = ts[k + 1];
          if ((t1 - t0) * len < 0.01) continue;
          const A: XZ = [lerp(a[0], b[0], t0), lerp(a[1], b[1], t0)], B: XZ = [lerp(a[0], b[0], t1), lerp(a[1], b[1], t1)];
          const mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2;
          if (c.spec.open?.some((l) => l.some((p, j) => j > 0 && segDist(mx, mz, l[j - 1], p) < 0.4))) continue;
          const ix = mx + nx * E, iz = mz + nz * E, own = this.cellNear(c, ix, iz);
          const mine = near.find((p) => p.cut.line && inCell(p.cell, ix, iz) && this.grid.at(ix, iz).some((q) => q.cell === own && q.over?.includes(p.cell)))?.cell ?? own, lo = cellY(mine, mx, mz);
          const los = (): [number, number] => [cellY(mine, A[0], A[1]), cellY(mine, B[0], B[1])];
          let o: Part | undefined, oy = Infinity, under: Part | undefined;
          for (const p of near) if (inCell(p.cell, mx + nx * E, mz + nz * E) && !p.over?.includes(mine)) under = under && under.cut.n < p.cut.n ? under : p;
          for (const p of near) if (inCell(p.cell, mx - nx * E, mz - nz * E) && !buried(p, mx - nx * E, mz - nz * E)) { const v = cellY(p.cell, mx, mz); if (v < oy - 0.05) { oy = v; o = p; } }
          if (under && under.cut.n < c.n && (!o || o.cut === under.cut || under.cut.n < o.cut.n) && Math.abs(cellY(under.cell, mx, mz) - lo) < 2.2) continue;
          if (!o && !under && c.line && near.some((p) => p.over?.includes(mine) && inCell(p.cell, ix, iz))) continue;
          if (o) {
            root[find(o.cut.n)] = find(c.n);
            const his = (): [number, number] => [cellY(o!.cell, A[0], A[1]), cellY(o!.cell, B[0], B[1])];
            if (oy - lo > 0.3) this.edges.push({ cut: c, a: A, b: B, nx, nz, lo: los(), hi: his(), inner: true });
            else if (mine.y0 !== mine.y1 || o.cell.y0 !== o.cell.y1) {
              const l = los(), h = his();
              if (Math.max(h[0] - l[0], h[1] - l[1]) > 0.3) this.edges.push({ cut: c, a: A, b: B, nx, nz, lo: l, hi: [Math.max(h[0], l[0]), Math.max(h[1], l[1])], inner: true });
            }
            continue;
          }
          const l = los(), g: [number, number] = [this.t.at(A[0], A[1]), this.t.at(B[0], B[1])];
          if (g[0] - l[0] < 0.12 && g[1] - l[1] < 0.12) continue;
          this.edges.push({ cut: c, a: A, b: B, nx, nz, lo: l, hi: [Math.max(g[0], l[0]), Math.max(g[1], l[1])], inner: false });
        }
      }
    }
    const walls = new Set<Cell>();
    for (const p of this.parts) for (const q of p.over ?? []) {
      if (walls.has(q)) continue;
      walls.add(q);
      const top = this.parts.find((o) => o.cell === q)!.cut, floor = this.parts.filter((o) => o.over?.includes(q));
      q.ring.forEach((a, i) => {
        const b = q.ring[(i + 1) % q.ring.length], len = dist(a, b);
        if (len < 0.05) return;
        const nx = (b[1] - a[1]) / len, nz = -(b[0] - a[0]) / len;
        for (const f of floor) {
          const r = span(f.cell, [a[0] + nx * 0.06, a[1] + nz * 0.06], [b[0] + nx * 0.06, b[1] + nz * 0.06]);
          if (!r) continue;
          const A: XZ = [lerp(a[0], b[0], r[0]), lerp(a[1], b[1], r[0])], B: XZ = [lerp(a[0], b[0], r[1]), lerp(a[1], b[1], r[1])], y = f.cell.y0;
          const hi: [number, number] = [Math.max(y, cellY(q, ...A)), Math.max(y, cellY(q, ...B))];
          if (this.edges.some((e) => e.inner && e.nx * nx + e.nz * nz > 0.95 && segDist((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2, A, B) < 0.1)) continue;
          if (dist(A, B) < 0.05 || Math.max(...hi) - y < 0.3 || buried(f, (A[0] + B[0]) / 2 + nx * 0.1, (A[1] + B[1]) / 2 + nz * 0.1)) continue;
          root[find(top.n)] = find(f.cut.n);
          this.edges.push({ cut: f.cut, a: A, b: B, nx, nz, lo: [y, y], hi, inner: true });
        }
      });
    }
    for (const c of this.list) c.group = find(c.n);
  }

  private cellNear(c: Cut, x: number, z: number) {
    for (const q of c.cells) if (inCell(q, x, z, 0.01)) return q;
    let best = c.cells[0], d = Infinity;
    for (const q of c.cells) { const e = edgeDist([q.ring], x, z); if (e < d) { d = e; best = q; } }
    return best;
  }
}

const buried = (p: Part, x: number, z: number) => !!p.over?.some((q) => inCell(q, x, z, 0));
const band = (p: XZ[], h: number): XZ[] => { const m = miters(p); return cleanRing([...offsetLine(p, -h, m), ...offsetLine(p, h, m).reverse()]); };

export function grow(r: XZ[], d: number): XZ[] {
  const q = ringX(r), n = q.length;
  const N = q.map((a, i) => { const b = q[(i + 1) % n], l = dist(a, b) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] as XZ; });
  return q.map((p, i) => {
    const u = N[(i + n - 1) % n], v = N[i], k = d / Math.max(0.4, 1 + u[0] * v[0] + u[1] * v[1]);
    return [p[0] + (u[0] + v[0]) * k, p[1] + (u[1] + v[1]) * k];
  });
}

export const planted = (c: Cut) => c.kind === 'ramp' && c.key === 'grass';

export function heads(C: Cuts, c: Cut, grade: (x: number, z: number) => number, len = 1, inset = 0) {
  if (!c.line || !c.ys || c.spec.drive) return [];
  const out: { cell: Cell; at: XZ; u: XZ; y: number }[] = [];
  for (const k of [0, c.ys.length - 1]) {
    const p = c.line.p[k], q = c.line.p[k ? k - 1 : 1], l = dist(p, q), y = c.ys[k], u: XZ = [(p[0] - q[0]) / l, (p[1] - q[1]) / l], w = c.hw - inset;
    if (Math.abs(y - grade(p[0], p[1])) > 0.4 || C.at(p[0] + u[0] * 0.3, p[1] + u[1] * 0.3)) continue;
    const P = (s: number, o: number): XZ => [p[0] + u[0] * s - u[1] * o, p[1] + u[1] * s + u[0] * o];
    out.push({ at: p, u, y, cell: cellOf([P(-0.2, -w), P(len, -w), P(len, w), P(-0.2, w)], y, y, p, u, len) });
  }
  return out;
}
