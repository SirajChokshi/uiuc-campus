import type { Bounds } from '../../../core/data.ts';
import { waterY } from '../areas.ts';
import { CellIndex, clipMesh } from '../cuts/clip.ts';
import { overlap, type Cell } from '../cuts/shape.ts';
import type { InfraPlan } from '../infra/plan.ts';
import type { Draw, Part, Sink } from '../infra/types.ts';
import { PATH_Y, ROAD_Y, sideW, type Street } from '../layout.ts';
import { Kit } from '../infra/kit.ts';
import { Mesh } from '../mesh.ts';
import type { Model } from '../model.ts';
import type { Barrier } from '../props.ts';
import { invalid } from '../realism/water-channel.ts';
import type { Terrain } from '../terrain.ts';
import { Grid, cellKey, densify, dist, segDist } from '../util.ts';
import { ownBodies } from './ahead.ts';
import { mend, type Mended } from './seams-creek.ts';
import { Creek, Run } from './build.ts';
import { LOOK, RIM, SHORE, SIDES, across, heightOn, sections, stretchesOf, type Live, type Section } from './course.ts';
import { climbable, drawExit, drawGuard, exitFloor, guardLine, guardRuns, planExits, type Exit } from './escape.ts';
import { Field, WADE, boundsOf, onHalf } from './field.ts';
import { carrySlab } from './fix-carry.ts';
import { raceRebuilt } from './fix-race.ts';
import { terraceWall } from './fix-walls.ts';
import { keepWoodsEdges } from './fix-woods-edge.ts';
import { greenery, offerGreenery, type Greenery } from './greenery.ts';
import { furnish, hold } from './held.ts';
import { CREEK_LAYERS, creekMat, creekPaint, type CreekMat } from './kit/ext-materials.ts';
import { crest, headwall, lining, paint, standIn } from './lining.ts';
import { bar, passages, type Passage } from './passage.ts';
import { drawSkirts } from './patch.ts';
import { REGISTRY } from './registry.ts';
import { tendCreek } from './seams-plants.ts';
import { mendFar, ownersOf } from './seams-tiers.ts';
import { DISCS, RAILED } from './seams.ts';
import { abutments, wallOrder } from './seams-spot.ts';
import type { Segment, XZ } from './types.ts';
import { Walks } from './walks.ts';
import { knowSegments, loweredOf, modeOf, pinned } from './water.ts';

export interface Creeks { field: Field; built: Creek[]; green: Greenery; failed: string[]; spans: Set<Street>; exits: Exit[]; passages: Passage[]; guards: { run: Run; side: number; s0: number; s1: number }[];
  carried?: (x: number, z: number) => boolean; mended?: Mended }
const state = new WeakMap<Model, Creeks | null>();
export const override: { segments?: Record<string, Segment> } = {};

const registry = (): Record<string, Segment> => override.segments ?? Object.fromEntries(Object.entries(REGISTRY).map(([k, s]) => [k, pinned(k, s)]));
raceRebuilt.now = () => !!registry()['ub-race']?.active;

for (const l of CREEK_LAYERS) standIn.set(l.id, (k, f, k2) => creekPaint(k, 'mul' in f ? (f as CreekMat) : { ...creekMat('limestone'), layer: f.layer, color: l.color ?? 0xc8c8c8, wear: f.wear ?? 0.3 }, k2));

const faults = new WeakMap<object, string | null>();
const fault = (c: Parameters<typeof invalid>[0]) => { let f = faults.get(c); if (f === undefined) faults.set(c, (f = invalid(c))); return f; };

export function creeksOf(M: Model): Creeks | null {
  const had = state.get(M);
  if (had !== undefined) return had;
  const only = M.input.infra?.only, reg = registry();
  knowSegments(reg);
  const keys = M.input.infra && (!only || only.includes('creek')) ? Object.keys(reg).filter((k) => reg[k]?.active) : [];
  if (!keys.length || !M.zones.list.some((z) => z.a.id === 'osm:way/1312530652')) { state.set(M, null); return null; }
  const C: Creeks = { field: new Field(M), built: [], green: greenery(), failed: [], spans: new Set(), exits: [], passages: [], guards: [] };
  state.set(M, C);
  for (const key of keys) {
    const seg = reg[key];
    if (modeOf(seg) !== 'lowered') continue;
    const low = loweredOf(key, seg), why = low?.list.map(fault).find(Boolean);
    if (why) console.warn(`[creek] ${key} skipped: ${why}`);
    if (!low || why) { C.failed.push(key); continue; }
    stretchesOf(key).forEach((S, i) => C.field.add({ S, seg, secs: low.secs[i], cells: [], b: boundsOf(low.secs[i]), open: [false, false] }));
  }
  const on = new Set(C.field.list.map((B) => B.S));
  for (const B of C.field.list) B.open = [!!B.S.prev && on.has(B.S.prev), !!B.S.next && on.has(B.S.next)];
  return C;
}
export const sunkIn = (M: Model) => { const C = state.get(M); return C?.field.any ? C : null; };

const HOLD = 30;

