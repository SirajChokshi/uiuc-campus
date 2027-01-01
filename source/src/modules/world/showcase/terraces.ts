
import { runAt, type LaidTerrace, type Run } from '../../../core/building-terraces.ts';
import type { XZ } from '../../../core/data.ts';
import type { Out } from '../build-roads.ts';
import { cellOf, cellY, inCell, inside, pieces, ringX, without, type Cell } from '../cuts/shape.ts';
import type { Mesh } from '../mesh.ts';
import type { GroundHit, Model } from '../model.ts';
import { L, surf, surfaceOf, type Surf } from '../surfaces.ts';
import { Grid, area, bbox, clamp, dist, edgeDist, hash2, inPoly, inRing, lerp, obb } from '../util.ts';

type Kind = 'top' | 'steps' | 'ramp';
interface Body { t: Built; kind: Kind; ring: XZ[]; cells: Cell[]; run?: Run; n?: number; rail: boolean; y0: number; y1: number }
interface Built { src: LaidTerrace; y: number; s: Surf; u: XZ; bodies: Body[]; at: XZ; edges?: Edge[]; walks: XZ[][] }
interface Edge { body: Body; a: XZ; b: XZ; nx: number; nz: number; hi: [number, number]; lo: [number, number];   open: boolean; wall: boolean; riser: boolean;   by?: Body }

const THICK = 0.28, CAP = 0.07, OVER = 0.03, RAIL = 0.9;
const WALL: Record<string, [number, number, number, number]> = {
  concrete: [L.concrete, 0xffffff, L.concrete, 0xffffff], brick: [L.brick, 0xffffff, L.cast, 0xffffff], stone: [L.cast, 0xf2e8d6, L.cast, 0xffffff],
  rubble: [L.cast, 0xf0e2c8, L.cast, 0xfff4e0], block: [L.concrete, 0xd8c8b0, L.concrete, 0xe0d2bc],
};

const bodyY = (b: Body, x: number, z: number) => {
  if (!b.run || b.y0 === b.y1) return b.y1;
  const r = b.run;
  return lerp(b.y0, b.y1, clamp(((x - r.a[0]) * r.u[0] + (z - r.a[1]) * r.u[1]) / r.len, 0, 1));
};

