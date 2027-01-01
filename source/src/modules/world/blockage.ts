import type { Bounds, Building, Road, XZ } from '../../core/data.ts';
import type { Edge, GNode, Graph } from './graph.ts';
import { Grid, Line, bbox, clamp, inPoly } from './util.ts';

export type Cut = [s0: number, s1: number];

const HALF = 1.1, TALL = 2.2, LONG = 2;
const STOP = 3;

interface Way { p: XZ[]; w: number; e0: number; e1: number }
interface Mass { poly: XZ[][]; b: Bounds;   under: number; carves: boolean; ways: Way[] }

const isPassage = (r: Road) => (r.tags?.tunnel === 'building_passage' || r.tags?.covered === 'yes') && !r.bridge && r.tags.indoor !== 'yes' && !(Number(r.layer ?? 0) > 0) && r.points?.length > 1;
const inside = (m: { poly: XZ[][]; b: Bounds }, x: number, z: number) => x >= m.b.minX && x <= m.b.maxX && z >= m.b.minZ && z <= m.b.maxZ && inPoly(m.poly, x, z);
const valid = (p?: XZ[][]) => (p?.[0]?.length ?? 0) >= 3;

const open = (b: Building) => /canopy|^roof$|carport|shelter|gazebo/i.test(b.kind ?? '');

function massesOf(b: Building): Mass[] {
  if (open(b) || b.openings?.length) return [];
  const height = b.height > 0.5 ? b.height : Math.max(1, b.levels || 1) * 3.5;
  const mass = (poly: XZ[][], lo: number, hi: number, kind = ''): Mass => ({
    poly, b: bbox(poly[0]), under: lo < 0.5 || !Number.isFinite(b.baseY) ? -Infinity : b.baseY + lo, ways: [],
    carves: lo < 2.25 && hi - lo > 2.6 && !/chimney|smokestack|silo|spire|cupola|penthouse|_tower|turret/.test(kind),
  });
  const parts = (b.parts ?? []).filter((p) => valid(p?.polygon) && p.height > Math.max(0, p.minHeight || 0) + 0.3);
  if (!parts.length) return [mass(b.polygon, 0, height)];
  const solid = parts.filter((p) => String(p.kind ?? '').toLowerCase() !== 'porch');
  const out = solid.map((p) => mass(p.polygon, Math.max(0, p.minHeight || 0), p.height, String(p.kind ?? '').toLowerCase()));
  const bb = bbox(b.polygon[0]), n = 14;
  let tot = 0, cov = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = bb.minX + ((i + 0.5) / n) * (bb.maxX - bb.minX), z = bb.minZ + ((j + 0.5) / n) * (bb.maxZ - bb.minZ);
    if (!inPoly(b.polygon, x, z)) continue;
    tot++;
    if (parts.some((p) => inPoly(p.polygon, x, z))) cov++;
  }
  if (cov / (tot || 1) < 0.5 || !solid.length) out.push(mass(b.polygon, 0, height));
  return out;
}

function carve(m: Mass, passages: { line: Line; w: number }[]) {
  if (!m.carves) return;
  for (const { line, w } of passages) {
    let run = 0;
    const n = Math.max(4, Math.ceil(line.len / 0.25));
    for (let i = 0; i < n; i++) if (inside(m, ...line.pt(((i + 0.5) / n) * line.len))) run += line.len / n;
    const P = line.p, a = P[0], z = P[P.length - 1], shut = [inside(m, ...a), inside(m, ...z)];
    const joins = (p: XZ) => passages.some((o) => o.line !== line && o.line.probeAll(p[0], p[1]).d < 1.5);
    if (run < 0.2 || (run < 0.8 && !joins(shut[0] ? a : z))) continue;
    const ext = (k: number) => (shut[k] ? w : Math.max(4, w * 3));
    m.ways.push({ p: P, w, e0: ext(0), e1: ext(1) });
  }
}

function carved(m: Mass, x: number, z: number) {
  for (const { p, w, e0, e1 } of m.ways) for (let k = 1; k < p.length; k++) {
    const [ax, az] = p[k - 1], [bx, bz] = p[k], l = Math.hypot(bx - ax, bz - az) || 1e-9, dx = (bx - ax) / l, dz = (bz - az) / l;
    const t = (x - ax) * dx + (z - az) * dz;
    if (Math.abs((z - az) * dx - (x - ax) * dz) <= w && t >= -(k === 1 ? e0 : w / 2) && t <= l + (k === p.length - 1 ? e1 : w / 2)) return true;
  }
  return false;
}

type Wall = [XZ, XZ];

function outline(m: Mass, f: (p: XZ, q: XZ) => void) {
  for (const r of m.poly) for (let i = 0; i < r.length; i++) {
    const a = r[i], c = r[(i + 1) % r.length];
    if (!m.ways.length) { f(a, c); continue; }
    const n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.5)), at = (k: number): XZ => [a[0] + ((c[0] - a[0]) * k) / n, a[1] + ((c[1] - a[1]) * k) / n];
    let from = -1;
    for (let k = 0; k <= n; k++) {
      const up = k < n && !carved(m, ...at(k + 0.5));
      if (up && from < 0) from = k;
      else if (!up && from >= 0) { f(at(from), at(k)); from = -1; }
    }
  }
}

