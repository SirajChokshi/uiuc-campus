import { keepBeside } from './ntraffic2/beside.ts';
import type { Bounds, Prop, Road } from '../../core/data.ts';
import { bezier, bends, clamp, Path, sample, smoothLine, turnAngle, type Bend, type Sample } from './path.ts';
import { closeDeadEnds } from './ntraffic2/deadends.ts';
import { mainLayout } from './ntraffic2/stubs.ts';
import type { Agent, Signal } from './sim.ts';
import { partForks } from './bugtraffic/fork.ts';
import { clearPathEnds, pathWay, widenConflict } from './ntraffic2/pathends.ts';
import { inTurn } from './bugtraffic/lookout.ts';
import { align, onto, taper } from './taper.ts';
import { leadIn, widen } from './ntraffic2/arrows.ts';

export const CAR = 1, BUS = 2, BIKE = 4;

const RANK: Record<string, number> = { primary: 6, trunk: 6, motorway: 6, secondary: 5, tertiary: 4, unclassified: 3, busway: 3, residential: 2, living_street: 1, service: 1, cycleway: 0, path: 0, footway: 0 };
const DENSITY: Record<string, number> = { primary: 15, secondary: 13, tertiary: 10, residential: 4, service: 0.4 };
const countedDensity = (perLane: number) => clamp(0.23 * Math.sqrt(perLane), 1.5, 22);
const countOf = (r: Road) => { const v = Number(tag(r, 'aadt')); return v > 0 && Number.isFinite(v) ? v : 0; };

export type Turn = 'straight' | 'left' | 'right' | 'uturn';
export type Control = 'free' | 'yield' | 'stop' | 'signal';
export interface Move { to: Edge; turn: Turn; angle: number;   shift: number }

export class Node {
  id: number;
  key: string | undefined;
  x: number; z: number;
  ins: Edge[] = [];
  outs: Edge[] = [];
  segs: Seg[] = [];
  junction = false;
  minor = false;
  group: Group | null = null;
  signalled = false;
  constructor(id: number, x: number, z: number) { this.id = id; this.x = x; this.z = z; }
}

export class Group {
  nodes: Node[] = [];
  active: Agent[] = [];
  waiting: Agent[] = [];
  claim: Agent | null = null;
  claimUntil = 0;
  x = 0; z = 0;
  signalled = false;
  external = false;
  entries: Edge[] = [];
  lead: (Edge | null)[] | null = null;
  leadAt = 0;
  offset = 0;
}

interface Seg {
  a: Node; b: Node; road: Road; pts: number[]; len: number; rank: number; cls: number; oneway: boolean; minor: boolean; roundabout: boolean; ambient: boolean; head?: Road; tail?: Road;
  count: number;
}

export class Edge {
  id: number;
  road: Road;
  from: Node; to: Node;
  kind: string;
  rank: number;
  cls: number;
  width: number;
  speed: number;
  center: Path;
  rev: Edge | null = null;
  oneway: boolean;
  lanes: Lane[] = [];
  laneW = 3.3;
  layout: Road | null = null;
  count = 0;
  bike: Lane | null = null;
  moves: Move[] = [];
  revMoves: Edge[] = [];
  control: Control = 'free';
  signalKey = '';
  signalRoad: Road | null = null;
  stopAt = 0;
  phase = 0;
  lit: Signal = 'none'; greenAt = -9; litAt = NaN;
  internal = false;
  approach: Edge | null = null;
  roam = 0;
  density = 0;
  bikeDensity = 0;
  inX = 0; inZ = 0; outX = 0; outZ = 0;
  private = false;
  forward = true;
  roundabout = false;
  portal = 0;
  g = 0; prev: Edge | null = null; stamp = 0;

  constructor(id: number, road: Road, from: Node, to: Node, center: Path) {
    this.id = id; this.road = road; this.from = from; this.to = to; this.center = center;
    this.kind = road.kind; this.rank = 2; this.cls = CAR; this.width = 8; this.speed = 11; this.oneway = false;
  }
}

export interface Conflict { other: Lane; s0: number; s1: number; o0: number; merge: boolean }

export class Lane {
  path: Path;
  edge: Edge;
  index = 0;
  lat = 0;
  isBike = false;
  shared: Lane | null = null;
  crossings: number[] | null = null;
  bends: Bend[] | null = null;
  agents: Agent[] = [];
  src: Lane | null = null;
  dst: Lane | null = null;
  move: Move | null = null;
  group: Group | null = null;
  vmax = 99;
  legal = true;
  turns = '';
  feeders: Lane[] | null = null;
  funnel: Lane | null = null;
  back: Lane | null = null;
  converge = 0;
  leaving: Agent[] | null = null;
  probes: Float32Array | null = null;
  conflicts = new Map<Lane, Conflict | null>();
  links = new Map<Edge, Lane>();
  anyLinks = new Map<Lane, Lane>();

  constructor(path: Path, edge: Edge) { this.path = path; this.edge = edge; }
  get len() { return this.path.len; }
}

class Grid<T> {
  cells = new Map<number, T[]>();
  size: number;
  constructor(size: number) { this.size = size; }
  static key(i: number, j: number) { return (i + 32768) * 65536 + (j + 32768); }
  add(v: T, x0: number, z0: number, x1 = x0, z1 = z0) {
    const s = this.size;
    for (let i = Math.floor(Math.min(x0, x1) / s); i <= Math.floor(Math.max(x0, x1) / s); i++)
      for (let j = Math.floor(Math.min(z0, z1) / s); j <= Math.floor(Math.max(z0, z1) / s); j++) {
        const k = Grid.key(i, j), c = this.cells.get(k);
        if (c) c.push(v); else this.cells.set(k, [v]);
      }
  }
  each(x: number, z: number, r: number, f: (v: T) => void) {
    const s = this.size;
    for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++)
      for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) {
        const c = this.cells.get(Grid.key(i, j));
        if (c) for (let k = 0; k < c.length; k++) f(c[k]);
      }
  }
}

const tag = (r: { tags?: Record<string, string> }, k: string) => r.tags?.[k];

const hidden = (r: Road) => {
  const t = r.tags ?? {}, tunnel = !!r.tunnel || (t.tunnel !== undefined && t.tunnel !== 'no');
  return (tunnel && t.tunnel !== 'building_passage' && t.covered !== 'yes') || t.indoor === 'yes' || t.location === 'underground';
};
const bikeSide = (t: Record<string, string>, side: 'left' | 'right') => {
  const v = t[`cycleway:${side}`] ?? t['cycleway:both'] ?? (t['cycleway:left'] || t['cycleway:right'] ? '' : t.cycleway ?? '');
  return /lane|track|advisory/.test(v) && !/shared/.test(v);
};
const sidedBikes = (t: Record<string, string>) => ['cycleway:left', 'cycleway:right', 'cycleway:both', 'cycleway'].some((k) => t[k] !== undefined);
function bikeGap(t: Record<string, string>, side: 'left' | 'right') {
  const on = (k: string) => t[`cycleway:${side}${k}`] ?? t[`cycleway:both${k}`];
  const v = on('') ?? t.cycleway ?? '';
  if (/track/.test(v) && !/shared/.test(v)) return 1.2;
  const buf = on(':buffer') ?? '';
  return (on(':lane') ?? t['cycleway:lane']) === 'buffered' || (buf && buf !== 'no') ? 0.9 : 0;
}

function section(r: Road, width: number, oneway: boolean) {
  const t = r.tags ?? {}, room = oneway ? width : width / 2;
  const total = Math.max(1, Math.round(Number(r.lanes) || Number(t.lanes) || 2));
  const fit = (n: number) => clamp(Math.round(n), 1, Math.max(1, Math.min(5, Math.floor((room + 0.4) / 2.6))));
  const sided = sidedBikes(t), left = sided ? (!oneway || !!t['cycleway:left'] || !t.cycleway) && bikeSide(t, 'left') : !oneway, right = sided ? bikeSide(t, 'right') : true;
  const bike = r.bikeLane ?? ((left || right) && sided);
  const per = (k: string) => fit(Number(t[k]) > 0 ? Number(t[k]) : Math.max(1, Math.floor(total / 2)));
  const fwd = oneway ? fit(total) : per('lanes:forward'), back = oneway ? 0 : per('lanes:backward'), n = Math.max(fwd, back);
  const k = !oneway && Number(t['lanes:both_ways']) > 0 && room >= (n + 0.5) * 2.6 - 0.2 ? n + 0.5 : n;
  const w = Math.max(2.6, Math.min(clamp((room - (bike ? 1.5 : 0)) / k, 2.7, 3.5), room / k + 0.3));
  return { fwd, back, w, inset: k > n ? w / 2 : 0, bikeLeft: !!bike && left, bikeRight: !!bike && right };
}