export function underBridge(M: Model, st: Street): Terrain | undefined {
  if (!st.e.bridge) return undefined;
  const C = creeksOf(M);
  if (!C?.field.list.length) return undefined;
  const L = st.e.line;
  for (let s = 0; s <= L.len; s += 1) if (C.field.has(...L.pt(s))) { C.spans.add(st); return C.field.terrain; }
  return undefined;
}

function live(M: Model): Live {
  return (st, side) => {
    const g = side ? 1 : -1, [cx, cz] = across(st, g * Math.max(0, st.half[side] - 0.3)), zn = M.zones.has(cx, cz, 'water');
    return { ground: (o) => M.t.at(...across(st, g * o)), water: (o) => { const [x, z] = across(st, g * o); return zn ? waterY(zn, M.t, x, z) : M.t.at(x, z) + 0.08; } };
  };
}

export const part: Part = {
  name: 'creek',
  layers: Object.entries(REGISTRY).some(([k, s]) => { const q = pinned(k, s); return q?.active && q.ownStone; }) ? CREEK_LAYERS.slice(0, 2) : [],
  plan(p) {
    const M = p.M, C = creeksOf(M);
    if (!C) return;
    const first = p.bodies.length;
    const reg = registry(), F = C.field, floor = (x: number, z: number) => F.floor(x, z), ground = (x: number, z: number) => M.t.at(x, z);
    const walled = abutments(F.list);
    for (const key of wallOrder(Object.keys(reg), reg)) {
      const seg = reg[key];
      if (!seg?.active || C.failed.includes(key)) continue;
      const mode = modeOf(seg);
      let runs: Run[];
      try {
        runs = mode === 'lowered' ? F.list.filter((B) => B.S.key === key).map((B) => walled(new Run(B.S, B.secs, mode, B.open))) : stretchesOf(key).map((S) => new Run(S, sections(S, seg, 'grade', live(M)), mode, [true, true]));
      } catch (e) { console.warn(`[creek] ${key} skipped`, e); C.failed.push(key); continue; }
      if (!runs.length) continue;
      let c = new Creek(key, mode, runs, p, C.green, floor);
      try { seg.build?.(c); } catch (e) {
        console.warn(`[creek] ${key} failed`, e); C.failed.push(key);
        if (mode === 'grade') continue;
        for (const r of runs) r.drawEnd = r.solidEnd = [true, true];
        c = new Creek(key, mode, runs, p, C.green, floor);
      }
      for (const f of c.todo) f();
      for (const j of c.jobs) p.add(j.x, j.z, j.draw);
      for (const q of c.patches) F.addPatch(q);
      C.built.push(c);
    }
    if (!C.built.length) return;
    for (const b of [...(M.terraces?.built ?? [])]) {
      let cut = 0;
      for (let k = 0; k <= 8; k++) if (F.patchAt(...b.st.e.line.pt(b.s0 + ((b.s1 - b.s0) * k) / 8))?.spec.cutPaths) cut++;
      if (cut > 4) M.terraces.drop(b);
    }
    for (const c of C.built) {
      const seg = reg[c.key], mode = c.mode, plain = C.failed.includes(c.key), runs = c.runs;
      const add = (x: number, z: number, d: Draw) => { c.base.push(d); p.add(x, z, d); };
      const lined = (x: number, z: number, d: Draw) => add(x, z, F.patches.length ? (o) => outside(o, M.t, F.patchCells({ minX: x - 60, minZ: z - 60, maxX: x + 60, maxZ: z + 60 }), d) : d);
      for (const r of runs) {
        const skip = mode === 'grade' ? (a: Section, b: Section, k: number) => [a, b].some((q) => { const [x, z] = onHalf(q, k, q.halves[k].o[SHORE] + 0.3); return c.onWay(x, z, 0.2) || M.F.inBuilding(x, z); }) : undefined;
        for (let i = 0; i + 1 < r.secs.length; i += 12) {
          const j = Math.min(r.secs.length - 1, i + 12), m = r.secs[(i + j) >> 1].st;
          if (seg.lining !== false || plain) lined(m.x, m.z, (o) => lining(o, r.secs, i, j, { mode, ground, skip }));
          if (mode === 'lowered') {
            const L = r.secs.slice(i, j + 1);
            p.clearGround([[...L.map((q) => onHalf(q, 0, q.halves[0].o[RIM])), ...L.reverse().map((q) => onHalf(q, 1, q.halves[1].o[RIM]))]]);
            p.mesh(m.x, m.z, () => without(floorMesh(r, i, j), F.patchCells({ minX: m.x - 60, minZ: m.z - 60, maxX: m.x + 60, maxZ: m.z + 60 })), true);
          }
        }
        if (mode === 'lowered') for (const q of r.secs) { const f = q.fall; if (f && f.kind !== 'riffle' && f.crest !== null && (f.crest || seg.lining !== false || plain)) lined(q.st.x, q.st.z, (o) => crest(o, q, f)); }
        if (mode === 'lowered') for (const e of [0, 1] as const) {
          const q = r.secs[e ? r.secs.length - 1 : 0];
          if (!r.ends[e].closed) {
            const other = F.list.find((B) => B.S === (e ? r.S.next : r.S.prev));
            if (e && other && (seg.free?.includes(1) || other.seg.free?.includes(0))) {
              const list = seamSkirts(q, other.secs[0], F, ground);
              if (list.length) { add(q.st.x, q.st.z, (o) => drawSkirts(o, list, LOOK.stone.face)); p.mesh(q.st.x, q.st.z, () => soup(list), true); }
            }
            continue;
          }
          if (r.drawEnd[e]) lined(q.st.x, q.st.z, (o) => headwall(o, q, e ? -1 : 1, ground));
        }
      }
      for (const q of c.patches) {
        const x = (q.b.minX + q.b.maxX) / 2, z = (q.b.minZ + q.b.maxZ) / 2, later = F.patches.slice(q.rank + 1).filter((n) => overlap(n.b, q.b)).flatMap((n) => n.cells);
        const out = (u: number, v: number) => { const y = F.bed(u, v); return Number.isNaN(y) ? ground(u, v) : y; };
        let list: number[][][] | undefined;
        const skirts = () => (list ??= q.skirts(out, (u, v) => { const n = F.patchAt(u, v); return !!n && n.rank > q.rank; }));
        const e = c.run.S.reach.edge, edge = q.spec.edge ?? (e === 'stone' ? LOOK.stone.face : LOOK.concrete.face);
        add(x, z, (o) => { outside(o, M.t, later, (k) => q.draw(k)); if (q.spec.edge !== null) drawSkirts(o, skirts(), edge); });
        p.clearGround([q.ring]);
        if (q.spec.collide === false) continue;
        const home = squares(q.pos, q.idx);
        let parts: Map<number, Soup> | undefined;
        for (const [k, [cx, cz]] of home) p.mesh(cx, cz, () => without((parts ??= split(q.whole.pos, q.whole.idx, skirts(), home)).get(k)!, later), true);
      }
    }
    clipWalls(p, C, reg);
    secure(p, C, reg);
    for (const c of C.built) if (c.after.length) {
      const t = c.todo.length, j = c.jobs.length, n = c.patches.length;
      try { for (const f of c.after) f(); } catch (e) { console.warn(`[creek] ${c.key} later failed`, e); c.todo.length = t; c.jobs.length = j; c.drop(n); }
      for (const f of c.todo.slice(t)) f();
      for (const q of c.jobs.slice(j)) p.add(q.x, q.z, q.draw);
    }
    furnish(M, C.built.flatMap((c) => c.moves), new Set(C.built.flatMap((c) => c.gone)));
    const decks = new Map<Street, boolean>();
    for (const c of C.built) for (const b of c.bridges) for (const st of c.streets.get(b)!) decks.set(st, c.mode === 'grade' && reg[c.key].clearDecks !== false);
    const holders = C.built.filter((c) => !reg[c.key].keepTerraces);
    hold(M, { terraces: (x, z) => holders.some((c) => x > c.bounds.minX - HOLD && x < c.bounds.maxX + HOLD && z > c.bounds.minZ - HOLD && z < c.bounds.maxZ + HOLD && c.owns(x, z, HOLD)), deck: (st) => decks.has(st), dry: (st) => !!decks.get(st) });
    const owner = ownersOf(p, C.built);
    if (F.patches.length) {
      const m = C.mended = mend(M, F, C.built, C.built.filter((c) => c.mode === 'lowered').flatMap((c) => loweredOf(c.key, reg[c.key])?.list ?? []), C.green);
      for (const B of m.banks) p.mesh(B.at[0], B.at[1], () => ({ pos: B.pos, idx: B.idx }), true);
      for (const jobs of p.jobs.values()) for (const j of jobs) if (j.part === 'creek') j.draw = m.wrap(j.draw, j.x, j.z);
    }
    if (F.any || C.built.some((c) => c.walks.any)) settle(p, C);
    if (F.any) {
      C.green.floor = floor;
      if (F.patches.length) C.green.seat = (x, z) => { const q = F.patchAt(x, z); return q && q.spec.trees !== false ? q.at(x, z) : NaN; };
    }
    ownersOf(p, C.built, owner);
    tendCreek(C.green, F, C.built, p.bodies.slice(first), p.jobs.values());
    if (F.any) mendFar(p, F, C.built, owner);
    keepWoodsEdges(p);
    ownBodies(p.bodies, first);
    offerGreenery(C.green);
  },
};