export class Terraces {
  readonly list: Built[] = [];
  private grid = new Grid<Body>(16);
  private M: Model;
  constructor(M: Model, src: readonly LaidTerrace[]) {
    this.M = M;
    const byId = new Map<string, Built>();
    for (const s of src) {
      const hs: number[] = [];
      s.ring.forEach((a, i) => { const b = s.ring[(i + 1) % s.ring.length], n = Math.max(1, Math.ceil(dist(a, b) / 2)); for (let k = 0; k < n; k++) hs.push(this.grade(lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n))); });
      const mean = hs.reduce((p, q) => p + q, 0) / hs.length, below = s.on ? byId.get(s.on) : undefined;
      const first = s.steps[0]?.a ?? s.climbs[0]?.parts[0].a, base = first ? this.grade(first[0], first[1]) : mean;
      const y = below ? below.y + s.height - below.src.height : Math.max(base + s.height, Math.max(...hs) + 0.08);
      const o = obb(s.ring), t: Built = { src: s, y, s: surfaceOf(s.surface, surf('grass')), u: [o.ux, o.uz], bodies: [], at: s.ring[0], walks: [] };
      const foot = (p: XZ) => (below ? below.y : this.grade(p[0], p[1]));
      const holes = [...s.steps.filter((q) => !q.outside).map((q) => cellOf(q.ring, 0)), ...src.filter((q) => q.on === s.id).flatMap((q) => pieces(q.ring).map((r) => cellOf(r, 0)))];
      const cells = pieces(s.ring).flatMap((r) => without(holes, r.map((p) => [p[0], p[1]]))).map((r) => cellOf(r as XZ[], y));
      const top: Body = { t, kind: 'top', ring: ringX(s.ring), cells, rail: s.rail, y0: y, y1: y };
      t.bodies.push(top);
      const laid: Cell[] = [];
      for (const w of s.walks) for (const c of cells) {
        const p = inside(c.planes, w.map((v) => [v[0], v[1]]));
        if (p.length < 3) continue;
        for (const q of without(laid, p)) if (Math.abs(area(q as XZ[])) > 0.01) { t.walks.push(q as XZ[]); laid.push(cellOf(q as XZ[], y)); }
      }
      for (const q of s.steps) {
        const y0 = Math.min(foot(q.a), y - 0.08);
        t.bodies.push({ t, kind: 'steps', ring: ringX(q.ring), cells: [cellOf(q.ring, y0, y, q.a, q.u, q.len)], run: q, n: q.n, rail: q.rail, y0, y1: y });
      }
      for (const c of s.climbs) {
        const total = c.parts.reduce((p, q) => p + q.len, 0), y0 = Math.min(foot(c.parts[0].a), y - 0.08);
        let done = 0;
        for (const q of c.parts) {
          const a = lerp(y0, y, done / total), b = lerp(y0, y, (done += q.len) / total);
          t.bodies.push(q.flat ? { t, kind: 'ramp', ring: ringX(q.ring), cells: [cellOf(q.ring, a)], rail: c.rail, y0: a, y1: a }
            : { t, kind: 'ramp', ring: ringX(q.ring), cells: [cellOf(q.ring, a, b, q.a, q.u, q.len)], run: q, rail: c.rail, y0: a, y1: b });
        }
      }
      for (const b of t.bodies) this.grid.addB(b, bbox(b.ring), 1);
      byId.set(s.id, t); this.list.push(t);
    }
  }
  private grade(x: number, z: number) { return this.M.t.at(x, z); }

  at(x: number, z: number): Body | undefined {
    const l = this.grid.at(x, z);
    let hit: Body | undefined, y = -Infinity;
    for (let i = 0; i < l.length; i++) for (const c of l[i].cells) if (inCell(c, x, z)) { const v = cellY(c, x, z); if (v > y) { y = v; hit = l[i]; } }
    return hit;
  }
  floor(x: number, z: number) { const b = this.at(x, z); return b ? bodyY(b, x, z) : NaN; }
  key(b: Body, x: number, z: number) {
    if (b.kind !== 'top') return 'concrete';
    if (b.t.walks.some((w) => inRing(w, x, z))) return 'sidewalk';
    return b.t.s.key === 'grass' && edgeDist([b.ring], x, z) < THICK + 0.1 ? 'concrete' : b.t.s.key;
  }

  edges(t: Built): Edge[] {
    if (t.edges) return t.edges;
    const out: Edge[] = (t.edges = []);
    for (const body of t.bodies) {
      const box = bbox(body.ring), near = this.grid.box(box.minX - 1, box.minZ - 1, box.maxX + 1, box.maxZ + 1).filter((o) => o !== body);
      const lines: [XZ, XZ][] = [];
      const loop = (r: XZ[], flip = false) => r.forEach((a, i) => { const b = r[(i + 1) % r.length]; lines.push(flip ? [b, a] : [a, b]); });
      loop(body.ring);
      if (body.kind === 'top') for (const o of t.bodies) if (o.kind === 'steps' && inRing(body.ring, ...runAt(o.run!, o.run!.len / 2, 0))) loop(o.ring, true);
      for (const [a, b] of lines) {
        const len = dist(a, b);
        if (len < 0.02) continue;
        const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, nx = uz, nz = -ux;
        const cuts = [0, len];
        for (const o of near) for (const p of o.ring) { const s = (p[0] - a[0]) * ux + (p[1] - a[1]) * uz; if (s > 0.02 && s < len - 0.02 && Math.abs((p[0] - a[0]) * nx + (p[1] - a[1]) * nz) < 0.3) cuts.push(s); }
        cuts.sort((p, q) => p - q);
        const P = (s: number, d = 0): XZ => [a[0] + ux * s + nx * d, a[1] + uz * s + nz * d];
        const spans: { s0: number; s1: number; o?: Body; k: number }[] = [];
        for (let i = 1; i < cuts.length; i++) {
          if (cuts[i] - cuts[i - 1] < 0.02) continue;
          const n = Math.ceil((cuts[i] - cuts[i - 1]) / (body.kind === 'top' ? 1 : 3));
          for (let k = 0; k < n; k++) {
            const s0 = lerp(cuts[i - 1], cuts[i], k / n), s1 = lerp(cuts[i - 1], cuts[i], (k + 1) / n), m = (s0 + s1) / 2, [ix, iz] = P(m, -0.05), [ox, oz] = P(m, 0.06);
            if (body.kind === 'top' && !body.cells.some((c) => inCell(c, ix, iz, 0.01))) continue;
            const o = this.at(ox, oz), hi = bodyY(body, ...P(m)), lo = o ? bodyY(o, ox, oz) : this.grade(ox, oz);
            if (o === body || (o && hi - lo < 0.04)) continue;
            const kind = o ? 1 : this.roofed(ox + nx * 0.5, oz + nz * 0.5) ? 2 : 0, prev = spans[spans.length - 1];
            if (prev && prev.o === o && prev.k === kind && Math.abs(prev.s1 - s0) < 0.03) prev.s1 = s1; else spans.push({ s0, s1, o, k: kind });
          }
        }
        for (const { s0, s1, o, k } of spans) {
          const A = P(s0), B = P(s1), low = (s: number) => (o ? bodyY(o, ...P(s, 0.06)) : this.grade(...P(s)));
          const r = body.run, across = !!r && Math.abs(r.u[0] * nx + r.u[1] * nz) > 0.7;
          out.push({ body, a: A, b: B, nx, nz, hi: [bodyY(body, ...A), bodyY(body, ...B)], ...(o?.kind === 'steps' && { by: o }), lo: [low(s0), low(s1)], open: k !== 2, wall: body.kind === 'top' && k !== 2, riser: body.kind === 'steps' && across });
        }
      }
    }
    return out;
  }
  private roofs?: XZ[][][];
  private roofed(x: number, z: number) {
    this.roofs ??= this.M.input.buildings.filter((b) => b.polygon?.[0]?.length >= 3).map((b) => b.polygon).filter((p) => { const q = bbox(p[0]); return this.list.some(({ src: { b } }) => q.minX < b.maxX + 2 && q.maxX > b.minX - 2 && q.minZ < b.maxZ + 2 && q.maxZ > b.minZ - 2); });
    return this.roofs.some((p) => inPoly(p, x, z));
  }
}