const turnsOf = (r: Road, fwd: boolean) => (r.tags?.[fwd ? 'turn:lanes:forward' : 'turn:lanes:backward'] ?? (r.oneway && fwd ? r.tags?.['turn:lanes'] : undefined))?.split('|') ?? null;

function parkedEdge(r: Road, side: 'left' | 'right'): number {
  const t = r.tags ?? {};
  if (!['residential', 'tertiary', 'secondary', 'primary'].includes(r.kind) || r.bridge || r.tunnel || r.layer || t.junction || /dirt|gravel|unpaved|grass/.test(r.surface ?? '')) return 0;
  const v = t[`parking:${side}`] ?? t['parking:both'] ?? t[`parking:lane:${side}`] ?? t['parking:lane:both'];
  const cycling = ['', ':both', ':left', ':right'].some((k) => /lane|track/.test(t[`cycleway${k}`] ?? ''));
  if (v === undefined ? r.kind === 'primary' || (!r.oneway && r.lanes % 2 !== 0) || r.bikeLane || cycling : /^(no|separate|fire_lane)|diagonal|perpendicular/.test(v)) return 0;
  const width = r.width > 1 ? Math.min(r.width, 40) : 8, half = width / 2;
  const sec = section(r.bikeLane || !sidedBikes(t) ? r : { ...r, bikeLane: false }, width, !!r.oneway), n = side === 'right' ? sec.fwd : sec.back;
  const lane = r.oneway ? ((n - 1) / 2) * sec.w : Math.max(0.6, Math.min(sec.inset + (n - 0.5) * sec.w, half - 1));
  const edge = lane + (r.bikeLane && (!r.oneway || side === 'right') ? Math.min(2.8, r.width / 2 - 0.6 - lane + 0.55) : v === undefined ? 1.5 : 1.25);
  const free = r.width / 2 - 0.12;
  return free - (v === undefined ? 1.9 : 1.82) >= edge ? Math.max(lane + 1.2, free - 2.1) : 0;
}

const DEF_W: Record<string, number> = { primary: 14, secondary: 12, tertiary: 10, residential: 8, service: 4.5, busway: 7, cycleway: 2.5 };

function classify(r: Road): number {
  const hw = tag(r, 'highway') ?? '';
  if (hidden(r)) return 0;
  switch (r.kind as string) {
    case 'primary': case 'secondary': case 'tertiary': case 'residential': case 'trunk': case 'motorway': case 'unclassified': case 'living_street':
      if (hw === 'busway' || tag(r, 'motor_vehicle') === 'no' || tag(r, 'motorcar') === 'no' || tag(r, 'access') === 'no')
        return tag(r, 'bus') === 'yes' || tag(r, 'bus') === 'designated' || tag(r, 'psv') === 'yes' || hw === 'busway' ? BUS : 0;
      return CAR | BUS | (tag(r, 'bicycle') === 'no' || hw === 'motorway' ? 0 : BIKE);
    case 'service': {
      const s = tag(r, 'service');
      if (s === 'parking_aisle' || s === 'driveway' || s === 'drive-through' || s === 'emergency_access' || tag(r, 'access') === 'no') return 0;
      return CAR | BUS;
    }
    case 'busway': return tag(r, 'bicycle') === 'yes' || tag(r, 'bicycle') === 'designated' ? BUS | BIKE : BUS;
    case 'cycleway': return BIKE;
    case 'path': case 'footway': case 'track': return tag(r, 'bicycle') === 'designated' ? BIKE : 0;
    default: return 0;
  }
}

const level = (r: Road) => Number(r.layer ?? tag(r, 'layer') ?? 0) || (r.bridge ? 1 : r.tunnel ? -1 : 0);
const isMinor = (r: Road, cls: number) => r.kind === 'service' || cls === BIKE;

interface Raw { road: Road; cls: number; v: number[]; lvl: number; minor: boolean }

export interface Hit { lane: Lane; s: number; dist: number }
export type WorldControl = (node: string, road: Road) => { kind: 'none' | 'stop' | 'signal'; stopDistance: number };

export class LaneGraph {
  nodes: Node[] = [];
  edges: Edge[] = [];
  groups: Group[] = [];
  private index = new Grid<Edge>(64);
  private mappedStops = 0;
  private world: WorldControl | undefined;

  constructor(roads: Road[], props: Prop[] = [], bounds?: Bounds, control?: WorldControl) {
    this.world = control;
    this.build(roads);
    this.prune(bounds);
    this.makeEdges();
    this.controls(props);
    if (control) this.adopt(control);
    this.group();
    this.layLanes();
    leadIn(this.edges, (e) => turnsOf(e.road, e.forward));
    for (const e of this.edges) for (const m of e.moves) if (m.turn === 'straight' && e.lanes.length && m.to.lanes.length) {
      m.shift = align(e, m.to);
      const { length: a } = e.lanes, b = m.to.lanes.length, th = m.to.lanes.findIndex((l) => !l.turns || l.turns.includes('through'));
      if (b > a && th >= 0) m.shift = widen(e, m.to, th);
    }
    taper(this.edges);
    partForks(this.edges);
    clearPathEnds(this.edges);
    for (const e of this.edges) for (const l of e.lanes) if (l.feeders) {
      l.feeders = l.feeders.filter((f) => l.feeders!.some((q) => q !== f && q.edge === f.edge));
      if (l.feeders.length < 2) l.feeders = null; else for (const f of l.feeders) f.funnel ??= l;
    }
    keepBeside(this.edges);
    this.crossings(props);
    for (const cls of [CAR, BUS, BIKE]) this.markRoam(cls);
    for (const e of this.edges) for (const m of e.moves) m.to.revMoves.push(e);
    if (bounds) this.portals(bounds);
    closeDeadEnds(this.edges);
    this.carryArrows();
    const o = sample();
    for (const e of this.edges) for (let s = 0; s < e.center.len + 24; s += 24) {
      e.center.at(s, o);
      this.index.add(e, o.x - 14, o.z - 14, o.x + 14, o.z + 14);
    }
  }


