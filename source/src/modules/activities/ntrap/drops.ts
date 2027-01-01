import type { Bounds, XZ } from '../../../core/data.ts';
import { boundsOf, centroid, inPolygon } from '../../../core/geo.ts';
import { dist } from '../graph.ts';

export interface CutShape { id: string; kind: string; polygon: XZ[]; y: number; top: number; covered?: boolean }

export const DEEP = 2.8;
const EDGE = 0.8, BERTH = 2.2;
const ASPECT: Record<string, XZ> = { 'ugrad-court': [20, 313] };

interface Piece { ring: XZ[]; box: Bounds; pit: Pit }
interface Pit { pieces: Piece[]; hull: XZ[]; box: Bounds; mid: XZ; aspect?: XZ }

const grow = (b: Bounds, m: number): Bounds => ({ minX: b.minX - m, minZ: b.minZ - m, maxX: b.maxX + m, maxZ: b.maxZ + m });
const meets = (a: Bounds, b: Bounds) => a.minX <= b.maxX && a.maxX >= b.minX && a.minZ <= b.maxZ && a.maxZ >= b.minZ;
const holds = (b: Bounds, x: number, z: number, m = 0) => x >= b.minX - m && x <= b.maxX + m && z >= b.minZ - m && z <= b.maxZ + m;
const lerp = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const foot = (p: XZ, a: XZ, b: XZ): XZ => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
  return lerp(a, b, l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)) : 0);
};
const turnOf = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const segGap = (a: XZ, b: XZ, c: XZ, d: XZ) =>
  turnOf(a, b, c) * turnOf(a, b, d) < 0 && turnOf(c, d, a) * turnOf(c, d, b) < 0 ? 0 : Math.min(dist(c, foot(c, a, b)), dist(d, foot(d, a, b)), dist(a, foot(a, c, d)), dist(b, foot(b, c, d)));
function near(ring: XZ[], p: XZ) {
  let at = ring[0], d = Infinity;
  for (let i = 0; i < ring.length; i++) { const q = foot(p, ring[i], ring[(i + 1) % ring.length]), e = dist(p, q); if (e < d) { d = e; at = q; } }
  return { at, d };
}
const inside = (k: Piece, p: XZ) => holds(k.box, p[0], p[1]) && inPolygon([k.ring], p[0], p[1]);