const built = new WeakMap<Model, Terraces>();
export const terracesOf = (M: Model) => built.get(M);

export function raiseTerraces(M: Model, src: readonly LaidTerrace[] | undefined) {
  if (!src?.length) return;
  const T = new Terraces(M, src), plain = M.ground.bind(M), hit: GroundHit = { y: 0, key: '', st: undefined };
  built.set(M, T);
  M.ground = (x, z, near) => {
    const b = T.at(x, z);
    if (!b) return plain(x, z, near);
    hit.y = Math.max(bodyY(b, x, z), M.t.at(x, z)); hit.key = T.key(b, x, z);
    return hit;
  };
  M.F.clear((it) => !!it.inferred && !/sign$/.test(it.kind) && (!!T.at(it.x, it.z) || [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].some(([u, v]) => T.at(it.x + u, it.z + v))));
}

type V = number[];
function wallFace(m: Mesh, a: V, b: V, c: V, d: V, nx: number, _ny: number, nz: number, [u0, , u1]: number[]) {
  const l = Math.hypot(nx, nz) || 1, k = m.n;
  [[a, u0], [b, u1], [c, u1], [d, u0]].forEach(([p, u]) => { const q = p as V; m.v(q[0], q[1], q[2], nx / l, 0, nz / l, u as number, q[1]); });
  if ((b[0] - a[0]) * nz - (b[2] - a[2]) * nx > 0) m.idx.push(k, k + 1, k + 2, k, k + 2, k + 3); else m.idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
}
function prism(m: Mesh, r: XZ[], lo: (p: XZ) => number, hi: (p: XZ) => number, under = false) {
  const q = ringX(r);
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length], l = dist(a, b);
    if (l < 1e-4) continue;
    const s = a[0] * ((b[0] - a[0]) / l) + a[1] * ((b[1] - a[1]) / l);
    wallFace(m, [a[0], lo(a), a[1]], [b[0], lo(b), b[1]], [b[0], hi(b), b[1]], [a[0], hi(a), a[1]], b[1] - a[1], 0, a[0] - b[0], [s, lo(a), s + l, hi(a)]);
  }
  lid(m, q, hi, 1);
  if (under) lid(m, q, lo, -1);
}
function lid(m: Mesh, q: XZ[], y: (p: XZ) => number, d: number, u: XZ = [1, 0], n: V = [0, d, 0]) {
  const k = m.n;
  for (const p of q) m.v(p[0], y(p), p[1], n[0], n[1], n[2], p[0] * u[0] + p[1] * u[1], p[1] * u[0] - p[0] * u[1]);
  for (let i = 1; i < q.length - 1; i++) {
    if (d > 0) m.up(k, k + i, k + i + 1);
    else { const j = m.idx.length; m.up(k, k + i, k + i + 1); if (m.idx.length > j) [m.idx[j + 1], m.idx[j + 2]] = [m.idx[j + 2], m.idx[j + 1]]; }
  }
}
function strip(e: Edge, s0: number, s1: number, d0: number, d1: number): XZ[] {
  const l = dist(e.a, e.b), ux = (e.b[0] - e.a[0]) / l, uz = (e.b[1] - e.a[1]) / l, P = (s: number, d: number): XZ => [e.a[0] + ux * s + e.nx * d, e.a[1] + uz * s + e.nz * d];
  return [P(s0, d1), P(s1, d1), P(s1, d0), P(s0, d0)];
}
const face = (m: Mesh, e: Edge, lo: [number, number], hi: [number, number]) => {
  const l = dist(e.a, e.b), s = (e.a[0] * (e.b[0] - e.a[0]) + e.a[1] * (e.b[1] - e.a[1])) / l;
  wallFace(m, [e.a[0], lo[0], e.a[1]], [e.b[0], lo[1], e.b[1]], [e.b[0], hi[1], e.b[1]], [e.a[0], hi[0], e.a[1]], e.nx, 0, e.nz, [s, lo[0], s + l, hi[0]]);
};
const slopeN = (b: Body): V => { if (!b.run) return [0, 1, 0]; const s = (b.y1 - b.y0) / b.run.len, n = Math.hypot(1, s); return [(-s * b.run.u[0]) / n, 1 / n, (-s * b.run.u[1]) / n]; };