  private build(roads: Road[]) {
    const vx: number[] = [], vz: number[] = [], vkey: (string | undefined)[] = [];
    const vgrid = new Grid<number>(2), byKey = new Map<string, number>();
    const weld = (x: number, z: number, key?: string) => {
      if (key !== undefined) {
        const k = byKey.get(key);
        if (k !== undefined && Math.hypot(vx[k] - x, vz[k] - z) < 6) return k;
      }
      let best = -1, bd = 0.6;
      vgrid.each(x, z, 0.6, (i) => { const d = Math.hypot(vx[i] - x, vz[i] - z); if (d < bd) { bd = d; best = i; } });
      if (best < 0) { best = vx.length; vx.push(x); vz.push(z); vkey.push(undefined); vgrid.add(best, x, z); }
      if (key !== undefined) { byKey.set(key, best); vkey[best] ??= key; }
      return best;
    };

    const raws: Raw[] = [];
    const seen = new Set<string>();
    const order = roads.filter((r) => r && r.points?.length >= 2 && classify(r)).sort((a, b) => (RANK[b.kind] ?? 0) - (RANK[a.kind] ?? 0));
    for (const road of order) {
      const pts = road.points.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
      if (pts.length < 2) continue;
      const sig = `${pts[0]}|${pts[pts.length - 1]}|${pts[pts.length >> 1]}|${pts.length}|${road.kind}`;
      const rsig = `${pts[pts.length - 1]}|${pts[0]}|${pts[(pts.length - 1) >> 1]}|${pts.length}|${road.kind}`;
      if (seen.has(sig) || (!road.oneway && seen.has(rsig))) continue;
      seen.add(sig);
      const v: number[] = [];
      pts.forEach((p, i) => {
        const id = weld(p[0], p[1], i === 0 ? road.from : i === pts.length - 1 ? road.to : undefined);
        if (v[v.length - 1] !== id) v.push(id);
      });
      const cls = classify(road);
      if (cls !== BIKE && tag(road, 'oneway') === '-1') v.reverse();
      if (v.length >= 2) raws.push({ road, cls, v, lvl: level(road), minor: isMinor(road, cls) });
    }

    const use = new Int32Array(vx.length);
    for (const r of raws) r.v.forEach((i, k) => (use[i] += k === 0 || k === r.v.length - 1 ? 1 : 2));
    const lines = new Grid<[number, number]>(24);
    raws.forEach((r, ri) => { for (let k = 0; k < r.v.length - 1; k++) lines.add([ri, k], vx[r.v[k]], vz[r.v[k]], vx[r.v[k + 1]], vz[r.v[k + 1]]); });
    const cuts = new Map<number, { t: number; v: number }[]>();
    const cut = (ri: number, k: number, t: number, v: number) => {
      const key = ri * 100000 + k, c = cuts.get(key);
      if (c) c.push({ t, v }); else cuts.set(key, [{ t, v }]);
    };
    const along = (r: Raw, k: number, x: number, z: number) => {
      const a = r.v[k], b = r.v[k + 1], dx = vx[b] - vx[a], dz = vz[b] - vz[a], l2 = dx * dx + dz * dz || 1e-9;
      const t = clamp(((x - vx[a]) * dx + (z - vz[a]) * dz) / l2, 0, 1);
      return { t, len: Math.sqrt(l2), d: Math.hypot(x - vx[a] - dx * t, z - vz[a] - dz * t) };
    };
    const fresh = (x: number, z: number) => { vx.push(x); vz.push(z); vkey.push(undefined); return vx.length - 1; };

    for (const r of raws) for (const end of [0, r.v.length - 1]) {
      const i = r.v[end];
      if (use[i] > 1) continue;
      let best: { ri: number; k: number; t: number; len: number; d: number } | undefined;
      const tol = r.minor ? 3 : 1.5;
      lines.each(vx[i], vz[i], tol, ([ri, k]) => {
        const o = raws[ri];
        if (o === r || o.lvl !== r.lvl) return;
        const h = along(o, k, vx[i], vz[i]);
        if (h.d <= tol && (!best || h.d < best.d)) best = { ri, k, ...h };
      });
      if (!best) continue;
      const b: { ri: number; k: number; t: number; len: number; d: number } = best;
      if (b.t * b.len < 1.2 || (1 - b.t) * b.len < 1.2) {
        const j = b.t < 0.5 ? raws[b.ri].v[b.k] : raws[b.ri].v[b.k + 1];
        if (j !== r.v[end === 0 ? 1 : end - 1]) r.v[end] = j;
      } else {
        const a = raws[b.ri].v[b.k], c = raws[b.ri].v[b.k + 1];
        vx[i] = vx[a] + (vx[c] - vx[a]) * b.t; vz[i] = vz[a] + (vz[c] - vz[a]) * b.t;
        cut(b.ri, b.k, b.t, i);
      }
    }
    for (const cell of lines.cells.values()) for (let m = 0; m < cell.length; m++) for (let n = m + 1; n < cell.length; n++) {
      const [ra, ka] = cell[m], [rb, kb] = cell[n];
      if (ra === rb) continue;
      const A = raws[ra], B = raws[rb];
      if (A.lvl !== B.lvl || A.lvl !== 0 || (A.minor && B.minor && A.cls !== B.cls)) continue;
      const a0 = A.v[ka], a1 = A.v[ka + 1], b0 = B.v[kb], b1 = B.v[kb + 1];
      if (a0 === b0 || a0 === b1 || a1 === b0 || a1 === b1) continue;
      const ux = vx[a1] - vx[a0], uz = vz[a1] - vz[a0], wx = vx[b1] - vx[b0], wz = vz[b1] - vz[b0];
      const den = ux * wz - uz * wx, la = Math.hypot(ux, uz), lb = Math.hypot(wx, wz);
      if (Math.abs(den) < 0.25 * la * lb) continue;
      const t = ((vx[b0] - vx[a0]) * wz - (vz[b0] - vz[a0]) * wx) / den, u = ((vx[b0] - vx[a0]) * uz - (vz[b0] - vz[a0]) * ux) / den;
      if (t <= 0 || t >= 1 || u <= 0 || u >= 1) continue;
      if (Math.min(t, 1 - t) * la < 0.8 || Math.min(u, 1 - u) * lb < 0.8) continue;
      const x = vx[a0] + ux * t, z = vz[a0] + uz * t;
      if (cell !== lines.cells.get(Grid.key(Math.floor(x / 24), Math.floor(z / 24)))) continue;
      if ((use[a0] > 2 || use[b0] > 2) && Math.hypot(x - vx[a0], z - vz[a0]) < 3) continue;
      const v = fresh(x, z);
      cut(ra, ka, t, v); cut(rb, kb, u, v);
    }
    if (cuts.size) raws.forEach((r, ri) => {
      const v = [r.v[0]];
      for (let k = 0; k < r.v.length - 1; k++) {
        const c = cuts.get(ri * 100000 + k);
        if (c) for (const q of c.sort((p, q) => p.t - q.t)) if (v[v.length - 1] !== q.v && q.v !== r.v[k + 1]) v.push(q.v);
        if (v[v.length - 1] !== r.v[k + 1]) v.push(r.v[k + 1]);
      }
      r.v = v;
    });

    const deg = new Int32Array(vx.length);
    for (const r of raws) r.v.forEach((i, k) => (deg[i] += k === 0 || k === r.v.length - 1 ? 1 : 2));
    const nodeOf = new Int32Array(vx.length).fill(-1);
    const node = (i: number) => {
      if (nodeOf[i] < 0) { const n = new Node(this.nodes.length, vx[i], vz[i]); n.key = vkey[i]; nodeOf[i] = n.id; this.nodes.push(n); }
      return this.nodes[nodeOf[i]];
    };
    for (const r of raws) {
      let start = 0;
      for (let k = 1; k < r.v.length; k++) {
        if (k < r.v.length - 1 && deg[r.v[k]] < 3) continue;
        const pts: number[] = [];
        let len = 0;
        for (let q = start; q <= k; q++) {
          pts.push(vx[r.v[q]], vz[r.v[q]]);
          if (q > start) len += Math.hypot(vx[r.v[q]] - vx[r.v[q - 1]], vz[r.v[q]] - vz[r.v[q - 1]]);
        }
        const road = r.road, j = tag(road, 'junction');
        let rank = RANK[road.kind] ?? 2;
        if (road.kind === 'service' && tag(road, 'service') === 'alley') rank = 0.5;
        const seg: Seg = {
          a: node(r.v[start]), b: node(r.v[k]), road, pts, len, rank, cls: r.cls, minor: r.minor,
          roundabout: j === 'roundabout' || j === 'circular',
          oneway: r.cls === BIKE ? !!road.oneway || tag(road, 'oneway') === 'yes' : !!road.oneway || tag(road, 'oneway') === '-1' || ((j === 'roundabout' || j === 'circular') && tag(road, 'oneway') !== 'no'),
          ambient: tag(road, 'access') !== 'private' && tag(road, 'motor_vehicle') !== 'private', count: countOf(road),
        };
        start = k;
        if (seg.a === seg.b && len < 5) continue;
        const mid = seg.a.segs.find((o) => (o.a === seg.b || o.b === seg.b) && Math.abs(o.len - len) < 1 && o.cls === seg.cls && (o.a === seg.a || !seg.oneway));
        if (mid) { const m = new Path(pts).at(len / 2, sample()); if (new Path(mid.pts).project(m.x, m.z).dist < 0.5) continue; }
        seg.a.segs.push(seg); if (seg.b !== seg.a) seg.b.segs.push(seg);
      }
    }
    this.dissolve();
  }