export function blockages(g: Graph, roads: Road[], buildings: Building[], ground: (x: number, z: number) => number, skip: ReadonlySet<string> = new Set()): Map<Edge, Cut> {
  const lots = new Grid<{ b: Building; bb: Bounds; done?: { m: Mass; walls: Wall[] }[] }>(32);
  const ways = new Grid<{ line: Line; w: number }>(32);
  for (const b of buildings) if (b && valid(b.polygon) && !skip.has(b.id)) { const bb = bbox(b.polygon[0]); lots.addB({ b, bb }, bb); }
  for (const road of roads) if (road && isPassage(road)) {
    const half = (road.width || 2) / 2, w = /^(footway|path|steps|cycleway|rail)$/.test(road.kind) ? clamp(half + 0.3, 1.1, 7) : clamp(half, 1.8, 7);
    ways.addB({ line: new Line(road.points), w }, bbox(road.points));
  }
  const meet = (a: Bounds, b: Bounds, m: number) => a.minX < b.maxX + m && a.maxX > b.minX - m && a.minZ < b.maxZ + m && a.maxZ > b.minZ - m;
  const STEP = 1, BIN = 0.25;
  const out = new Map<Edge, Cut>();
  for (const e of g.edges) {
    if (e.kind !== 'service' || e.hidden || e.bridge) continue;
    const L = e.line, bb = bbox(L.p);
    const W = Math.max(HALF + BIN, Math.min(e.hw, HALF + 2));
    const walls: Wall[] = [];
    const masses: Mass[] = [];
    for (const l of lots.box(bb.minX - W, bb.minZ - W, bb.maxX + W, bb.maxZ + W)) {
      if (!meet(l.bb, bb, W)) continue;
      l.done ??= massesOf(l.b).map((m) => {
        if (m.carves) carve(m, ways.box(m.b.minX - 2, m.b.minZ - 2, m.b.maxX + 2, m.b.maxZ + 2));
        const own: Wall[] = [];
        outline(m, (p, q) => own.push([p, q]));
        return { m, walls: own };
      });
      for (const q of l.done) if (meet(q.m.b, bb, W) && !(q.m.under >= ground(...q.m.poly[0][0]) + TALL)) { masses.push(q.m); walls.push(...q.walls); }
    }
    if (!masses.length) continue;
    const local = new Grid<Wall>(8);
    for (const w of walls) local.add(w, Math.min(w[0][0], w[1][0]), Math.min(w[0][1], w[1][1]), Math.max(w[0][0], w[1][0]), Math.max(w[0][1], w[1][1]));
    const n = Math.max(1, Math.ceil(L.len / STEP)), ds = L.len / n, bins = Math.round((2 * W) / BIN), lane = Math.ceil((2 * HALF) / BIN);
    const rows: (Uint8Array | null)[] = new Array(n + 1).fill(null);
    let any = false;
    for (let i = 0; i <= n; i++) {
      const [x, z, dx, dz] = L.at(i * ds);
      if (!masses.some((q) => x > q.b.minX - W && x < q.b.maxX + W && z > q.b.minZ - W && z < q.b.maxZ + W)) continue;
      if (!local.some(x, z, W, () => true) && !masses.some((q) => inside(q, x, z))) continue;
      const row = new Uint8Array(bins);
      const mark = (o0: number, o1: number) => { any = true; rows[i] = row; for (let k = Math.max(0, Math.floor(o0 / BIN)); k <= Math.min(bins - 1, Math.floor(o1 / BIN)); k++) row[k] = 1; };
      for (const [p, q] of local.near(x, z, W + 1)) {
        const ua = (p[0] - x) * dx + (p[1] - z) * dz, du = (q[0] - p[0]) * dx + (q[1] - p[1]) * dz;
        const uo = (p[1] - z) * dx - (p[0] - x) * dz + W, dv = (q[1] - p[1]) * dx - (q[0] - p[0]) * dz;
        let t0 = 0, t1 = 1;
        if (Math.abs(du) < 1e-9) { if (Math.abs(ua) > ds / 2) continue; } else {
          const a = (-ds / 2 - ua) / du, b = (ds / 2 - ua) / du;
          t0 = Math.max(0, Math.min(a, b)); t1 = Math.min(1, Math.max(a, b));
          if (t0 > t1) continue;
        }
        const o0 = uo + dv * t0, o1 = uo + dv * t1;
        if (Math.max(o0, o1) < 0 || Math.min(o0, o1) >= 2 * W) continue;
        mark(Math.min(o0, o1), Math.max(o0, o1));
      }
      for (const q of masses) {
        if (x < q.b.minX - W || x > q.b.maxX + W || z < q.b.minZ - W || z > q.b.maxZ + W) continue;
        const fill = (o: number) => { const px = x - dz * o, pz = z + dx * o; return inside(q, px, pz) && !(q.ways.length && carved(q, px, pz)); };
        if (!rows[i] && !fill(0) && !fill(-W) && !fill(W)) continue;
        for (let k = 0; k < bins; k++) if (fill((k + 0.5) * BIN - W)) mark(k * BIN + 0.01, k * BIN + 0.01);
      }
    }
    if (!any) continue;
    let s0 = Infinity, s1 = 0, len = 0;
    const span = Math.round(LONG / ds);
    for (let i = 0; i <= n; i++) {
      if (!rows[i]) continue;
      let gap = 0, best = 0;
      for (let k = 0; k < bins && best < lane; k++) {
        let hit = false;
        for (let j = Math.max(0, i - span); j <= Math.min(n, i + span) && !hit; j++) hit = rows[j]?.[k] === 1;
        gap = hit ? 0 : gap + 1; best = Math.max(best, gap);
      }
      if (best < lane) { s0 = Math.min(s0, i * ds); s1 = i * ds; len += ds; }
    }
    const drives = (v: GNode) => v.edges.some((o) => o !== e && o.cls === 'drive');
    if (len < 4 && ((s1 > L.len - 1.5 && !drives(e.b)) || (s0 < 1.5 && !drives(e.a)))) continue;
    if (len >= 1.5) out.set(e, [Math.max(0, s0 - STOP), Math.min(L.len, s1 + STOP)]);
  }
  return out;
}