function bar(m: Mesh, a: V, b: V, w = 0.04) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], h = Math.hypot(dx, dz), l = Math.hypot(h, dy);
  if (l < 1e-3) return;
  const sx = h > 1e-3 ? -dz / h : 1, sz = h > 1e-3 ? dx / h : 0, r = w / 2;
  const S = [sx * r, 0, sz * r], U = h > 1e-3 ? [(-dx / h) * (dy / l) * r, (h / l) * r, (-dz / h) * (dy / l) * r] : [0, 0, r];
  const C = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => [S[0] * i + U[0] * j, S[1] * i + U[1] * j, S[2] * i + U[2] * j]);
  const add = (p: V, c: V) => [p[0] + c[0], p[1] + c[1], p[2] + c[2]];
  for (let i = 0; i < 4; i++) { const c = C[i], d = C[(i + 1) % 4]; m.faceTo(add(a, c), add(b, c), add(b, d), add(a, d), c[0] + d[0], c[1] + d[1], c[2] + d[2]); }
}
function railing(m: Mesh, a: V, b: V, lod: number, pickets: boolean) {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (l < 0.3) return;
  const at = (t: number, y: number) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) + y, lerp(a[2], b[2], t)];
  m.use(L.metal, 0x2a2c2e, 1, 0);
  bar(m, at(0, RAIL), at(1, RAIL), 0.045);
  if (!lod) bar(m, at(0, pickets ? 0.12 : 0.45), at(1, pickets ? 0.12 : 0.45), 0.03);
  const n = Math.max(1, Math.ceil(l / (lod ? 4 : 1.8)));
  for (let i = 0; i <= n; i++) bar(m, at(i / n, -0.05), at(i / n, RAIL), 0.045);
  if (pickets && !lod) { const k = Math.round(l / 0.2); for (let i = 1; i < k; i++) bar(m, at(i / k, 0.12), at(i / k, RAIL), 0.018); }
}