  private dissolve() {
    const drop = (n: Node, s: Seg) => n.segs.splice(n.segs.indexOf(s), 1);
    const flipped = (s: Seg): number[] => { const o: number[] = []; for (let i = s.pts.length - 2; i >= 0; i -= 2) o.push(s.pts[i], s.pts[i + 1]); return o; };
    for (const n of this.nodes) {
      if (n.segs.length !== 2) continue;
      let [p, q] = n.segs;
      if (p.a === p.b || q.a === q.b) continue;
      if (n.key !== undefined && this.world && [p, q].some((s) => this.world!(n.key!, (s.a === n ? s.head : s.tail) ?? s.road).kind !== 'none')) { n.signalled = true; continue; }
      const A = p.road, B = q.road;
      if (A !== B && !this.stub(n, p, q)) {
        if (A.kind !== B.kind || A.name !== B.name || p.oneway !== q.oneway || p.cls !== q.cls || A.lanes !== B.lanes || !!A.bridge !== !!B.bridge || !!A.tunnel !== !!B.tunnel || level(A) !== level(B) || !!A.bikeLane !== !!B.bikeLane || Math.abs((A.width || 0) - (B.width || 0)) > 1 || Math.abs((A.speedLimit || 0) - (B.speedLimit || 0)) > 1.5 || p.ambient !== q.ambient) continue;
        const flip = (p.a === n) !== (q.b === n), pa0 = parkedEdge(A, 'left'), pa1 = parkedEdge(A, 'right');
        const ta = A.tags ?? {}, tb = B.tags ?? {}, own = (t: Record<string, string>, f: boolean) => t[f ? 'lanes:backward' : 'lanes:forward'] ?? '';
        if (ta['lanes:both_ways'] !== tb['lanes:both_ways'] || own(ta, false) !== own(tb, flip) || own(ta, true) !== own(tb, !flip) || bikeSide(ta, 'left') !== bikeSide(tb, flip ? 'right' : 'left') || bikeSide(ta, 'right') !== bikeSide(tb, flip ? 'left' : 'right')) continue;
        if (pa0 !== parkedEdge(B, flip ? 'right' : 'left') || pa1 !== parkedEdge(B, flip ? 'left' : 'right')) continue;
      }
      if (p.len + q.len > 400) continue;
      if (p.oneway) {
        if (q.b === n) [p, q] = [q, p];
        if (p.b !== n || q.a !== n) continue;
      }
      const pa = p.b === n ? p.a : p.b, qb = q.a === n ? q.b : q.a;
      if (pa === qb) continue;
      const pp = p.b === n ? p.pts : flipped(p), qp = q.a === n ? q.pts : flipped(q);
      const m = pp.length;
      const u1 = pp[m - 2] - pp[m - 4], u2 = pp[m - 1] - pp[m - 3], w1 = qp[2] - qp[0], w2 = qp[3] - qp[1];
      if (Math.abs(turnAngle(u1, u2, w1, w2)) > 1.0) continue;
      const keep = p.len >= q.len ? p : q;
      const merged: Seg = { ...keep, a: pa, b: qb, pts: [...pp, ...qp.slice(2)], len: p.len + q.len };
      merged.count = p.count && q.count ? (p.count * p.len + q.count * q.len) / merged.len : keep.count;
      merged.head = (p.b === n ? p.head : p.tail) ?? p.road;
      merged.tail = (q.a === n ? q.tail : q.head) ?? q.road;
      drop(pa, p); drop(qb, q); n.segs = [];
      pa.segs.push(merged); qb.segs.push(merged);
    }
  }

  private stub(n: Node, p: Seg, q: Seg) {
    if (!this.world || p.cls === BIKE || p.cls !== q.cls || p.oneway !== q.oneway || p.minor !== q.minor || p.roundabout || q.roundabout) return false;
    if (!!p.road.bridge !== !!q.road.bridge || Math.abs(p.rank - q.rank) > 2) return false;
    const s = p.len < q.len ? p : q;
    return this.short(s, s.a === n ? s.b : s.a);
  }

  private short(s: Seg, far: Node) {
    if (!this.world || far.key === undefined || far.segs.length < 3 || s.len > 40 || (s.oneway && s.b !== far)) return false;
    const c = this.world(far.key, (s.b === far ? s.tail : s.head) ?? s.road);
    return c.stopDistance > (c.kind === 'none' ? s.len * 0.5 : s.len - 8);
  }

  private prune(bounds?: Bounds) {
    const nearEdge = (n: Node) => !!bounds && Math.min(n.x - bounds.minX, bounds.maxX - n.x, n.z - bounds.minZ, bounds.maxZ - n.z) < 60;
    const anyStreet = this.nodes.some((n) => n.segs.some((s) => !s.minor));
    for (let pass = 0; pass < 4; pass++) {
      let removed = 0;
      for (const n of this.nodes) {
        if (n.segs.length !== 1) continue;
        const s = n.segs[0], o = s.a === n ? s.b : s.a;
        if (o.segs.length < 2) continue;
        const chain = [s];
        let len = s.len, cur = o, prev = s;
        while (cur.segs.length === 2 && len < 200) {
          prev = cur.segs[0] === prev ? cur.segs[1] : cur.segs[0];
          chain.push(prev); len += prev.len; cur = prev.a === cur ? prev.b : prev.a;
        }
        if (cur.segs.length < 3) continue;
        const limit = s.minor && anyStreet ? (s.cls === BIKE ? 30 : 70) : 12;
        if (len >= limit || (!s.minor && nearEdge(n))) continue;
        for (const c of chain) for (const m of [c.a, c.b]) { const i = m.segs.indexOf(c); if (i >= 0) m.segs.splice(i, 1); }
        removed++;
      }
      if (!removed) break;
    }
    this.dissolve();
  }

  private makeEdges() {
    const o = sample();
    for (const n of this.nodes) for (const s of n.segs) {
      if (s.a !== n) continue;
      const r = s.road, rev: number[] = [];
      for (let i = s.pts.length - 2; i >= 0; i -= 2) rev.push(s.pts[i], s.pts[i + 1]);
      const mk = (a: Node, b: Node, pts: number[], fwd: boolean, cls = s.cls) => {
        const e = new Edge(this.edges.length, r, a, b, new Path(simplify(pts)));
        e.rank = s.rank; e.cls = cls; e.oneway = s.oneway; e.roundabout = s.roundabout; e.private = !s.ambient;
        e.width = clamp(r.width > 0 ? r.width : DEF_W[r.kind] ?? 8, s.cls === BIKE ? 1 : 2.5, 40);
        e.count = s.count;
        const def = [4, 6, 11, 11, 13, 15.5, 18][Math.round(s.rank)] ?? 11;
        e.speed = clamp(Number(r.speedLimit) > 0.5 ? r.speedLimit : def, 4, 32);
        if (cls === BIKE) e.speed = 7;
        e.signalKey = b.key ?? `@${b.x.toFixed(1)},${b.z.toFixed(1)}`;
        const end = fwd ? s.tail : s.head;
        if (end && end !== r) {
          e.road = end;
          if (!s.oneway && (Number(tag(end, 'lanes:both_ways')) > 0) !== (Number(tag(r, 'lanes:both_ways')) > 0)) e.layout = r;
          else e.layout = mainLayout(end, r, s.len);
        }
        e.forward = !s.head && !s.tail ? fwd : this.alongData(e, Math.max(0, e.center.len - 2));
        if (e.oneway) e.forward = true;
        e.center.at(Math.min(10, e.center.len), o);
        let d = Math.hypot(o.x - a.x, o.z - a.z) || 1;
        e.outX = (o.x - a.x) / d; e.outZ = (o.z - a.z) / d;
        e.center.at(Math.max(0, e.center.len - 10), o);
        d = Math.hypot(b.x - o.x, b.z - o.z) || 1;
        e.inX = (b.x - o.x) / d; e.inZ = (b.z - o.z) / d;
        this.edges.push(e); a.outs.push(e); b.ins.push(e);
        return e;
      };
      const f = mk(n, s.b, s.pts, true);
      if (!s.oneway) { f.rev = mk(s.b, n, rev, false); f.rev.rev = f; }
    }

    for (const n of this.nodes) {
      const major = n.segs.filter((s) => !s.minor).length;
      const d = n.segs.length;
      n.junction = d >= 3 || (d === 2 && n.signalled);
      n.minor = d >= 3 && (major === 2 || (major === 0 && n.segs.filter((s) => s.cls !== BIKE).length === 2));
      for (const e of n.ins) {
        for (const f of n.outs) {
          if (f === e.rev || !(e.cls & f.cls)) continue;
          const angle = turnAngle(e.inX, e.inZ, f.outX, f.outZ);
          if (Math.abs(angle) > 2.75 && n.outs.length > 2) continue;
          if (e.oneway && f.oneway && Math.abs(angle) > 2.2 && e.road.name && e.road.name === f.road.name && n.outs.some((q) => q !== f && q.road.name === e.road.name && q.cls & e.cls) && Math.hypot(e.from.x - f.to.x, e.from.z - f.to.z) < Math.max(e.center.len, f.center.len) * 0.8) continue;
          e.moves.push({ to: f, angle, turn: Math.abs(angle) < 0.6 ? 'straight' : angle > 0 ? 'left' : 'right', shift: 0 });
        }
        for (const cls of [CAR, BUS, BIKE])
          if (e.cls & (e.rev?.cls ?? 0) & cls && !e.moves.some((m) => m.to.cls & cls)) {
            const u = e.moves.find((m) => m.turn === 'uturn');
            if (!u) e.moves.push({ to: e.rev!, angle: Math.PI, turn: 'uturn', shift: 0 });
          }
      }
    }
  }