function hullOf(pts: XZ[]): XZ[] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (l: XZ[]) => { const h: XZ[] = []; for (const p of l) { while (h.length > 1 && turnOf(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(s), ...half(s.reverse())];
}

export interface Surround {
  free(p: XZ, margin: number): boolean;
  open(a: XZ, b: XZ): boolean;
  path?(p: XZ): number;
}

export class Drops {
  private pieces: Piece[] = [];
  private pits: Pit[] = [];

  constructor(cuts: readonly CutShape[] = []) {
    const open = cuts.filter((c) => !c.covered && c.kind !== 'tunnel' && c.polygon?.length >= 3 && c.top - c.y > 1);
    const deep = open.filter((c) => c.top - c.y >= DEEP && (c.kind === 'pit' || c.kind === 'stairs'));
    const join = (k: Piece, pit: Pit, c: CutShape) => { k.pit = pit; pit.pieces.push(k); this.pieces.push(k); pit.aspect ??= ASPECT[c.id]; };
    const make = (c: CutShape): Piece => ({ ring: c.polygon, box: boundsOf(c.polygon), pit: undefined! });
    const touch = (a: Piece, b: Piece) => meets(grow(a.box, 0.3), b.box) && (a.ring.some((p) => inside(b, p) || near(b.ring, p).d < 0.3) || b.ring.some((p) => inside(a, p) || near(a.ring, p).d < 0.3));
    let rest = deep.map((c) => ({ c, k: make(c) }));
    while (rest.length) {
      const pit: Pit = { pieces: [], hull: [], box: rest[0].k.box, mid: [0, 0] };
      const take = ({ c, k }: { c: CutShape; k: Piece }) => join(k, pit, c);
      take(rest.shift()!);
      for (let more; (more = rest.find((r) => pit.pieces.some((k) => touch(k, r.k)))); ) { take(more); rest = rest.filter((r) => r !== more); }
      pit.hull = hullOf(pit.pieces.flatMap((k) => k.ring));
      pit.box = boundsOf(pit.hull);
      pit.mid = centroid(pit.hull);
      this.pits.push(pit);
    }
  }
  get any() { return this.pits.length > 0; }
  get outlines() { return this.pits.map((p) => p.hull); }

  private pitAt(p: XZ, m = 0): Pit | undefined {
    for (const k of this.pieces) if (holds(k.box, p[0], p[1], m) && (inside(k, p) || (m > 0 && near(k.ring, p).d < m))) return k.pit;
    return undefined;
  }
  in(p: XZ, m = 0) { return this.pieces.length > 0 && !!this.pitAt(p, m); }
  gap(p: XZ, r: number) {
    let d = Infinity;
    for (const k of this.pieces) if (holds(k.box, p[0], p[1], r)) d = Math.min(d, inside(k, p) ? 0 : near(k.ring, p).d);
    return d;
  }

  private hit(pit: Pit, a: XZ, b: XZ, m: number) {
    if (!meets(grow(pit.box, m), boundsOf([a, b]))) return false;
    return pit.pieces.some((k) => inside(k, a) || k.ring.some((c, i) => segGap(a, b, c, k.ring[(i + 1) % k.ring.length]) <= m));
  }
  crosses(a: XZ, b: XZ, m = 0) { return this.pits.some((pit) => this.hit(pit, a, b, m)); }
  along(line: readonly XZ[]) { return this.any && line.some((p, i) => i > 0 && this.crosses(line[i - 1], p)); }

  lift(p: XZ, S: Surround, margin = 1.5): XZ | undefined {
    const pit = this.pitAt(p, Math.min(margin, 1));
    if (!pit) return undefined;
    const room = Math.max(1.5, margin);
    const ok = (q: XZ) => !this.in(q, 3) && S.free(q, room);
    if (pit.aspect && dist(pit.aspect, pit.mid) < 60 && ok(pit.aspect)) return [...pit.aspect];
    const stray = dist(p, near(pit.hull, p).at), lean = Math.max(0.15, 1 - stray / 12);
    let best: XZ | undefined, low = Infinity;
    for (const from of [6.5, 4.5, 10, 16]) {
      const H = pit.hull;
      for (let i = 0; i < H.length; i++) {
        const a = H[i], b = H[(i + 1) % H.length], len = dist(a, b) || 1, nx = (b[1] - a[1]) / len, nz = -(b[0] - a[0]) / len, n = Math.max(1, Math.ceil(len / 4));
        for (let j = 0; j <= n; j++) {
          const e = lerp(a, b, j / n), q: XZ = [e[0] + nx * from, e[1] + nz * from];
          let c = dist(q, p) * lean;
          if (c >= low || !ok(q) || !S.open([e[0] + nx * 1.5, e[1] + nz * 1.5], q)) continue;
          c += Math.min(30, S.path?.(q) ?? 0) * 0.6 + (S.free(q, 3.5) ? 0 : 8);
          if (c < low) { low = c; best = q; }
        }
      }
      if (best) return best;
    }
    return undefined;
  }

  around(line: XZ[], S: Surround): XZ[] {
    if (!this.any || line.length < 2) return line;
    const own = [this.pitAt(line[0], 0.3), this.pitAt(line[line.length - 1], 0.3)];
    let pts = line;
    for (const pit of this.pits) {
      if (own.includes(pit)) continue;
      const m = Math.min(EDGE, ...[line[0], line[line.length - 1]].map((e) => Math.min(...pit.pieces.map((k) => near(k.ring, e).d)) * 0.8));
      let i = -1, j = -1;
      for (let k = 1; k < pts.length; k++) if (this.hit(pit, pts[k - 1], pts[k], m)) { if (i < 0) i = k - 1; j = k; }
      if (i < 0) continue;
      const clip = (out: XZ, inn: XZ): XZ => {
        const d = dist(out, inn);
        let s = 0;
        while (s + 1 < d && !this.hit(pit, out, lerp(out, inn, (s + 1) / d), BERTH + 2)) s += 1;
        return s > 2 ? lerp(out, inn, s / d) : out;
      };
      const A = clip(pts[i], pts[i + 1]), B = clip(pts[j], pts[j - 1]);
      const way = this.round(A, B, pit, m, S);
      if (!way) continue;
      pts = [...pts.slice(0, i + (A === pts[i] ? 0 : 1)), ...way, ...pts.slice(B === pts[j] ? j + 1 : j)];
    }
    return pts;
  }

  private round(A: XZ, B: XZ, pit: Pit, m: number, S: Surround): XZ[] | undefined {
    const span = grow(boundsOf([A, B, [pit.box.minX, pit.box.minZ], [pit.box.maxX, pit.box.maxZ]]), 25);
    const by = this.pits.filter((q) => meets(q.box, span));
    const nodes: XZ[] = [A, B];
    for (const q of by) for (const out of [BERTH, BERTH * 2.5]) for (let i = 0; i < q.hull.length; i++) {
      const H = q.hull, c = H[i], u = H[(i + H.length - 1) % H.length], v = H[(i + 1) % H.length];
      const lu = dist(u, c) || 1, lv = dist(c, v) || 1;
      let nx = (c[1] - u[1]) / lu + (v[1] - c[1]) / lv, nz = -(c[0] - u[0]) / lu - (v[0] - c[0]) / lv;
      const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const n: XZ = [c[0] + nx * out * 1.42, c[1] + nz * out * 1.42];
      if (!this.in(n, 1) && S.free(n, 0.5)) nodes.push(n);
    }
    for (const strict of [true, false]) {
      const N = nodes.length, cost = new Array<number>(N).fill(Infinity), prev = new Array<number>(N).fill(-1), done = new Array<boolean>(N).fill(false);
      cost[0] = 0;
      for (;;) {
        let u = -1;
        for (let k = 0; k < N; k++) if (!done[k] && cost[k] < (u < 0 ? Infinity : cost[u])) u = k;
        if (u < 0 || u === 1) break;
        done[u] = true;
        for (let v = 1; v < N; v++) {
          const c = cost[u] + dist(nodes[u], nodes[v]);
          if (done[v] || c >= cost[v]) continue;
          if (by.some((q) => this.hit(q, nodes[u], nodes[v], m)) || (strict && !S.open(nodes[u], nodes[v]))) continue;
          cost[v] = c; prev[v] = u;
        }
      }
      if (cost[1] < Infinity) { const way = [B]; for (let k = prev[1]; k >= 0; k = prev[k]) way.unshift(nodes[k]); return way; }
      if (strict) { const g = this.grid(A, B, pit, S); if (g) return g; }
    }
    return undefined;
  }

  private grid(A: XZ, B: XZ, pit: Pit, S: Surround): XZ[] | undefined {
    const b = grow(boundsOf([A, B, [pit.box.minX, pit.box.minZ], [pit.box.maxX, pit.box.maxZ]]), 30), cell = Math.max(1, Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 140);
    const nx = Math.ceil((b.maxX - b.minX) / cell) + 1, nz = Math.ceil((b.maxZ - b.minZ) / cell) + 1, N = nx * nz;
    const at = (c: number): XZ => [b.minX + (c % nx) * cell, b.minZ + Math.floor(c / nx) * cell];
    const id = (p: XZ) => Math.round((p[1] - b.minZ) / cell) * nx + Math.round((p[0] - b.minX) / cell);
    const s = id(A), g = id(B), cost = new Float32Array(N).fill(Infinity), prev = new Int32Array(N), state = new Uint8Array(N), shut = new Uint8Array(N);
    const open = (c: number) => c === g || c === s || (state[c] ||= this.in(at(c), 1.2) || !S.free(at(c), 0.5) ? 2 : 1) === 1;
    const heap: [number, number][] = [[0, s]];
    cost[s] = 0;
    while (heap.length) {
      let top = 0;
      for (let k = 1; k < heap.length; k++) if (heap[k][0] < heap[top][0]) top = k;
      const [, c] = heap[top]; heap[top] = heap[heap.length - 1]; heap.pop();
      if (shut[c]) continue;
      if (c === g) break;
      shut[c] = 1;
      const x = c % nx, z = (c / nx) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dz) || x + dx < 0 || z + dz < 0 || x + dx >= nx || z + dz >= nz) continue;
        const o = c + dz * nx + dx, v = cost[c] + (dx && dz ? 1.414 : 1) * cell;
        if (shut[o] || v >= cost[o] - 1e-3 || !open(o)) continue;
        cost[o] = v; prev[o] = c; heap.push([v + dist(at(o), B), o]);
      }
    }
    if (cost[g] === Infinity) return undefined;
    const pts: XZ[] = [B];
    if (s !== g) for (let c = prev[g]; c !== s; c = prev[c]) pts.unshift(at(c));
    pts.unshift(A);
    const clear = (p: XZ, q: XZ) => { const n = Math.ceil(dist(p, q)); for (let k = 1; k < n; k++) { const e = lerp(p, q, k / n); if (this.in(e, 1) || !S.free(e, 0.4)) return false; } return !this.crosses(p, q) && S.open(p, q); };
    const out = [A];
    for (let i = 0; i < pts.length - 1; ) { let j = i + 1; while (j + 1 < pts.length && clear(pts[i], pts[j + 1])) j++; out.push(pts[j]); i = j; }
    return this.along(out) ? undefined : out;
  }
}