function outside(o: Sink, t: Terrain, cells: Cell[], d: Draw) {
  if (!cells.length) return d(o);
  const s = { ...o, big: new Kit(t), mid: new Kit(t), flat: new Kit(t), world: { ...o.world, g: new Mesh(t) } };
  d(s);
  let X: CellIndex | undefined;
  for (const [a, b] of [[s.big, o.big], [s.mid, o.mid], [s.flat, o.flat], [s.world.g, o.world.g]] as [Mesh, Mesh][]) {
    const m = a.data();
    if (!m) continue;
    clipMesh(m, cells, everywhere, undefined, undefined, (X ??= new CellIndex(cells)));
    const n = b.n;
    for (let i = 0; i < m.pos.length; i++) { b.pos.push(m.pos[i]); b.nor.push(m.nor[i]); }
    for (let i = 0; i < m.uv.length; i++) b.uv.push(m.uv[i]);
    for (let i = 0; i < m.col.length; i++) b.col.push(m.col[i]);
    for (let i = 0; i < m.idx.length; i++) b.idx.push(m.idx[i] + n);
  }
}

type Soup = { pos: number[]; idx: number[] };
const everywhere = () => 1e9;
function without(s: Soup, cells: Cell[]): Soup {
  if (!cells.length || !s.idx.length) return s;
  const m = { pos: new Float32Array(s.pos), idx: new Uint32Array(s.idx) };
  clipMesh(m, cells, everywhere);
  const pos = new Array<number>(m.pos.length), idx = new Array<number>(m.idx.length);
  for (let i = 0; i < pos.length; i++) pos[i] = m.pos[i];
  for (let i = 0; i < idx.length; i++) idx[i] = m.idx[i];
  return { pos, idx };
}
function soup(list: number[][][], into: Soup = { pos: [], idx: [] }) {
  for (const q of list) { const n = into.pos.length / 3; for (let i = 0; i < 4; i++) into.pos.push(q[i][0], q[i][1], q[i][2]); into.idx.push(n, n + 1, n + 2, n, n + 2, n + 3); }
  return into;
}
const squareOf = (x: number, z: number) => cellKey(Math.floor(x / 32), Math.floor(z / 32));
function squares(P: number[], I: number[]) {
  const out = new Map<number, XZ>();
  let last = NaN;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, ci = Math.floor(P[a] / 32), cj = Math.floor(P[a + 2] / 32), k = cellKey(ci, cj);
    if (k !== last && !out.has(k)) out.set(k, [ci * 32 + 16, cj * 32 + 16]);
    last = k;
  }
  return out;
}
function split(P: number[], I: number[], skirts: number[][][], home: Map<number, XZ>) {
  const all = soup(skirts, { pos: P.slice(), idx: I.slice() }), parts = new Map<number, Soup & { map: Map<number, number> }>(), Q = all.pos;
  for (const k of home.keys()) parts.set(k, { pos: [], idx: [], map: new Map() });
  const first = parts.values().next().value!;
  for (let i = 0; i < all.idx.length; i += 3) {
    const a = all.idx[i] * 3, s = parts.get(squareOf(Q[a], Q[a + 2])) ?? first;
    for (let e = 0; e < 3; e++) {
      const v = all.idx[i + e];
      let w = s.map.get(v);
      if (w === undefined) { w = s.pos.length / 3; s.map.set(v, w); s.pos.push(Q[v * 3], Q[v * 3 + 1], Q[v * 3 + 2]); }
      s.idx.push(w);
    }
  }
  return parts;
}