  private nearestJunction(x: number, z: number, r: number, grid: Grid<Node>) {
    let best: Node | undefined, bd = r;
    grid.each(x, z, r, (n) => { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; best = n; } });
    return best;
  }

  private controls(props: Prop[]) {
    const grid = new Grid<Node>(32);
    for (const n of this.nodes) if (n.junction) grid.add(n, n.x, n.z);
    const isSignal = (p: Prop) => /signal|traffic_light/.test(p.kind) && !/pedestrian|crossing_only|rail|signal_pole|signal_cabinet/.test(p.kind) && tag(p, 'highway') !== 'crossing';
    const isStop = (p: Prop) => p.kind === 'stop' || p.kind === 'all_way_stop' || /stop_?sign/.test(p.kind) || tag(p, 'highway') === 'stop';
    const isYield = (p: Prop) => /yield|give_way/.test(p.kind) || tag(p, 'highway') === 'give_way';
    const stops = props.filter((p) => p.at && isStop(p));
    let junctions = 0;
    for (const n of this.nodes) if (n.junction && !n.minor) junctions++;

    for (const p of props) {
      if (!p.at || !isSignal(p)) continue;
      let n = this.nearestJunction(p.at[0], p.at[1], 22, grid);
      if (n?.minor) {
        let alt: Node | undefined, bd = 25;
        grid.each(p.at[0], p.at[1], 25, (m) => { const d = Math.hypot(m.x - p.at[0], m.z - p.at[1]); if (!m.minor && d < bd) { bd = d; alt = m; } });
        n = alt ?? n;
      }
      if (!n) continue;
      n.signalled = true; n.minor = false;
    }

    const controlled = new Set<Node>();
    const egrid = new Grid<{ e: Edge }>(32);
    if (stops.length || props.some(isYield)) for (const n of this.nodes) if (n.junction) for (const e of n.ins) {
      const o = e.center.at(Math.max(0, e.center.len - 40), sample());
      egrid.add({ e }, o.x, o.z, n.x, n.z);
    }
    for (const p of props) {
      if (!p.at) continue;
      const stop = isStop(p);
      if (!stop && !isYield(p)) continue;
      const kind: Control = stop ? 'stop' : 'yield';
      this.mappedStops++;
      const [x, z] = p.at;
      const exact = this.nearestJunction(x, z, p.kind === 'all_way_stop' || tag(p, 'stop') === 'all' ? 20 : 1.5, grid);
      if (exact) { for (const e of exact.ins) e.control = kind; controlled.add(exact); exact.minor = false; continue; }
      let best: Edge | undefined, bs = Infinity;
      const dir = tag(p, 'direction');
      egrid.each(x, z, 20, ({ e }) => {
        if (!(e.cls & (CAR | BUS))) return;
        const h = e.center.project(x, z), left = e.center.len - h.s;
        if (h.dist > Math.max(8, e.width / 2 + 6) || left > 40 || (left < 0.5 && h.dist > 2)) return;
        let score = left * 0.25 + (h.dist < 1 ? h.dist : Math.abs(h.dist - e.width / 2 - 1.5) * 1.5 + Math.max(0, e.width / 2 - h.dist) + e.rank * 2.5);
        if (h.dist >= 1 && left < h.dist) score += (h.dist - left) * 1.5;
        if (h.dist < 1 && (dir === 'forward' || dir === 'backward')) { if ((dir === 'forward') !== this.alongData(e, h.s)) score += 50; }
        else if (h.dist >= 1 && h.lat < 0) score += 20;
        if (p.yaw !== undefined && h.dist >= 1) {
          const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
          if (fx * e.inX + fz * e.inZ > 0.5) score += 8;
        }
        if (e.center.len < 15 && left > e.center.len - 1) score += 10;
        if (score < bs) { bs = score; best = e; }
      });
      if (best) { best.control = kind; controlled.add(best.to); if (best.to.minor && !isMinorEdge(best)) best.to.minor = false; }
    }

    for (const n of controlled) {
      const ins = n.ins.filter((e) => e.cls & (CAR | BUS));
      const top = Math.max(...ins.map((e) => e.rank)), mains = ins.filter((e) => e.rank === top);
      if (top >= 4 && mains.length === 2 && mains.filter((e) => e.control === 'stop').length === 1 && ins.some((e) => e.rank === 2 || e.rank <= top - 2)) {
        for (const e of mains) e.control = 'free';
        for (const e of ins) if (e.rank < top) e.control = 'stop';
      }
      const minors = ins.some((e) => e.rank < top), any = ins.some((e) => e.control !== 'free');
      if (minors && any && mains.every((e) => e.control === 'free')) for (const e of ins) if (e.rank < top && e.control === 'free') e.control = e.rank >= 2 ? 'stop' : 'yield';
    }

    const infer = this.mappedStops < junctions * 0.08;
    for (const n of this.nodes) {
      if (!n.junction) continue;
      if (n.signalled) { for (const e of n.ins) e.control = 'signal'; continue; }
      if (controlled.has(n)) continue;
      const ins = n.ins.filter((e) => e.cls & (CAR | BUS));
      const through = ins.filter((e) => e.roundabout);
      if (through.length) { for (const e of ins) if (!e.roundabout) e.control = 'yield'; continue; }
      let top = -1;
      for (const s of n.segs) if (s.cls & (CAR | BUS)) top = Math.max(top, s.rank);
      const majors = n.segs.filter((s) => s.rank === top);
      if (majors.length >= 2) {
        for (const e of ins) if (e.rank < top) e.control = infer && e.rank >= 2 && top >= 3 ? 'stop' : 'yield';
        if (majors.length >= 3 && infer && top >= 2 && top <= 4 && !this.shortLink(n)) for (const e of ins) e.control = 'stop';
      } else if (n.segs.length === 3) {
        for (const e of ins) if (!e.moves.some((m) => m.turn === 'straight') && e.cls !== BIKE) e.control = infer && top >= 2 && !this.shortLink(n) ? 'stop' : 'yield';
      }
    }
  }

  private adopt(control: WorldControl) {
    for (const n of this.nodes) {
      if (!n.junction) continue;
      let known = false, lit = false;
      for (const e of n.ins) {
        const c = e.cls & (CAR | BUS) ? control(e.signalKey, e.road) : null;
        if (!c || (c.kind === 'none' && !(c.stopDistance > 0))) continue;
        known = true;
        if (c.kind === 'signal') lit = true;
        e.stopAt = c.stopDistance || 0;
        e.control = c.kind === 'none' ? (e.control === 'stop' || e.control === 'signal' ? (this.yields(e) ? 'yield' : 'free') : e.control) : c.kind;
      }
      n.signalled = lit;
      if (!known) { for (const e of n.ins) if (e.control === 'signal') e.control = this.yields(e) ? 'yield' : 'free'; continue; }
      if (lit) n.minor = false;
      for (const e of n.ins) if (!e.stopAt && e.control === 'signal') e.control = 'yield';
    }
  }

  private yields(e: Edge) { return e.to.segs.some((s) => s.rank > e.rank) || !e.moves.some((m) => m.turn === 'straight'); }

  private alongData(e: Edge, s: number, road = e.road) {
    const p = road.points, q = e.center.at(s, sample());
    let best = Infinity, fwd = true;
    for (let i = 0; i < p.length - 1; i++) {
      const dx = p[i + 1][0] - p[i][0], dz = p[i + 1][1] - p[i][1], l2 = dx * dx + dz * dz || 1;
      const t = clamp(((q.x - p[i][0]) * dx + (q.z - p[i][1]) * dz) / l2, 0, 1), d = Math.hypot(q.x - p[i][0] - dx * t, q.z - p[i][1] - dz * t);
      if (d < best) { best = d; fwd = dx * q.dx + dz * q.dz > 0; }
    }
    return fwd;
  }

  private shortLink(n: Node) { return n.segs.some((s) => !s.minor && s.len < 20 && (s.a === n ? s.b : s.a).segs.length >= 3); }

  private group() {
    for (const n of this.nodes) {
      if (!n.junction || n.group) continue;
      const g = new Group();
      n.group = g; g.nodes.push(n);
      for (let i = 0; i < g.nodes.length; i++) {
        const m = g.nodes[i];
        for (const s of m.segs) {
          const o = s.a === m ? s.b : s.a;
          if (o.group || !o.junction || s.minor || m.minor || s.roundabout) continue;
          if (o.minor) {
            if (g.nodes.length < 6 && this.short(s, m)) { o.group = g; o.minor = false; g.nodes.push(o); }
            continue;
          }
          const lim = s.rank >= 3 && (s.oneway || m.segs.some((q) => q.oneway)) ? 24 : 20;
          if (s.len > lim || g.nodes.length >= 5 || Math.hypot(o.x - n.x, o.z - n.z) > 34) continue;
          o.group = g; g.nodes.push(o);
        }
      }
      for (const m of g.nodes) { g.x += m.x / g.nodes.length; g.z += m.z / g.nodes.length; g.signalled ||= m.signalled; }
      if (g.nodes.length > 1) for (const m of g.nodes) for (const e of m.ins) {
        if (e.from.group !== g || !e.stopAt) continue;
        const up = e.from.ins.find((q) => q.from.group !== g && q.cls & e.cls && q.moves.some((v) => v.to === e && v.turn === 'straight'));
        if (!up || up.stopAt) continue;
        up.stopAt = Math.max(3, e.stopAt - e.center.len);
        up.control = e.control; up.signalKey = e.signalKey; up.signalRoad = e.road;
      }
      if (g.nodes.length > 1) for (const m of g.nodes) {
        for (const e of m.outs) if (e.to.group === g) { e.internal = true; e.control = 'free'; }
      }
      const ext = g.nodes.flatMap((m) => m.ins).filter((e) => !e.internal);
      if (g.signalled) for (const e of ext) e.control = 'signal';
      else if (g.nodes.length > 1 && ext.some((e) => e.control === 'stop') && this.mappedStops === 0) {
        const top = Math.max(...ext.map((e) => e.rank));
        for (const e of ext) e.control = e.rank < top ? 'yield' : 'free';
      }
      const all = g.nodes.flatMap((m) => [...m.ins.map((e) => [e.inX, e.inZ, e.rank]), ...m.outs.map((e) => [e.outX, e.outZ, e.rank])]);
      const ref = all.sort((a, b) => b[2] - a[2])[0] ?? [0, 1, 0];
      for (const e of ext) e.phase = Math.abs(e.inX * ref[0] + e.inZ * ref[1]) > 0.7 ? 0 : 1;
      g.entries = ext;
      g.offset = Math.abs(Math.sin(g.x * 12.9898 + g.z * 78.233) * 43758.5453) % 1 * 60;
      this.groups.push(g);
    }
  }

  private setback(e: Edge, n: Node, atEnd: boolean) {
    const len = e.center.len;
    if (n.segs.length <= 1) return Math.min(e.rev ? 4 : 0, len * 0.2);
    const dx = atEnd ? -e.inX : e.outX, dz = atEnd ? -e.inZ : e.outZ;
    let back = 0, bend = 0, clear = 0;
    for (const o of [...n.outs, ...n.ins]) {
      if (o === e || o === e.rev) continue;
      const leaving = o.from === n && n.outs.includes(o);
      const ox = leaving ? o.outX : -o.inX, oz = leaving ? o.outZ : -o.inZ;
      const ang = Math.abs(turnAngle(dx, dz, ox, oz));
      bend = Math.max(bend, Math.PI - ang);
      if (!n.junction) continue;
      if (e.cls !== BIKE && (e.rank >= 2 || n.segs.filter((s) => s.cls !== BIKE).length === 2)) {
        if (n.minor) { back = Math.max(back, 1.5); continue; }
        if (o.cls === BIKE) continue;
      }
      if (e.internal) { back = Math.max(back, Math.min(o.width / 2, 4)); continue; }
      if (ang > 2.5) { back = Math.max(back, 2); continue; }
      const reach = Math.min(16, Math.max(o.width / 2, (o.width / 2 + (e.width / 2) * Math.cos(ang)) / clamp(Math.sin(ang), 0.5, 1)));
      back = Math.max(back, reach + (e.cls === BIKE ? 0.5 : n.signalled ? 3.5 : 1.5));
      if (ang > 0.9 && o.rank >= 2 && e.rank >= 2) clear = Math.max(clear, Math.min(reach, o.width / 2 + 2));
    }
    if (!n.junction) back = bend > 0.7 ? 6 : bend > 0.25 ? 3 : 0.5;
    if (n.junction && !n.minor && !e.internal) {
      const line = atEnd ? e.stopAt : e.rev?.stopAt ?? 0;
      if (line > 0) back = Math.max(2, line - 1, line < clear - 0.5 ? clear + 0.5 : 0);
    }
    if (e.cls === BIKE && !n.junction) back = Math.min(back, 2);
    if (e.roundabout) back = Math.min(back, 3);
    return Math.min(back, n.junction ? 24 : 8, len * (n.junction ? 0.4 : 0.3));
  }

  private layLanes() {
    for (const e of this.edges) {
      const r = e.layout ?? e.road, len = e.center.len;
      let s0 = this.setback(e, e.from, false), back = this.setback(e, e.to, true);
      if (e.stopAt - 1 > back && !e.internal && !e.to.minor && !e.roundabout) {
        back = Math.min(e.stopAt - 1, len * 0.7);
        s0 = Math.min(s0, len - back - Math.min(4, len * 0.2));
      }
      const s1 = Math.max(s0 + 0.05, len - back);
      const radius = e.cls === BIKE ? 3 : 9;
      const lane = (lat: number, i: number) => {
        const l = new Lane(new Path(smoothLine(e.center.slice(s0, s1, lat), radius)), e);
        l.lat = lat; l.index = i;
        return l;
      };
      const half = e.width / 2, fwd = e.layout ? this.alongData(e, len / 2, r) : e.forward;
      const sec = section(r, e.width, e.oneway), n = fwd ? sec.fwd : sec.back || sec.fwd, lw = sec.w;
      const pr = parkedEdge(r, fwd ? 'right' : 'left'), edgeR = pr ? pr - 0.3 : half - 0.5;
      const left = e.oneway ? -(n * lw) / 2 : sec.inset;
      const bikeTag = fwd ? sec.bikeRight : sec.bikeLeft, spare = half - (left + n * lw);
      const bikeW = !bikeTag ? 0 : pr ? 1.5 : spare >= 1 ? Math.min(1.8, spare - 0.25) : 0;
      e.laneW = lw;
      if (e.cls & (CAR | BUS)) {
        const turns = turnsOf(e.road, e.forward);
        for (let i = 0; i < n; i++) {
          const l = lane(e.oneway || left + lw * n <= half + 0.1 ? left + (i + 0.5) * lw : clamp(left + (i + 0.5) * lw, 0.5, Math.max(0.5, half - 0.9)), i);
          const arrow = turns && n > 1 && e.to.junction && !e.to.minor ? (turns.length === n ? turns[i] : '') : '';
          if (/left|right|through/.test(arrow)) l.turns = arrow;
          e.lanes.push(l);
        }
        if (!e.oneway) e.count *= 0.5;
        const guess = DENSITY[e.kind] ?? (e.rank >= 5 ? 12 : e.rank >= 3 ? 6 : 2);
        e.density = e.private || !(e.cls & CAR) ? 0 : e.count ? countedDensity(e.count / n) : guess;
      }
      if (e.internal) for (const l of e.lanes) l.group = e.to.group;
      if (e.cls & BIKE) {
        let b: Lane;
        if (!e.lanes.length) b = lane(!e.rev ? 0 : Math.min(0.6, half * 0.5), 0);
        else {
          const outer = e.lanes[e.lanes.length - 1];
          const room = edgeR - outer.lat;
          let painted = 0;
          if (bikeW && pr) painted = Math.max(outer.lat + 1.9, Math.min(left + n * lw + 0.75, pr - 0.6));
          else if (bikeW) {
            const gap = clamp(spare - 0.25 - 1.6, 0, bikeGap(r.tags ?? {}, fwd ? 'right' : 'left'));
            painted = left + n * lw + (gap > 0.4 ? gap + Math.min(1.8, spare - 0.25 - gap) / 2 : bikeW / 2);
          }
          b = lane(painted || outer.lat + (room >= 1.9 ? Math.min(room, 2.3) : Math.max(0, Math.min(pr ? 0 : room, 0.8))), 0);
          if (b.lat - outer.lat < 1.85) b.shared = outer;
        }
        b.isBike = true;
        if (e.internal) b.group = e.to.group;
        e.bike = b;
        const sharrows = tag(r, 'cycleway:sharrows'), marked = sharrows === 'both' || sharrows === (fwd ? 'right' : 'left') || /shared_lane/.test(tag(r, fwd ? 'cycleway:right' : 'cycleway:left') ?? tag(r, 'cycleway:both') ?? '');
        e.bikeDensity = e.private ? 0 : !e.lanes.length ? 7 : bikeW ? 5 : marked ? (b.shared ? 1.2 : 3.2) : b.shared ? 0.5 : e.rank >= 6 ? 0.6 : e.rank >= 4 ? 2.2 : 2;
      }
    }
  }

  private crossings(props: Prop[]) {
    const list = props.filter((p) => p.at && /cross/.test(p.kind) && !/rail|level_crossing/.test(p.kind));
    if (!list.length) return;
    const g = new Grid<Edge>(32);
    for (const e of this.edges) if (e.lanes.length) {
      const c = e.center.pts;
      for (let i = 0; i + 3 < c.length; i += 2) g.add(e, c[i], c[i + 1], c[i + 2], c[i + 3]);
    }
    for (const p of list) {
      const done = new Set<Edge>();
      g.each(p.at[0], p.at[1], 8, (e) => {
        if (done.has(e)) return;
        done.add(e);
        if (e.center.project(p.at[0], p.at[1]).dist > e.width / 2 + 1) return;
        for (const l of e.lanes) {
          const s = l.path.project(p.at[0], p.at[1]).s;
          if (!(l.crossings ??= []).some((q) => Math.abs(q - s) < 4)) l.crossings.push(s);
        }
      });
    }
  }

  private markRoam(cls: number) {
    const ok = (e: Edge) => (e.cls & cls) !== 0;
    const roamOk = (e: Edge) => ok(e) && (cls !== CAR || ((e.kind !== 'service' || !this.hasStreets()) && !e.private));
    let comp = scc(this.edges.filter(roamOk), (e) => e.moves.filter((m) => roamOk(m.to)).map((m) => m.to));
    if (cls === CAR && comp.size < 4) comp = scc(this.edges.filter(ok), (e) => e.moves.filter((m) => ok(m.to)).map((m) => m.to));
    for (const e of comp) { e.roam |= cls; if (cls === CAR && e.density < 1 && !this.hasStreets()) e.density = 2; }
  }

  private portals(b: Bounds) {
    if (b.maxX - b.minX < 1000 || b.maxZ - b.minZ < 1000) return;
    const cutOff = (n: Node) => Math.min(n.x - b.minX, b.maxX - n.x, n.z - b.minZ, b.maxZ - n.z) < 30 && n.segs.filter((s) => !s.minor).length === 1;
    const open = new Set<Edge>();
    for (const e of this.edges) {
      if (!e.density || e.rank < 2) continue;
      const dir = cutOff(e.to) && !cutOff(e.from) ? 1 : cutOff(e.from) && !cutOff(e.to) ? -1 : 0;
      if (!dir) continue;
      e.portal = dir;
      let cur = e, run = 0;
      const chain: Edge[] = [];
      while (!(cur.roam & CAR) && run < 200) {
        chain.push(cur); run += cur.center.len;
        const next = (dir > 0 ? cur.revMoves : cur.moves.filter((m) => m.turn !== 'uturn').map((m) => m.to)).filter((q) => q.cls & CAR && q !== e.rev && q.density);
        if (!next.length) break;
        cur = next.find((q) => q.roam & CAR) ?? next[0];
      }
      if (cur.roam & CAR) for (const c of chain) open.add(c); else e.portal = 0;
    }
    for (const c of open) c.roam |= CAR;
  }
  private streets: boolean | undefined;
  private hasStreets() { return (this.streets ??= this.edges.some((e) => e.cls & CAR && e.kind !== 'service')); }


  bendsOf(l: Lane) { return (l.bends ??= bends(l.path, 3.4, 30)); }

  edgesNear(x: number, z: number, r: number): Set<Edge> {
    const out = new Set<Edge>();
    this.index.each(x, z, r, (e) => { out.add(e); });
    return out;
  }

  near(x: number, z: number, r: number, cls: number, filter?: (e: Edge) => boolean): Hit[] {
    const out: Hit[] = [];
    for (const e of this.edgesNear(x, z, r)) {
      if (!(e.cls & cls) || (filter && !filter(e))) continue;
      if (e.center.project(x, z).dist > r + e.width) continue;
      const lanes = cls === BIKE ? (e.bike ? [e.bike] : []) : e.lanes;
      for (const lane of lanes) {
        const h = lane.path.project(x, z);
        if (h.dist <= r) out.push({ lane, s: h.s, dist: h.dist });
      }
    }
    return out.sort((a, b) => a.dist - b.dist);
  }

  link(from: Lane, move: Move): Lane {
    let l = from.links.get(move.to);
    if (l) return l;
    const to = move.to;
    let dst: Lane, legal = true;
    if (from.isBike) dst = to.bike ?? to.lanes[to.lanes.length - 1];
    else if (!to.lanes.length) dst = to.bike!;
    else {
      const a = from.edge.lanes.length, b = to.lanes.length, i = from.index;
      const marked = this.marked(from, move);
      if (marked) { dst = marked.dst; legal = marked.legal; }
      else if (move.turn === 'straight') {
        dst = onto(from, to, move.shift);
      } else {
        const right = move.turn === 'right', wide = a > 1 && this.wideTurn(from.edge, move);
        legal = wide || i === (right ? a - 1 : 0);
        dst = to.lanes[wide ? Math.round((i * (b - 1)) / (a - 1)) : right ? b - 1 : 0];
      }
    }
    l = this.linkTo(from, dst, move);
    l.legal = legal;
    from.links.set(move.to, l);
    return l;
  }

  private beyond(m: Move): Turn[] {
    if (!m.to.internal || m.turn !== 'straight') return [m.turn];
    return m.to.moves.filter((q) => q.to.cls & (CAR | BUS) && q.turn !== 'uturn' && q.to.rank >= 2).map((q) => q.turn);
  }

  private carryArrows() {
    const carried: [Lane, string[]][] = [];
    for (const up of this.edges) {
      if (up.internal || !up.lanes.some((q) => q.turns)) continue;
      for (const m of up.moves) if (m.turn === 'straight' && m.to.internal && m.to.lanes.length && !m.to.lanes.some((q) => q.turns)) {
        const feed = up.lanes.map((q) => this.link(q, m)).filter((q) => q.legal);
        for (const l of m.to.lanes) {
          const src = feed.filter((q) => q.dst === l).map((q) => q.src!.turns);
          if (src.length && src.every(Boolean)) carried.push([l, src]);
        }
      }
    }
    for (const [l, src] of carried) l.turns = src.join(';');
  }

  private marked(from: Lane, move: Move): { dst: Lane; legal: boolean } | null {
    const e = from.edge, to = move.to;
    if (e.lanes.length < 2 || e.approach || move.turn === 'uturn' || to.rank < 2 || !e.lanes.some((l) => l.turns)) return null;
    const arrows = e.lanes.map((l) => l.turns);
    const can = (k: number, t: Turn) => (arrows[k] ? arrows[k].includes(t === 'straight' ? 'through' : t) : t === 'straight');
    const opts = this.beyond(move);
    const turn = opts.includes('straight') ? 'straight' : opts.includes('left') ? 'left' : 'right';
    const mine = e.lanes.filter((_, k) => opts.some((t) => can(k, t)));
    if (!mine.length) return null;
    if (turn === 'straight' && mine.length > e.lanes.filter((_, k) => can(k, 'straight')).length) {
      const k = from.index, th = e.lanes.filter((_, q) => can(q, 'straight')), b = to.lanes.length;
      const at = th.indexOf(from);
      const j = at >= 0 ? (th.length < b ? b - th.length + at : at) : can(k, 'left') ? 0 : b - 1;
      return { dst: to.lanes[clamp(j, 0, b - 1)], legal: opts.some((t) => can(k, t)) };
    }
    const k = mine.indexOf(from), b = to.lanes.length;
    const at = k >= 0 ? k : clamp(mine.filter((l) => l.index < from.index).length, 0, mine.length - 1);
    const slack = b - mine.length;
    const first = turn === 'left' ? 0 : turn === 'right' ? slack : clamp(move.shift + mine[0].index, Math.min(0, slack), Math.max(0, slack));
    return { dst: to.lanes[clamp(first + at, 0, b - 1)], legal: k >= 0 };
  }

  private wideTurn(e: Edge, m: Move) { return e.moves.every((o) => o === m || o.turn === 'uturn' || !(o.to.cls & (CAR | BUS)) || (o.to.rank < 2 && e.rank >= 2)); }

  linkTo(from: Lane, dst: Lane, move: Move): Lane {
    const hit = from.anyLinks.get(dst);
    if (hit) return hit;
    const a = from.path.at(from.len, sample()), b = dst.path.at(0, sample());
    const l = new Lane(pathWay(from, dst, move, curve) ?? curve(a, b, move), move.to);
    l.src = from; l.dst = dst; l.move = move; l.index = dst.index; l.isBike = from.isBike;
    l.group = from.edge.to.group;
    const bs = bends(l.path, 3.0, 30);
    l.vmax = bs.reduce((v, q) => Math.min(v, q.v), 99);
    if (move.turn === 'uturn') l.vmax = 3;
    else if (Math.abs(move.angle) > 0.8) l.vmax = clamp(l.vmax, 3.5, 7.5);
    else if (move.turn === 'straight') {
      const d = Math.hypot(b.x - a.x, b.z - a.z), side = Math.abs((b.x - a.x) * a.dz - (b.z - a.z) * a.dx);
      l.vmax = Math.max(l.vmax, side < 0.8 ? 99 : clamp(5 + (d / side) * 1.3, 6, 14));
    }
    from.anyLinks.set(dst, l);
    return l;
  }

  conflict(a: Lane, b: Lane): Conflict | null {
    let c = a.conflicts.get(b);
    if (c !== undefined) return c;
    c = null;
    const root = (l: Lane) => l.shared ?? l;
    const sa = root(a.src ?? a), sb = root(b.src ?? b), da = root(a.dst ?? a), db = root(b.dst ?? b);
    const linkPair = !!a.src && !!b.src;
    if (a !== b && (linkPair ? !inTurn(a, b) : sa !== db && sb !== da)) {
      const same = linkPair && sa === sb, merge = linkPair && da === db;
      const pa = probe(a), pb = probe(b);
      const th = a.isBike || b.isBike ? (a.isBike && b.isBike ? 0.9 : 1.8) : 2.5;
      if ((linkPair || sa.edge !== sb.edge) && pa[0] - th <= pb[2] && pb[0] - th <= pa[2] && pa[1] - th <= pb[3] && pb[1] - th <= pa[3]) {
        let s0 = Infinity, s1 = -1, o0 = Infinity, o1 = -1;
        for (let i = 4; i < pa.length; i += 3) for (let j = 4; j < pb.length; j += 3) {
          const dx = pa[i] - pb[j], dz = pa[i + 1] - pb[j + 1];
          if (dx * dx + dz * dz > th * th) continue;
          if (pa[i + 2] < s0) s0 = pa[i + 2];
          if (pa[i + 2] > s1) s1 = pa[i + 2];
          if (pb[j + 2] < o0) o0 = pb[j + 2];
          if (pb[j + 2] > o1) o1 = pb[j + 2];
        }
        if (merge) { s1 = a.len; o1 = b.len; s0 = Math.min(s0, a.len); o0 = Math.min(o0, b.len); }
        const parallel = linkPair && !merge && !same && sa.edge === sb.edge && da.edge === db.edge;
        if (s1 >= 0 && !parallel) {
          c = { other: b, s0, s1, o0: same ? -1 : o0, merge };
          b.conflicts.set(a, { other: a, s0: o0, s1: o1, o0: same ? -1 : s0, merge });
        }
      }
    }
    c = widenConflict(a, b, c);
    a.conflicts.set(b, c);
    if (!c) b.conflicts.set(a, null);
    return c;
  }
}