function railOf(e: Edge): [V, V] | undefined {
  const b = e.body, q = e.by;
  if (q) {
    if (!q.rail || Math.abs(q.run!.u[0] * e.nx + q.run!.u[1] * e.nz) > 0.7) return undefined;
    const up = (q.y1 - q.y0) / q.n!;
    return [[e.a[0] + e.nx * 0.08, e.lo[0] + up, e.a[1] + e.nz * 0.08], [e.b[0] + e.nx * 0.08, e.lo[1] + up, e.b[1] + e.nz * 0.08]];
  }
  if (!b.rail || !e.open || e.riser || (b.kind === 'ramp' && b.run && Math.abs(b.run.u[0] * e.nx + b.run.u[1] * e.nz) > 0.7)) return undefined;
  const d = b.kind === 'top' ? THICK / 2 : 0.08, up = b.kind === 'top' ? b.t.src.lip : b.kind === 'steps' ? (b.y1 - b.y0) / b.n! : 0;
  return [[e.a[0] - e.nx * d, e.hi[0] + up, e.a[1] - e.nz * d], [e.b[0] - e.nx * d, e.hi[1] + up, e.b[1] - e.nz * d]];
}

function coursing(m: Mesh, e: Edge, lo: number, hi: number, kind: string, k: number) {
  const l = dist(e.a, e.b), rubble = kind === 'rubble', rows = Math.max(1, Math.round((hi - lo) / ((rubble ? 0.17 : 0.2) * k))), h = (hi - lo) / rows, [layer, tint] = WALL[kind];
  for (let r = 0; r < rows; r++) {
    let s = 0, i = 0;
    while (s < l - 0.02) {
      const H = hash2(Math.round(e.a[0] * 7) + r, Math.round(e.a[1] * 7) + i, 11);
      let w = (rubble ? 0.35 + H * 0.6 : i === 0 && r % 2 ? 0.25 : 0.5) * k;
      if (l - s - w < 0.15) w = l - s;
      const g = 0.008, y0 = lo + r * h + g, y1 = lo + (r + 1) * h - g;
      m.use(layer, tint, 0.88 + ((H * 13) % 1) * 0.22, 0);
      const q = strip(e, s + g, s + w - g, 0, 0.015 + (rubble ? ((H * 7) % 1) * 0.02 : 0));
      face(m, { ...e, a: q[0], b: q[1] }, [y0, y0], [y1, y1]);
      lid(m, q, () => y1, 1);
      s += w; i++;
    }
  }
}