function seamSkirts(a: Section, b: Section, F: Field, ground: (x: number, z: number) => number) {
  const out: number[][][] = [], lo = -Math.max(a.halves[0].o[RIM], b.halves[0].o[RIM]), hi = Math.max(a.halves[1].o[RIM], b.halves[1].o[RIM]);
  const y = (q: Section, o: number) => { const h = q.halves[o < 0 ? 0 : 1]; return Math.abs(o) <= h.o[RIM] ? heightOn(h, Math.abs(o)) : ground(...across(q.st, o)); };
  const n = Math.ceil((hi - lo) / 0.25), dx = a.st.nz, dz = -a.st.nx;
  for (let i = 0; i < n; i++) {
    const o0 = lo + ((hi - lo) * i) / n, o1 = lo + ((hi - lo) * (i + 1)) / n, p = across(a.st, o0), q = across(a.st, o1);
    if (F.patchAt((p[0] + q[0]) / 2 + dx * 0.1, (p[1] + q[1]) / 2 + dz * 0.1) || F.patchAt((p[0] + q[0]) / 2 - dx * 0.1, (p[1] + q[1]) / 2 - dz * 0.1)) continue;
    const a0 = y(a, o0), a1 = y(a, o1), b0 = y(b, o0), b1 = y(b, o1);
    if (Math.max(Math.abs(a0 - b0), Math.abs(a1 - b1)) < 0.03) continue;
    const s = a0 + a1 > b0 + b1 ? 1 : -1;
    out.push([[p[0], Math.min(a0, b0) - 0.1, p[1]], [q[0], Math.min(a1, b1) - 0.1, q[1]], [q[0], Math.max(a1, b1), q[1]], [p[0], Math.max(a0, b0), p[1]], [dx * s, 0, dz * s]]);
  }
  return out;
}