const isMinorEdge = (e: Edge) => e.rank < 2;

function curve(a: Sample, b: Sample, move: Move): Path {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  if (d < 0.3) return new Path([a.x, a.z, a.x + a.dx * 0.05, a.z + a.dz * 0.05]);
  if (move.turn === 'uturn') {
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, depth = clamp(d * 1.2, 5, 7);
    const pts: number[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = (i / 16) * Math.PI, r = Math.max(d / 2, 0.5), bulge = Math.sin(t) * depth;
      const side = Math.cos(t) * (r + (d < 3 ? Math.sin(t) * 1.2 : 0));
      pts.push(mx - a.dz * side + a.dx * bulge, mz + a.dx * side + a.dz * bulge);
    }
    pts[0] = a.x; pts[1] = a.z; pts[pts.length - 2] = b.x; pts[pts.length - 1] = b.z;
    return new Path(pts);
  }
  if (d < 2.5) return new Path([a.x, a.z, b.x, b.z]);
  return bezier(a, b);
}

function probe(l: Lane): Float32Array {
  if (l.probes) return l.probes;
  const n = Math.max(2, Math.ceil(l.len)), out = new Float32Array(4 + (n + 1) * 3), o = sample();
  out[0] = out[1] = Infinity; out[2] = out[3] = -Infinity;
  for (let i = 0; i <= n; i++) {
    const s = (l.len * i) / n;
    l.path.at(s, o);
    out[4 + 3 * i] = o.x; out[5 + 3 * i] = o.z; out[6 + 3 * i] = s;
    out[0] = Math.min(out[0], o.x); out[1] = Math.min(out[1], o.z); out[2] = Math.max(out[2], o.x); out[3] = Math.max(out[3], o.z);
  }
  return (l.probes = out);
}