function draw(T: Terraces, t: Built, o: Out) {
  const { g, lod } = o, far = lod >= 2, m = far ? g : o.s, src = t.src, [wl, wt, cl, ct] = WALL[src.wall] ?? WALL.concrete, sink = far ? g.sink : 0, top = t.y - sink;
  const capY = top + src.lip, edges = T.edges(t);
  for (const b of t.bodies) {
    if (b.kind === 'top') {
      g.use(t.s.layer, t.s.tint, 1, 2);
      for (const c of b.cells) lid(g, c.ring, () => top, 1, t.u);
      g.use(L.sidewalk, 0xffffff, 1, 3);
      for (const w of t.walks) lid(g, w, () => top + 0.006, 1, t.u);
    } else if (b.kind === 'ramp') {
      g.use(L.concrete, 0xffffff, 1, 2);
      lid(g, b.ring, (p) => bodyY(b, p[0], p[1]) - sink, 1, b.run?.u ?? t.u, slopeN(b));
    } else {
      const r = b.run!, n = b.n!, d = r.len / n, h = (b.y1 - b.y0) / n;
      for (let i = 0; i < (far ? 1 : n); i++) {
        const d0 = i * d, d1 = far ? r.len : d0 + d, y = b.y0 + (i + 1) * h - sink, Y = (s: number) => (far ? lerp(b.y0, b.y1, s / r.len) - sink : y);
        const q = [runAt(r, d0, -r.half), runAt(r, d1, -r.half), runAt(r, d1, r.half), runAt(r, d0, r.half)];
        g.use(L.concrete, 0xffffff, 1.02, 2);
        lid(g, q, (p) => Y((p[0] - r.a[0]) * r.u[0] + (p[1] - r.a[1]) * r.u[1]), 1, r.u, far ? slopeN(b) : [0, 1, 0]);
        if (far) break;
        const A = q[0], B = q[3], base = i ? y - h : y - h - 0.3;
        m.use(L.concrete, 0xffffff, 0.82, 0);
        wallFace(m, [A[0], base, A[1]], [B[0], base, B[1]], [B[0], y, B[1]], [A[0], y, A[1]], -r.u[0], 0, -r.u[1], [0, base, r.half * 2, y]);
        if (!lod) {
          m.use(L.concrete, 0xffffff, 1.08, 0);
          prism(m, [runAt(r, d0 - 0.025, -r.half), runAt(r, d0, -r.half), runAt(r, d0, r.half), runAt(r, d0 - 0.025, r.half)], () => y - 0.04, () => y, true);
        }
      }
    }
  }
  const piers: XZ[] = [];
  const skin = edges.reduce((s, e) => s + (e.wall ? dist(e.a, e.b) * (capY - Math.min(...e.lo)) : 0), 0), coarse = Math.max(1, Math.sqrt(skin / 30));
  for (const e of edges) {
    const b = e.body, l = dist(e.a, e.b), lo: [number, number] = [e.lo[0] - sink - (far ? 0.6 : 0.3), e.lo[1] - sink - (far ? 0.6 : 0.3)];
    if (e.riser) continue;
    if (b.kind === 'steps') {
      const r = b.run!, n = b.n!, d = r.len / n, h = (b.y1 - b.y0) / n, s0 = (e.a[0] - r.a[0]) * r.u[0] + (e.a[1] - r.a[1]) * r.u[1], s1 = (e.b[0] - r.a[0]) * r.u[0] + (e.b[1] - r.a[1]) * r.u[1];
      m.use(wl, wt, 0.92, far ? 2 : 0);
      if (far) face(m, e, lo, [e.hi[0] - sink, e.hi[1] - sink]);
      else for (let i = 0; i < n; i++) {
        const a = Math.max(i * d, Math.min(s0, s1)), c = Math.min((i + 1) * d, Math.max(s0, s1));
        if (c - a < 0.01) continue;
        const P = (s: number): XZ => [lerp(e.a[0], e.b[0], (s - s0) / (s1 - s0)), lerp(e.a[1], e.b[1], (s - s0) / (s1 - s0))], y = b.y0 + (i + 1) * h;
        face(m, { ...e, a: P(a), b: P(c) }, [Math.min(...lo), Math.min(...lo)], [y, y]);
      }
    } else if (b.kind === 'ramp') {
      m.use(wl, wt, 0.92, far ? 2 : 0);
      face(m, e, lo, [e.hi[0] - sink, e.hi[1] - sink]);
    } else if (!e.wall || far) {
      m.use(wl, wt, 0.92, far ? 2 : 0);
      face(m, e, lo, [capY, capY]);
    } else {
      const coursed = !lod && (src.wall === 'rubble' || src.wall === 'block'), neck = capY - CAP;
      m.use(wl, wt, coursed ? 0.7 : 0.95, 0);
      face(m, e, lo, [neck, neck]);
      if (coursed) coursing(m, e, Math.min(...e.lo) - 0.05, neck, src.wall, coarse);
      m.use(cl, ct, 1.05, 0);
      const ext = lod ? 0 : OVER;
      prism(m, strip(e, -ext, l + ext, -THICK, ext), () => neck, () => capY, !lod);
      if (src.piers) for (const s of [0.3, l - 0.3]) {
        if (l < 1.2) break;
        const [c] = strip(e, s, s, -0.2, -0.2);
        if (piers.some((p) => dist(p, c) < 1)) continue;
        piers.push(c);
        const sq = (w: number): XZ[] => strip(e, s - w, s + w, -0.2 - w, -0.2 + w);
        m.use(wl, wt, 0.97, 0); prism(m, sq(0.28), () => Math.min(...lo), () => capY + 0.25);
        m.use(cl, ct, 1.08, 0); prism(m, sq(0.33), () => capY + 0.25, () => capY + 0.34, !lod);
      }
    }
    const R = !far && railOf(e);
    if (R) railing(m, R[0], R[1], lod, b.kind === 'top');
  }
}