function secure(p: InfraPlan, C: Creeks, reg: Record<string, Segment>) {
  const M = p.M, F = C.field, owner = new Map<Run, Creek>();
  for (const c of C.built) if (c.mode === 'lowered') for (const r of c.runs) owner.set(r, c);
  if (!owner.size) return;
  const byS = new Map([...owner.keys()].map((r) => [r.S, r]));
  const spec = (r: Run) => { const k = owner.get(r)!.key; return C.failed.includes(k) ? { active: true } as Segment : reg[k]; };
  const own = (r: Run) => spec(r).lining !== false;
  const walls = new Grid<[XZ, XZ]>(8);
  for (const b of M.F.barriers) {
    if (b.off || b.pts.length < 2 || p.took.cleared.has(b) || !F.list.some((B) => b.pts[0][0] > B.b.minX - 100 && b.pts[0][0] < B.b.maxX + 100 && b.pts[0][1] > B.b.minZ - 100 && b.pts[0][1] < B.b.maxZ + 100)) continue;
    for (let i = 1; i < b.pts.length; i++) { const u = b.pts[i - 1], v = b.pts[i]; walls.add([u, v], Math.min(u[0], v[0]) - 1, Math.min(u[1], v[1]) - 1, Math.max(u[0], v[0]) + 1, Math.max(u[1], v[1]) + 1); }
  }
  const walled = (x: number, z: number) => walls.at(x, z).some(([u, v]) => segDist(x, z, u, v) < 0.9);
  const discs = Object.values(DISCS), decks = C.built.map((c) => c.walks).filter((w) => w.any);
  const taken = (x: number, z: number, r: number) => {
    if (discs.some((d) => Math.hypot(x - d.at[0], z - d.at[1]) < d.r + r)) return true;
    if (!decks.length) return false;
    const f = F.floor(x, z), over = (Number.isNaN(f) ? M.t.at(x, z) : f) + 0.15;
    return decks.some((w) => w.near(x, z, r, over));
  };
  const one = owner.values().next().value!;
  const clear = (x: number, z: number) => !one.onWay(x, z, 0.8) && !M.F.inBuilding(x, z, 0.5) && !F.patchAt(x, z) && !walled(x, z) && !taken(x, z, 0.8);
  const near = (x: number, z: number) => one.onWay(x, z, 2.5);
  const open = (x: number, z: number) => !one.onWay(x, z, 0.3) && !F.patchAt(x, z) && !taken(x, z, 0.3);
  const guarded = (r: Run) => own(r) && spec(r).guards !== false;
  const add = (r: Run, x: number, z: number, d: Draw) => { owner.get(r)!.base.push(d); p.add(x, z, d); };
  const underOf = new Map<Creek, Passage[]>();
  for (const first of owner.keys()) {
    if (first.S.prev && byS.has(first.S.prev)) continue;
    const chain: Run[] = [];
    for (let r: Run | undefined = first; r; r = r.S.next && byS.get(r.S.next)) chain.push(r);
    const beside = (r: Run) => (RAILED.has(r.S.reach.id) ? () => true : near);
    const railed = new Map(chain.map((r) => [r, SIDES.map((side) => (guarded(r) ? guardRuns(r, side, [], beside(r), open) : []))]));
    const free = (r: Run, s: number, side: (typeof SIDES)[number]) => {
      const k = side === 'right' ? 1 : 0, q = r.section(s), h = q.halves[k];
      if (!climbable(q, h) || railed.get(r)![k].some(([a, b]) => s > a - 1 && s < b + 1)) return false;
      const [x, z] = onHalf(q, k, h.o[RIM] + 0.5);
      return open(x, z) && !M.F.inBuilding(x, z, 0.5) && !walled(x, z);
    };
    const under = chain.flatMap((r) => { const c = owner.get(r)!; let l = underOf.get(c); if (!l) underOf.set(c, (l = passages(c, F, p.bodies))); return l.filter((q) => q.run === r); }), bars = under.filter((q) => q.o === null);
    C.passages.push(...under);
    for (const q of bars) if (own(q.run) && spec(q.run).exits !== false) { const k = bar(q); p.box(k.x, k.y, k.z, k.w, k.h, k.d, k.yaw, 'bridge'); }
    const exits = planExits(chain, free, (r) => own(r) && spec(r).exits !== false, clear, bars);
    for (const e of exits) {
      const m = e.run.centre((e.s0 + e.s2) / 2);
      C.exits.push(e); owner.get(e.run)!.exits.push(e);
      add(e.run, m.x, m.z, (o) => drawExit(o, e));
      p.mesh(m.x, m.z, () => exitFloor(e), true);
    }
    for (const r of chain) if (guarded(r)) SIDES.forEach((side, k) => {
      for (const [s0, s1] of exits.some((e) => e.run === r && e.side === side) ? guardRuns(r, side, exits, beside(r), open) : railed.get(r)![k]) {
        C.guards.push({ run: r, side: k, s0, s1 });
        const line = guardLine(r, side, s0, s1);
        for (let i = 0; i + 1 < line.length; i += 10) {
          const part = line.slice(i, i + 11);
          add(r, part[0][0], part[0][2], (o) => drawGuard(o, part));
          for (let j = 0; j + 1 < part.length; j++) {
            const a = part[j], b = part[j + 1], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), y = Math.min(a[1], b[1]);
            if (l > 0.05) p.box((a[0] + b[0]) / 2, y - 0.2, (a[2] + b[2]) / 2, 0.12, 1.27 + Math.abs(a[1] - b[1]), l + 0.05, Math.atan2(dx, dz), 'railing');
          }
        }
      }
    });
  }
}