function simplify(p: number[]): number[] {
  const n = p.length / 2;
  if (n < 4) return p;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [0, n - 1];
  while (stack.length) {
    const j = stack.pop()!, i = stack.pop()!;
    const ax = p[2 * i], az = p[2 * i + 1], dx = p[2 * j] - ax, dz = p[2 * j + 1] - az, l = Math.hypot(dx, dz) || 1e-6;
    let bi = -1, bd = 0.25;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs((p[2 * k] - ax) * dz - (p[2 * k + 1] - az) * dx) / l;
      if (d > bd) { bd = d; bi = k; }
    }
    if (bi > 0) { keep[bi] = 1; stack.push(i, bi, bi, j); }
  }
  return p.filter((_, k) => keep[k >> 1]);
}

function scc(edges: Edge[], next: (e: Edge) => Edge[]): Set<Edge> {
  const idx = new Map<Edge, number>(), low = new Map<Edge, number>(), on = new Set<Edge>(), st: Edge[] = [];
  const comps: { list: Edge[]; len: number }[] = [];
  let count = 0;
  for (const root of edges) {
    if (idx.has(root)) continue;
    const work: { e: Edge; nx: Edge[]; i: number }[] = [];
    const open = (e: Edge) => { idx.set(e, count); low.set(e, count++); st.push(e); on.add(e); work.push({ e, nx: next(e), i: 0 }); };
    open(root);
    while (work.length) {
      const w = work[work.length - 1];
      if (w.i < w.nx.length) {
        const f = w.nx[w.i++];
        if (!idx.has(f)) open(f);
        else if (on.has(f)) low.set(w.e, Math.min(low.get(w.e)!, idx.get(f)!));
        continue;
      }
      work.pop();
      const e = w.e;
      if (work.length) { const p = work[work.length - 1].e; low.set(p, Math.min(low.get(p)!, low.get(e)!)); }
      if (low.get(e) === idx.get(e)) {
        const list: Edge[] = [];
        let len = 0, f: Edge;
        do { f = st.pop()!; on.delete(f); list.push(f); len += f.center.len; } while (f !== e);
        comps.push({ list, len });
      }
    }
  }
  const big = comps.reduce((m, c) => Math.max(m, c.len), 0);
  return new Set(comps.filter((c) => c.len >= Math.min(big, Math.max(600, big * 0.1))).flatMap((c) => c.list));
}