export function drawTerraces(o: Out, M: Model, mine: (x: number, z: number) => boolean) {
  const T = built.get(M);
  if (T) for (const t of T.list) if (mine(t.at[0], t.at[1])) draw(T, t, o);
}

export function terraceSolids(M: Model) {
  const T = built.get(M);
  if (!T) return [];
  return T.list.map((t) => {
    const v: number[] = [], i: number[] = [], rv: number[] = [], ri: number[] = [];
    const quad = (V: number[], I: number[], a: V, b: V, c: V, d: V) => { const k = V.length / 3; V.push(...a, ...b, ...c, ...d); I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    for (const b of t.bodies) for (const c of b.cells) {
      const k = v.length / 3;
      for (const p of c.ring) v.push(p[0], cellY(c, p[0], p[1]), p[1]);
      for (let j = 1; j < c.ring.length - 1; j++) i.push(k, k + j + 1, k + j);
    }
    for (const e of T.edges(t)) {
      if (e.riser) continue;
      const up = e.wall ? t.src.lip : 0;
      quad(v, i, [e.a[0], e.lo[0] - 0.5, e.a[1]], [e.b[0], e.lo[1] - 0.5, e.b[1]], [e.b[0], e.hi[1] + up, e.b[1]], [e.a[0], e.hi[0] + up, e.a[1]]);
      if (up > 0.1) { const q = strip(e, 0, dist(e.a, e.b), -THICK, 0).map((p) => [p[0], t.y + up, p[1]]); quad(v, i, q[0], q[1], q[2], q[3]); }
      const R = railOf(e);
      if (R) quad(rv, ri, R[0], R[1], [R[1][0], R[1][1] + RAIL, R[1][2]], [R[0][0], R[0][1] + RAIL, R[0][2]]);
    }
    return { x: t.at[0], z: t.at[1], id: t.src.id, v, i, rv, ri };
  });
}