function clipWalls(p: InfraPlan, C: Creeks, reg: Record<string, Segment>) {
  const M = p.M, by = new Map<Barrier, ((x: number, z: number) => boolean)[]>();
  const add = (b: Barrier, f: (x: number, z: number) => boolean) => { const l = by.get(b); if (l) l.push(f); else by.set(b, [f]); };
  for (const c of C.built) for (const { b, inside } of c.clips) add(b, inside);
  const holders = C.built.filter((c) => !reg[c.key].keepTerraces && c.run.S.reach.ways.includes('osm:way/1312530652'));
  if (holders.length) for (const b of M.F.barriers) if (b.pts.length > 1 && terraceWall(M, b)) for (const c of holders) if (b.pts.some(([x, z]) => x > c.bounds.minX - HOLD - 40 && x < c.bounds.maxX + HOLD + 40 && z > c.bounds.minZ - HOLD - 40 && z < c.bounds.maxZ + HOLD + 40)) add(b, (x, z) => c.owns(x, z, HOLD));
  for (const [b, fs] of by) {
    const d = densify(b.pts, 0.5), keep: XZ[][] = [];
    let cur: XZ[] = [], cut = false;
    for (let i = 0; i + 1 < d.length; i++) {
      const x = (d[i][0] + d[i + 1][0]) / 2, z = (d[i][1] + d[i + 1][1]) / 2;
      if (fs.some((f) => f(x, z))) { cut = true; if (cur.length) keep.push(cur); cur = []; continue; }
      if (!cur.length) cur.push(d[i]);
      cur.push(d[i + 1]);
    }
    if (!cut) continue;
    if (cur.length) keep.push(cur);
    const len = (l: XZ[]) => l.reduce((t, q, i) => (i ? t + dist(l[i - 1], q) : 0), 0);
    const best = keep.sort((u, v) => len(v) - len(u))[0];
    if (!best || len(best) < 0.6) { p.take(b, 'drop'); continue; }
    if (p.authored(b)) { if (len(best) < len(b.pts) / 2) p.take(b, 'drop'); continue; }
    const corners = new Set(b.pts.map((q) => `${q[0]},${q[1]}`));
    b.pts = best.filter((q, i) => !i || i === best.length - 1 || corners.has(`${q[0]},${q[1]}`));
  }
}

function floorMesh(r: Run, i0: number, i1: number) {
  const pos: number[] = [], idx: number[] = [], W = 2 * (RIM + 2) - 1;
  for (let i = i0; i <= i1; i++) {
    const q = r.secs[i], row: number[][] = [];
    for (const k of [0, 1]) {
      const h = q.halves[k], side: number[][] = [];
      for (let j = 0; j <= RIM; j++) { const [x, z] = onHalf(q, k, h.o[j]); side.push([x, Math.max(h.y[j], q.level - WADE), z]); }
      const [x, z] = onHalf(q, k, h.o[RIM] + 0.3); side.push([x, h.y[RIM] - 0.02, z]);
      if (k) row.push(...side.slice(1)); else row.push(...side.reverse());
    }
    for (const v of row) pos.push(...v);
    if (i > i0) for (let j = 0; j + 1 < W; j++) { const a = (i - i0 - 1) * W + j, b = a + W; idx.push(a, b, b + 1, a, b + 1, a + 1); }
  }
  for (const e of [0, 1]) {
    const i = e ? r.secs.length - 1 : 0;
    if (!r.ends[e].closed || !r.solidEnd[e] || i < i0 || i > i1) continue;
    const q = r.secs[i], a = onHalf(q, 0, q.halves[0].o[RIM]), b = onHalf(q, 1, q.halves[1].o[RIM]), n = pos.length / 3, lo = q.level - 1;
    pos.push(a[0], lo, a[1], b[0], lo, b[1], b[0], Math.max(q.level + 0.3, q.halves[1].y[RIM]), b[1], a[0], Math.max(q.level + 0.3, q.halves[0].y[RIM]), a[1]);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  return { pos, idx };
}

function settle(p: InfraPlan, C: Creeks) {
  const M = p.M, F = C.field, inside = (x: number, z: number) => F.has(x, z) || !!(F.patches.length && F.patchAt(x, z));
  const boxes: { b: Bounds }[] = [...F.list, ...F.patches], reach = new Grid<Bounds>(64);
  for (const { b } of boxes) reach.addB(b, b, 80);
  const any = (x: number, z: number, m: number) => { const l = reach.at(x, z); for (let i = 0; i < l.length; i++) { const b = l[i]; if (x > b.minX - m && x < b.maxX + m && z > b.minZ - m && z < b.maxZ + m) return true; } return false; };
  const moved = new Set(C.built.flatMap((c) => c.moved));
  for (const it of M.F.items) if (!it.fixed && inside(it.x, it.z) && !moved.has(it)) p.take(it, 'drop');
  for (const b of M.F.barriers) if (b.pts.length > 1 && any(b.pts[0][0], b.pts[0][1], 80)) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of b.pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    if (!reach.at(b.pts[0][0], b.pts[0][1]).some((q) => x1 > q.minX - 1.01 && x0 < q.maxX + 1.01 && z1 > q.minZ - 1.01 && z0 < q.maxZ + 1.01) && x1 - x0 < 70 && z1 - z0 < 70) continue;
    const d = densify(b.pts, 1.5);
    let hit = 0;
    for (const [x, z] of d) if (any(x, z, 1.01) && (inside(x, z) || inside(x + 1, z) || inside(x - 1, z) || inside(x, z + 1) || inside(x, z - 1))) hit++;
    if (hit > d.length * 0.4) p.take(b, 'drop');
  }
  const seen = new Set<Street>();
  for (const B of boxes) for (const { st } of M.L.cover.box(B.b.minX, B.b.minZ, B.b.maxX, B.b.maxZ)) {
    if (seen.has(st) || st.prof) continue;
    seen.add(st);
    const e = st.e, wl = e.hw + sideW(st.side[0]), wr = e.hw + sideW(st.side[1]), lift = e.cls === 'drive' ? ROAD_Y : PATH_Y;
    for (const [a, b] of e.cls === 'drive' ? [[0, e.line.len]] : st.vis ?? []) {
      let s0 = -1;
      const offs = [-wl, 0, wr], sunk = (t: number, o: number) => { const [x, z] = e.line.pt(t, o), q = F.patches.length ? F.patchAt(x, z) : undefined; return q ? !q.spec.cutPaths && q.at(x, z) < M.t.at(x, z) - 0.1 : F.has(x, z); };
      const m = Math.max(wl, wr) + 0.1;
      for (let s = a; s <= b + 0.5; s += 0.5) {
        const t = Math.min(s, b);
        let on = false;
        if (s <= b) {
          const [cx, cz] = e.line.pt(t);
          if (any(cx, cz, m)) { for (const o of offs) if (sunk(t, o)) { on = true; break; } }
          else if (s0 < 0 && !any(cx, cz, m + 8)) { s += 7.5; continue; }
        }
        if (on && s0 < 0) s0 = Math.max(a, t - 0.5);
        if (!on && s0 >= 0) { carry(p, st, s0, t, wl, wr, lift); s0 = -1; }
      }
    }
  }
  const landings: { pos: number[]; idx: number[] }[] = [];
  for (const c of C.built) if (c.mode === 'lowered') for (const b of c.bridges) {
    if (b.carried || b.claimed) continue;
    for (const e of [0, 1]) {
      const t0 = e ? b.len : 0, g = e ? 1 : -1, [x0, y0, z0] = b.at(t0), f = F.floor(x0, z0);
      if (Number.isNaN(f) || y0 - f < 0.4) continue;
      let d = 0.5;
      for (; d < 30; d += 0.5) { const [x, , z] = b.at(t0 + g * d); if (Number.isNaN(F.floor(x, z))) break; }
      if (d >= 30) continue;
      const [x1, , z1] = b.at(t0 + g * (d + 1)), y1 = M.t.at(x1, z1), L = d + 1, n = Math.ceil(L / 2);
      const P = (i: number, o: number, up = 0) => { const q = b.at(t0 + (g * L * i) / n, o); q[1] = y0 + ((y1 - y0) * i) / n + up; return q; };
      const pos: number[] = [], idx: number[] = [], w = [b.half[0] + 0.2, b.half[1] + 0.2];
      for (let i = 0; i <= n; i++) { pos.push(...P(i, -w[0]), ...P(i, w[1])); if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i - 2, 2 * i + 1, 2 * i); }
      landings.push({ pos, idx });
      p.mesh(x0, z0, () => ({ pos, idx }), true);
      const draw: Draw = (o) => { const k = paint(o.big, { layer: 'concrete', k: 0.9, wear: 0.45 }); for (let i = 0; i < n; i++) k.strut(P(i, (w[1] - w[0]) / 2, -3), P(i + 1, (w[1] - w[0]) / 2, -3), w[0] + w[1], 6); };
      c.base.push(draw); p.add(x0, z0, draw);
    }
  }
  const plain = M.ground.bind(M), hit = { y: 0, key: '', st: undefined as Street | undefined };
  const walks = new Walks();
  for (const e of C.exits) { const m = exitFloor(e); walks.add(m.pos, m.idx); }
  for (const m of landings) walks.add(m.pos, m.idx);
  for (const B of C.mended?.banks ?? []) walks.add(B.pos, B.idx);
  const ground = (x: number, z: number, near?: number) => {
    const g = plain(x, z, near), q = F.patches.length ? F.patchAt(x, z) : undefined;
    if (g.st && !(q?.spec.cutPaths && !g.st.prof)) {

      if (near === undefined || g.st.prof || near > g.y - 1.5 || near < -1000) return g;
      const y = F.floorOn(q, x, z);
      if (Number.isNaN(y) || y > g.y - 1.5) return g;
      hit.y = y; hit.key = 'water';
      return hit;
    }
    if (q) {
      const f = q.finishAt(x, z), bed = q.at(x, z), y = F.floorOn(q, x, z, bed);
      hit.y = y; hit.key = q.spec.key ?? (y > bed + 0.01 ? 'water' : f.ground ?? 'concrete');
      return hit;
    }
    const y = F.floorOn(undefined, x, z);
    if (Number.isNaN(y)) return g;
    hit.y = y; hit.key = F.key;
    return hit;
  };
  for (const c of C.built) for (const b of c.bridges) {
    if (!b.carried) continue;
    const pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 8; j++) {
      pos.push(...b.at((b.len * i) / 12, -b.outer[0] + ((b.outer[0] + b.outer[1]) * j) / 8, PATH_Y - ROAD_Y - 0.03));
      if (i && j) { const n = i * 9 + j; idx.push(n - 10, n - 1, n, n - 10, n, n - 9); }
    }
    const [mx, , mz] = b.at(b.len / 2);
    p.mesh(mx, mz, () => ({ pos, idx }), true);
    walks.add(pos, idx);
    if (b.claimed) continue;
    const [x, , z] = b.at(b.len / 2), lines = [0, 1].map((k) => Array.from({ length: 7 }, (_, i) => b.at((b.len * i) / 6, (k ? 1 : -1) * (b.outer[k] + 0.1))));
    const d: Draw = (o) => {
      const k = paint(o.big, { layer: 'concrete', k: 0.85, wear: 0.45 }), mid = (b.outer[1] - b.outer[0]) / 2;
      for (let i = 0; i < 6; i++) k.strut(b.at((b.len * i) / 6, mid, -0.36), b.at((b.len * (i + 1)) / 6, mid, -0.36), b.outer[0] + b.outer[1] + 0.4, 0.6);
      for (const t of [0.8, b.len - 0.8]) k.strut(b.at(t, -b.outer[0], -2.6), b.at(t, b.outer[1], -2.6), 0.5, 4.2);
      for (const l of lines) drawGuard(o, l);
    };
    c.base.push(d); p.add(x, z, d);
    for (const l of lines) for (let i = 0; i < 6; i++) {
      const u = l[i], v = l[i + 1], dx = v[0] - u[0], dz = v[2] - u[2];
      p.box((u[0] + v[0]) / 2, Math.min(u[1], v[1]) - 0.2, (u[2] + v[2]) / 2, 0.12, 1.27 + Math.abs(u[1] - v[1]), Math.hypot(dx, dz) + 0.05, Math.atan2(dx, dz), 'railing');
    }
  }
  for (const c of C.built) if (c.walks.any) walks.join(c.walks);
  const touched = touchedBy(boxes, walks);
  C.carried = (x, z) => {
    const g = plain(x, z);
    if (!g.st || g.st.prof || (F.patches.length && F.patchAt(x, z)?.spec.cutPaths)) return false;
    return !(walks.at(x, z, g.y) - g.y >= 0.05);
  };
  M.ground = (x, z, near) => {
    if (!touched(x, z)) return plain(x, z, near);
    const g = ground(x, z, near);
    let top = g.y;
    const y = walks.at(x, z, top, near);
    if (y > top) top = y;
    if (top === g.y) return g;
    if (top - g.y < 0.05) { g.y = top; return g; }
    hit.y = top; hit.key = 'concrete';
    return hit;
  };
}

function touchedBy(boxes: { b: Bounds }[], walks: Walks) {
  const S = 8, list: number[] = [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const mark = (a: number, b: number, c: number, d: number) => { list.push(a, b, c, d); x0 = Math.min(x0, a); z0 = Math.min(z0, b); x1 = Math.max(x1, c); z1 = Math.max(z1, d); };
  for (const { b } of boxes) mark(b.minX - 0.01, b.minZ - 0.01, b.maxX + 0.01, b.maxZ + 0.01);
  walks.each((x, z, s) => mark(x, z, x + s - 0.01, z + s - 0.01));
  if (!list.length) return () => false;
  const i0 = Math.floor(x0 / S), j0 = Math.floor(z0 / S), W = Math.floor(x1 / S) - i0 + 1, H = Math.floor(z1 / S) - j0 + 1;
  if (!(W * H < 4e6)) return () => true;
  const on = new Uint8Array(W * H);
  for (let k = 0; k < list.length; k += 4) {
    const b1 = Math.floor(list[k + 2] / S) - i0, c1 = Math.floor(list[k + 3] / S) - j0, c0 = Math.floor(list[k + 1] / S) - j0;
    for (let i = Math.floor(list[k] / S) - i0; i <= b1; i++) on.fill(1, i * H + c0, i * H + c1 + 1);
  }
  return (x: number, z: number) => { const i = Math.floor(x / S) - i0, j = Math.floor(z / S) - j0; return i >= 0 && j >= 0 && i < W && j < H && on[i * H + j] === 1; };
}

function carry(p: InfraPlan, st: Street, s0: number, s1: number, wl: number, wr: number, lift: number) {
  const L = st.e.line, t = p.M.t, n = Math.max(1, Math.ceil((s1 - s0) / 2));
  const P = (i: number, o: number, up = 0) => { const [x, z] = L.pt(s0 + ((s1 - s0) * i) / n, o); return [x, t.at(x, z) + lift + up, z]; };
  const [x, z] = L.pt((s0 + s1) / 2);
  p.mesh(x, z, () => {
    const pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) { pos.push(...P(i, -wl), ...P(i, wr)); if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i - 2, 2 * i + 1, 2 * i); }
    return { pos, idx };
  }, true);
  const under = (d: number, o: number) => { const [u, v] = L.pt(s0 + d, o); return [u, t.at(u, v), v]; };
  p.add(x, z, (o) => carrySlab(paint(o.mid, { layer: 'concrete', k: 0.85 }), under, s1 - s0, wl, wr, o.lod));
}
