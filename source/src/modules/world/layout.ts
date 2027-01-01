import type { Prop, XZ } from '../../core/data.ts';
import type { Zones } from './areas.ts';
import { hasMappedWalk } from './terrainfix/seams/one-walk.ts';
import { paveForks } from './fork-wedges.ts';
import { other, outDir, type Edge, type GNode, type Graph } from './graph.ts';
import { BRIDGE, CURB0, CURB1, DRIVE, Filed, GroundIndex, SEG, SHARED } from './ground-index.ts';
import type { Controller, Signals } from './signals.ts';
import { surf, surfaceOf, type Surf } from './surfaces.ts';
import { bikeKind, bikeOf, fitTurns, bikeSided, curbOf, hasCenter, sharrowOf, turnsOf, wayOf } from './tags.ts';
import type { Terrain } from './terrain.ts';
import { joinCrossings, stopBehindSpans } from './terrainfix/roads/fork-crossings.ts';
import { gradeSpans } from './terrainfix/rail/stream-spans.ts';
import { openLotCurbs } from './terrainfix/roads/lot-curbs.ts';
import { matchTwins, planMedians, type Medians } from './terrainfix/bridges/medians.ts';
import { isUnpaved } from './terrainfix/roads/unpaved.ts';
import { trimSpurCurbs } from './terrainfix/roads/spur-curbs.ts';
import { openDriveCurbs } from './seams-roads-curbs.ts';
import { taperedCover } from './terrainfix/roads/tapered-edge.ts';
import { omitWaysOnTrack } from './terrainfix/rail/maintenance.ts';
import type { Ramp } from './terrainfix/water/ramp.ts';
import { openUnderpasses } from './underpass.ts';
import { Grid, Line, bbox, clamp, dist, inRing, lerp, segDist, segX, smooth } from './util.ts';

export const ROAD_Y = 0.035, PATH_Y = 0.025, CURB_H = 0.13, CURB_W = 0.3, RAIL_H = 0.22;
const PARK_W = 2.2;

export interface Side { curb: boolean; verge: number; walk: number }
export const sideW = (s: Side) => (s.curb ? CURB_W + s.verge + s.walk : 0);
const NO_SIDE: Side = { curb: false, verge: 0, walk: 0 };

export interface Crossing { s: number; w: number; style: 'zebra' | 'ladder' | 'lines' | 'surface' | 'none' }
export interface BikeLane { inner: number; w: number; kind?: 'lane' | 'track' | 'buffer';   gap?: number }
export interface Cut { s0: number; s1: number; side: number; depth: number;   apron?: boolean;   gap?: boolean }

export interface End {
  trim: number;
  miter?: XZ;
  joinHw?: number;
  ctl: 'none' | 'stop' | 'yield' | 'signal';
  mapped?: boolean;
  stop: number;
  junction?: Junction;
  spur?: boolean;
  next?: Arm;
}

export interface Street {
  e: Edge;
  s: Surf;
  side: [Side, Side];
  end: [End, End];
  cross: Crossing[];
  cuts: Cut[];
  gaps?: [number, number, number][];
  level?: [number, number][];
  shared?: [[number, number][], [number, number][]];
  bikes: [BikeLane | null, BikeLane | null];
  park: [boolean, boolean];
  arrows: { s: number; d: number; lanes: string[] }[];
  mid: number;
  laneW: number;
  center: number;
  sharrows?: [number | null, number | null];
  nF: number; nB: number;
  marked: boolean;
  prof?: Float32Array;
  terraced?: boolean;
  boardwalk?: boolean;
  vis?: [number, number][];
    ramp?: Ramp;
  minor: boolean;
  inLot: boolean;
}

export interface Arm { st: Street; end: 0 | 1; dx: number; dz: number; ang: number }
export interface Corner { a: Arm; b: Arm; pts: XZ[]; sa: Side; sb: Side; line: Line }
export interface Junction { n: GNode; arms: Arm[]; corners: Corner[]; ring: XZ[]; s: Surf; y?: number; sig?: Controller;
    fills?: Junction[];
    fill?: true }

const RAIL_GRADE = 0.025;
const HEADROOM = 3.3;
export interface Band { st: Street; s: number; h: number; key: string }

export const taper = (st: Street, k: number) => {
  const j = st.end[k].joinHw;
  return j === undefined ? 0 : Math.min(clamp(Math.abs(j - st.e.hw) * 16, 10, 24), st.e.line.len / 2);
};
export function hwAt(st: Street, s: number) {
  const hw = st.e.hw, len = st.e.line.len, k = s < len / 2 ? 0 : 1, j = st.end[k].joinHw;
  if (j === undefined || j === hw) return hw;
  const T = taper(st, k), d = k ? len - s : s;
  return d < T ? lerp(j, hw, smooth(0, T, d)) : hw;
}
export function taperStops(st: Street) {
  const out: number[] = [];
  for (const k of [0, 1]) {
    const j = st.end[k].joinHw;
    if (j === undefined || Math.abs(j - st.e.hw) < 0.01) continue;
    const T = taper(st, k), n = Math.abs(j - st.e.hw) > 0.4 ? 4 : 1;
    for (let i = 1; i <= n; i++) out.push(k ? st.e.line.len - (T * i) / n : (T * i) / n);
  }
  return out;
}
export const keptAt = (st: Street, s: number) => { let k = 1; for (const [a, b] of st.level ?? []) k = Math.min(k, smooth(0, 4, Math.max(a - s, s - b, 0))); return k; };
export const isGap = (st: Street, s: number, d: number) => !!st.gaps?.some((q) => q[2] === d && s > q[0] && s < q[1]);
export function isShared(st: Street, s: number, si: number) {
  const r = st.shared?.[si];
  if (r) for (let i = 0; i < r.length; i++) if (s > r[i][0] && s < r[i][1]) return true;
  return false;
}
const spurOf = (sp: Street, host: Street) => [0, 1].some((k) => {
  const n = k ? sp.e.b : sp.e.a;
  return sp.end[k].spur && (host.e.a === n || host.e.b === n);
});
export const laneAt = (st: Street, d: number, i: number) => st.mid + d * (st.center + (i + 0.5) * st.laneW);
export const isInner = (st: Street) => {
  const a = st.end[0].junction?.sig, b = st.end[1].junction?.sig;
  return !!a && a === b && st.e.line.len < 40;
};

export const armSide = (a: Arm, right: boolean) => a.st.side[(a.end === 0) === right ? 1 : 0];
export const armPt = (a: Arm, d: number, o = 0): XZ => (a.end === 0 ? a.st.e.line.pt(d, o) : a.st.e.line.pt(a.st.e.line.len - d, -o));
export const armS = (a: Arm, d: number) => (a.end === 0 ? d : a.st.e.line.len - d);
export const inbound = (a: Arm) => !(a.st.e.oneway && a.end === 0);

export function follow(a: Arm, d: number): [Arm, number] {
  for (let i = 0; i < 8; i++) {
    const len = a.st.e.line.len, nx = a.st.end[1 - a.end].next;
    if (d <= len || !nx) break;
    d -= len; a = nx;
  }
  return [a, d];
}
export function reach(a: Arm, cap = 80) {
  let [q, d] = [a, a.st.e.line.len];
  while (d < cap) { const nx = q.st.end[1 - q.end].next; if (!nx) return d; q = nx; d += q.st.e.line.len; }
  return d;
}

const CONC_ROAD = surf('concrete', 'concrete', 0xc6c8cf);
const ASPHALT = surf('asphalt'), WALK = surf('sidewalk'), GRAVEL = surf('gravel'), DIRT = surf('dirt');

export class Layout {
  g: Graph; t: Terrain; zones: Zones; sig: Signals;
  streets: Street[] = [];
  junctions: Junction[] = [];
  jGrid = new Grid<Junction>(32);
  cover = new Grid<{ st: Street; k: number }>(16);
  flat?: GroundIndex;
  private filing: [Filed<{ st: Street; k: number }>, Filed<Junction>] | undefined = [new Filed(16), new Filed(32)];
  private bandHit = { st: undefined as unknown as Street, s: 0.5, h: 0.5, key: '' } as Band;
  private inside: (x: number, z: number) => boolean;
  medians?: Medians;
  railX: { st: Street; road: Street; s: number; x: number; z: number }[] = [];

  constructor(g: Graph, t: Terrain, zones: Zones, sig: Signals, props: Prop[], inside: (x: number, z: number) => boolean = () => false) {
    this.inside = inside; this.g = g; this.t = t; this.zones = zones; this.sig = sig;
    for (const e of g.edges) this.streets.push(this.section(e));
    omitWaysOnTrack(g, this.streets);
    matchTwins(g, this.streets);
    this.shortSides();
    for (const n of g.nodes) this.node(n);
    this.bridges();
    for (const st of this.streets) {
      if (st.e.hidden) continue;
      const pad = st.e.hw + Math.max(sideW(st.side[0]), sideW(st.side[1])) + 0.5, p = st.e.line.p;
      for (let k = 0; k < p.length - 1; k++) {
        const c = { st, k }, x0 = Math.min(p[k][0], p[k + 1][0]) - pad, z0 = Math.min(p[k][1], p[k + 1][1]) - pad, x1 = Math.max(p[k][0], p[k + 1][0]) + pad, z1 = Math.max(p[k][1], p[k + 1][1]) + pad;
        this.cover.add(c, x0, z0, x1, z1); this.filing![0].add(c, x0, z0, x1, z1);
      }
    }
    this.overlaps();
    openLotCurbs(this);
    trimSpurCurbs(this);
    openDriveCurbs(this);
    planMedians(this, props);
    paveForks(this, props, (j) => { const b = bbox(j.ring); this.jGrid.addB(j, b, 1); this.filing![1].add(j, b.minX - 1, b.minZ - 1, b.maxX + 1, b.maxZ + 1); });
    if (this.filing) { this.flat = GroundIndex.build(this.streets, this.filing[0], this.filing[1], sideW); this.filing = undefined; }
    this.controls(props);
    this.crossings(props);
    for (const j of this.junctions) for (const a of j.arms) this.arrows(a);
    for (const st of this.streets) if (st.e.cls !== 'drive') this.visible(st);
  }

  private section(e: Edge): Street {
    const r = e.road, tags = e.tags, name = r.surface ?? tags.surface;
    const end = (): End => ({ trim: 0, ctl: 'none', stop: 0 });
    const st: Street = { e, s: ASPHALT, side: [NO_SIDE, NO_SIDE], end: [end(), end()], cross: [], cuts: [], bikes: [null, null], park: [false, false], arrows: [], mid: 0, laneW: 3.3, center: 0, nF: 1, nB: 1, marked: false, minor: false, inLot: false };
    const [mx, mz] = e.line.at(e.line.len / 2);
    if (e.cls === 'rail') { st.s = GRAVEL; return st; }
    if (e.cls === 'walk') {
      st.s = surfaceOf(name, e.kind === 'path' && !e.bridge ? DIRT : e.kind === 'cycleway' && tags.foot === 'no' ? ASPHALT : WALK);
      if (name === 'concrete' || name === 'paved') st.s = e.kind === 'cycleway' && name === 'paved' ? ASPHALT : WALK;
      return st;
    }
    st.s = surfaceOf(name, ASPHALT);
    if (st.s.key === 'sidewalk' && name?.startsWith('concrete:')) st.s = surfaceOf('concrete', st.s);
    if (st.s.key === 'concrete' && e.rank > 1) st.s = CONC_ROAD;
    const svc = tags.service ?? '';
    st.inLot = e.kind === 'service' && (svc === 'parking_aisle' || !!this.zones.has(mx, mz, 'parking'));
    st.minor = e.kind === 'service' && (svc === 'driveway' || svc === 'parking_aisle' || svc === 'drive-through' || st.inLot || !!tags.connector || (!r.name && e.hw < 2.8));
    const unpaved = isUnpaved(st.s.key);
    const curb = !unpaved && !st.inLot && (e.rank > 1 || (!st.minor && e.hw >= 2.5 && svc !== 'alley'));

    const want = r.sidewalk as string | undefined;
    let L = want === 'both' || want === 'left', R = want === 'both' || want === 'right';
    if (want === undefined && e.rank > 1 && e.kind !== 'busway') {
      const tag = tags.sidewalk ?? tags['sidewalk:both'];
      if (tag) { L = tag === 'both' || tag === 'yes' || tag === 'left'; R = tag === 'both' || tag === 'yes' || tag === 'right'; }
      else {
        L = tags['sidewalk:left'] ? tags['sidewalk:left'] === 'yes' : !this.parallelPath(e, -1);
        R = tags['sidewalk:right'] ? tags['sidewalk:right'] === 'yes' : !this.parallelPath(e, 1);
        if (e.oneway && this.twin(e)) L = false;
      }
    }
    if (want !== undefined) { if (L && this.parallelPath(e, -1, 3)) L = false; if (R && this.parallelPath(e, 1, 3)) R = false; }
    if (L && hasMappedWalk(this.g, e, -1, this.inside)) L = false;
    if (R && hasMappedWalk(this.g, e, 1, this.inside)) R = false;
    const walk = e.rank >= 5 ? 2.4 : e.rank >= 4 ? 2.2 : 1.6;
    const verge = e.bridge ? 0 : e.kind === 'residential' ? 1.2 : 0;
    const mk = (w: boolean): Side => (w ? { curb: true, verge, walk } : curb ? { curb: true, verge: 0, walk: 0 } : NO_SIDE);
    st.side = [mk(L), mk(R)];

    const W = e.hw * 2, HW = clamp(r.width > 0 ? r.width : W, 2.5, 40) / 2;
    const sided = bikeSided(tags);
    const wants = sided ? [bikeOf(tags, 'left'), bikeOf(tags, 'right')] : [!e.oneway, true];
    if (sided && e.oneway && tags.cycleway && !tags['cycleway:left']) wants[0] = false;
    const bikeTag = r.bikeLane ?? (wants.some(Boolean) && sided);
    const total = Math.max(1, Math.round(Number(r.lanes) || Number(tags.lanes) || 2)), room = e.oneway ? HW * 2 : HW;
    const fit = (n: number) => clamp(n, 1, Math.max(1, Math.min(5, Math.floor((room + 0.4) / 2.6))));
    if (e.oneway) { st.nF = fit(total); st.nB = 0; }
    else {
      const f = Number(tags['lanes:forward']), b = Number(tags['lanes:backward']), h = Math.max(1, Math.floor(total / 2));
      st.nF = fit(f > 0 ? f : h); st.nB = fit(b > 0 ? b : h);
    }
    const n = Math.max(st.nF, st.nB);
    const shared = !e.oneway && hasCenter(tags, HW, n), each = shared ? n + 0.5 : n;
    st.laneW = Math.max(2.6, Math.min(clamp((room - (bikeTag ? 1.5 : 0)) / each, 2.7, 3.5), room / each + 0.3));
    if (shared) st.center = st.laneW / 2;
    st.mid = 0;
    const kerb = Math.min(e.hw, ...(e.parts ?? [{ road: r, stub: false }]).filter((p) => !p.stub).map(({ road }) => (road.width > 0 ? road.width / 2 : e.hw)));
    for (const i of [0, 1]) {
      const d = i ? 1 : -1, edge = st.center + (e.oneway ? n / 2 : i ? st.nF : st.nB) * st.laneW, car = edge - st.laneW / 2;
      const lane = !!bikeTag && wants[i];
      const clear = car + (r.bikeLane && (!e.oneway || i) ? Math.min(2.8, kerb - 0.05 - car) : r.bikeLane ? 1.5 : 1.25);
      st.park[i] = !st.inLot && !unpaved && e.rank > 1 && curbOf(tags, i ? 'right' : 'left') && kerb - 1.94 >= clear;
      if (!unpaved && !st.inLot && !lane && sharrowOf(tags, i ? 'right' : 'left')) (st.sharrows ??= [null, null])[i] = d * Math.max(e.oneway ? -e.hw + 1.4 : 0.9, Math.min(car, e.hw - (st.park[i] ? 3.4 : 1.4)));
      if (!lane) continue;
      const kind = bikeKind(tags, i ? 'right' : 'left');
      if (st.park[i]) {
        const limit = Math.max(clear, kerb - PARK_W) - 0.05;
        const inner = Math.min(edge, Math.max(car + 1.2, limit - 1.5)), w = Math.min(1.8, limit - inner);
        if (w >= 1.0) st.bikes[i] = { inner: d * inner, w };
      } else if (e.hw - edge >= 1.0) {
        const avail = e.hw - edge - 0.25, gap = kind === 'lane' ? 0 : clamp(avail - 1.6, 0, kind === 'track' ? 1.2 : 0.9);
        st.bikes[i] = gap > 0.4 ? { inner: d * (edge + gap), w: Math.min(1.8, avail - gap), gap } : { inner: d * edge, w: Math.min(1.8, avail) };
      }
      if (st.bikes[i]) st.bikes[i]!.kind = kind;
    }
    const parked = st.park.some(Boolean), biked = st.bikes.some(Boolean);
    st.marked = !unpaved && tags.lane_markings !== 'no' && (tags.lane_markings === 'yes' || shared || e.rank >= 4 || (e.rank === 3 && (total >= 3 || W - 2.4 * st.park.filter(Boolean).length >= 10 || (biked && !parked) || e.kind === 'busway')));
    return st;
  }

  private arrows(a: Arm) {
    if (!inbound(a) || a.st.e.rank < 3) return;
    const at = (q: Arm, d: number) => { const p = this.g.partAt(q.st.e, armS(q, d)); return turnsOf(p.tags, q.end === 1, q.st.e.oneway, p.rev); };
    const room = reach(a, 60);
    if (room < 24) return;
    const d = Math.min(a.st.end[a.end].stop + 9, room - 6), [q, l] = follow(a, d);
    const lanes = at(a, 1) ?? at(q, l);
    if (!lanes?.some((t) => /left|right|through|merge/.test(t))) return;
    const put = (out: number, list: string[]) => {
      const [r, m] = follow(a, out);
      r.st.arrows.push({ s: armS(r, m), d: r.end ? 1 : -1, lanes: fitTurns(list, r.end ? r.st.nF : r.st.nB) });
    };
    put(d, lanes);
    if (room > 60 && d + 40 < reach(a, 90) - 8) { const [r, m] = follow(a, d + 32), more = at(r, m); if (more) put(d + 32, more); }
  }

  private parallelPath(e: Edge, side: number, r = 4.5) {
    let hits = 0;
    for (const f of [0.25, 0.5, 0.75]) {
      const [x, z, dx, dz] = e.line.at(e.line.len * f), o = side * (e.hw + r - 0.5);
      if (this.g.near(x - dz * o, z + dx * o, r, (q) => q.cls === 'walk').some((h) => Math.abs(h.dx * dx + h.dz * dz) > 0.85)) hits++;
    }
    return hits >= 2;
  }
  private twin(e: Edge) {
    const [x, z, dx, dz] = e.line.at(e.line.len / 2), o = -(e.hw + 8);
    return this.g.near(x - dz * o, z + dx * o, 10, (q) => q !== e && q.cls === 'drive' && q.oneway && q.rank > 1).some((h) => h.dx * dx + h.dz * dz < -0.8);
  }
  private shortSides() {
    for (const st of this.streets) {
      const e = st.e;
      if (e.cls !== 'drive' || e.line.len > 30 || e.rank < 2) continue;
      const deg = (n: GNode) => n.edges.filter((q) => q.cls === 'drive').length;
      if (deg(e.a) >= 3 && deg(e.b) >= 3 && e.line.len < 22) st.side = st.side.map((s) => (s.curb ? { curb: true, verge: 0, walk: 0 } : s)) as [Side, Side];
    }
  }

  private node(n: GNode) {
    const arms: Arm[] = [];
    for (const e of n.edges) {
      if (e.cls !== 'drive' || e.hidden) continue;
      for (const end of [0, 1] as const) if ((end ? e.b : e.a) === n) {
        let [dx, dz] = outDir(e, n, Math.max(4, e.hw * 1.5));
        if (end && e.a === e.b) { const p = e.line.pt(e.line.len - 4), l = Math.hypot(p[0] - n.x, p[1] - n.z) || 1; dx = (p[0] - n.x) / l; dz = (p[1] - n.z) / l; }
        arms.push({ st: this.streets[e.i], end, dx, dz, ang: Math.atan2(dz, dx) });
      }
    }
    if (arms.length < 2) return;
    arms.sort((a, b) => a.ang - b.ang);
    const dot = (a: Arm, b: Arm) => a.dx * b.dx + a.dz * b.dz;
    if (arms.length === 2 && dot(arms[0], arms[1]) < -0.5) return this.join(arms[0], arms[1]);
    const major = arms.filter((a) => a.st.e.rank > 1);
    if (major.length === 2 && arms.length > 2 && dot(major[0], major[1]) < -0.8 && !this.sig.byNode.has(n)) {
      this.join(major[0], major[1]);
      for (const sp of arms) if (sp.st.e.rank <= 1) this.spur(sp, major);
      return;
    }
    this.junction(n, arms);
  }

  private join(a: Arm, b: Arm) {
    const la = a.st.e.line, lb = b.st.e.line;
    const da = la.at(a.end ? la.len : 0), db = lb.at(b.end ? lb.len : 0);
    const ax = a.end ? da[2] : -da[2], az = a.end ? da[3] : -da[3], bx = b.end ? -db[2] : db[2], bz = b.end ? -db[3] : db[3];
    let mx = -(az + bz), mz = ax + bx;
    const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l;
    const k = Math.min(1.8, 1 / Math.max(0.3, -mx * az + mz * ax));
    const hw = (a.st.e.hw + b.st.e.hw) / 2;
    const ea = a.st.end[a.end], eb = b.st.end[b.end];
    ea.miter = a.end ? [mx * k, mz * k] : [-mx * k, -mz * k];
    eb.miter = b.end ? [-mx * k, -mz * k] : [mx * k, mz * k];
    ea.joinHw = eb.joinHw = hw;
    ea.next = b; eb.next = a;
  }

  private spur(sp: Arm, major: Arm[]) {
    const m = major[0].dx * sp.dx + major[0].dz * sp.dz > major[1].dx * sp.dx + major[1].dz * sp.dz ? major[0] : major[1];
    const right = m.dx * sp.dz - m.dz * sp.dx > 0;
    const sin = Math.max(0.5, Math.abs(m.dx * sp.dz - m.dz * sp.dx));
    const en = sp.st.end[sp.end];
    en.trim = Math.min(sp.st.e.line.len * 0.9, (m.st.e.hw - 0.2) / sin);
    en.spur = true;
    const half = sp.st.e.hw / sin + 0.3;
    for (const q of major) {
      const qr = q === m ? right : !right, side = (q.end === 0) === qr ? 1 : 0;
      const s0 = armS(q, 0), s1 = armS(q, Math.min(half, q.st.e.line.len));
      q.st.cuts.push({ s0: Math.min(s0, s1), s1: Math.max(s0, s1), side, depth: 1 });
    }
  }

  private junction(n: GNode, arms: Arm[]) {
    const N = arms.length;
    const info: { ta: number; tb: number; c?: XZ; gap: number }[] = [];
    for (let i = 0; i < N; i++) {
      const a = arms[i], b = arms[(i + 1) % N];
      let gap = b.ang - a.ang; if (gap <= 0) gap += Math.PI * 2;
      const ha = a.st.e.hw, hb = b.st.e.hw;
      if (gap > 2.95) { info.push({ ta: 0, tb: 0, gap }); continue; }
      const px = -a.dz * ha, pz = a.dx * ha, qx = b.dz * hb, qz = -b.dx * hb;
      const den = a.dx * b.dz - a.dz * b.dx;
      if (Math.abs(den) < 0.05) { info.push({ ta: Math.max(ha, hb) * 2, tb: Math.max(ha, hb) * 2, gap }); continue; }
      const ta = ((qx - px) * b.dz - (qz - pz) * b.dx) / den, tb = ((qx - px) * a.dz - (qz - pz) * a.dx) / den;
      const lim = Math.max(ha, hb) * 4 + 6;
      if (ta > lim || tb > lim) { info.push({ ta: lim, tb: lim, gap }); continue; }
      info.push({ ta: Math.max(0, ta), tb: Math.max(0, tb), c: [n.x + px + a.dx * ta, n.z + pz + a.dz * ta], gap });
    }
    const top = arms.reduce((p, q) => (q.st.e.rank > p.st.e.rank ? q : p));
    const votes = (a: Arm) => arms.filter((o) => o.st.e.rank === top.st.e.rank && o.st.s.layer === a.st.s.layer).length;
    const main = arms.reduce((p, q) => (q.st.e.rank === top.st.e.rank && votes(q) > votes(p) ? q : p), top);
    const j: Junction = { n, arms, corners: [], ring: [], s: main.st.s, sig: this.sig.byNode.get(n) };
    arms.forEach((a, i) => {
      const prev = info[(i + N - 1) % N], next = info[i];
      const r = a.st.e.rank >= 5 ? 4 : a.st.e.rank >= 3 ? 3.5 : 2;
      const fil = (g: number, o: Arm) => (g > 2.95 ? 0 : Math.min(r, o.st.e.rank >= 3 ? r : 2) * clamp(1 / Math.tan(Math.max(g, 0.6) / 2), 0.5, 1.4));
      const want = Math.max(prev.tb + fil(prev.gap, arms[(i + N - 1) % N]), next.ta + fil(next.gap, arms[(i + 1) % N]), 1);
      const en = a.st.end[a.end];
      const len = a.st.e.line.len, far = other(a.st.e, n);
      en.trim = Math.min(want, len * (far.edges.length <= 2 ? 0.9 : 0.48));
      en.junction = j;
    });
    for (let i = 0; i < N; i++) {
      const a = arms[i], b = arms[(i + 1) % N], f = info[i];
      const ta = a.st.end[a.end].trim, tb = b.st.end[b.end].trim;
      const p0 = armPt(a, ta, a.st.e.hw), p1 = armPt(b, tb, -b.st.e.hw);
      let pts: XZ[];
      if (f.c && f.ta < ta && f.tb < tb) {
        const c = f.c, steps = clamp(Math.ceil(dist(p0, p1) / 1.5), 3, 8);
        pts = [];
        for (let k = 0; k <= steps; k++) {
          const u = k / steps, w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u;
          pts.push([w0 * p0[0] + w1 * c[0] + w2 * p1[0], w0 * p0[1] + w1 * c[1] + w2 * p1[1]]);
        }
      } else if (f.gap > 3.4) {
        const bis = a.ang + f.gap / 2, rr = (a.st.e.hw + b.st.e.hw) / 2;
        const c: XZ = [n.x + Math.cos(bis) * rr * 1.15, n.z + Math.sin(bis) * rr * 1.15];
        pts = [p0];
        for (let k = 1; k < 6; k++) { const u = k / 6, w0 = (1 - u) ** 2, w1 = 2 * u * (1 - u), w2 = u * u; pts.push([w0 * p0[0] + w1 * c[0] + w2 * p1[0], w0 * p0[1] + w1 * c[1] + w2 * p1[1]]); }
        pts.push(p1);
      } else pts = [p0, p1];
      j.corners.push({ a, b, pts, sa: armSide(a, true), sb: armSide(b, false), line: new Line(pts) });
      j.ring.push(...pts);
    }
    this.junctions.push(j);
    const jb = bbox(j.ring);
    this.jGrid.addB(j, jb, 6);
    this.filing![1].add(j, jb.minX - 6, jb.minZ - 6, jb.maxX + 6, jb.maxZ + 6);
  }

  private bridges() {
    const raise = new Map<GNode, number>(), done = new Set<Street>();
    const hump = new Map<Street, { h: number; s0: number; s1: number }>();
    const holds = new Map<Street, number>();
    const base = new Map<GNode, number>();
    const grade = (e: Edge) => (e.cls === 'rail' ? 0.025 : e.cls === 'walk' ? 0.12 : 0.07);
    const comps: Street[][] = [];
    for (const st of this.streets) if (st.e.bridge && st.e.rank === 1 && st.e.tags.access === 'no' && (st.s.key === 'dirt' || st.s.key === 'gravel')) st.e.hidden = true;
    for (const s0 of this.streets) {
      if (!s0.e.bridge || done.has(s0) || s0.e.hidden) continue;
      const comp: Street[] = [], nodes = new Set<GNode>(), q = [s0];
      done.add(s0);
      while (q.length) {
        const st = q.pop()!; comp.push(st);
        for (const n of [st.e.a, st.e.b]) { nodes.add(n); for (const e of n.edges) { const o = this.streets[e.i]; if (e.bridge && !e.hidden && !done.has(o)) { done.add(o); q.push(o); } } }
      }
      if (s0.e.cls === 'walk' && this.touchesBuilding(comp) && comp.some((st) => this.under(st.e).some((c) => c.e.cls !== 'walk'))) {
        for (const st of comp) st.e.hidden = true;
        continue;
      }
      comps.push(comp);
      let abut = [...nodes].filter((n) => n.edges.some((e) => !e.bridge) || n.edges.length === 1);
      if (!abut.length) abut = [s0.e.a];
      for (const n of nodes) {
        if (abut.includes(n)) { base.set(n, this.t.at(n.x, n.z)); continue; }
        let sw = 0, sy = 0;
        for (const a of abut) { const w = 1 / (Math.hypot(a.x - n.x, a.z - n.z) ** 2 + 1); sw += w; sy += w * this.t.at(a.x, a.z); }
        base.set(n, sy / sw);
      }
      for (const st of comp) {
        const e = st.e, ya = base.get(e.a)!, yb = base.get(e.b)!;
        if (e.cls === 'walk' || (e.cls === 'drive' && e.rank < 3)) continue;
        if (e.cls === 'rail') {
          let top = -Infinity, path = -Infinity;
          for (const c of this.under(e)) {
            if (c.e.cls === 'walk') path = Math.max(path, this.t.at(c.x, c.z));
            else if (c.e.layer >= 0 && c.e.cls === 'drive' && this.t.at(c.x, c.z) + 5.4 - lerp(ya, yb, c.s / e.line.len) > 0.3) top = Math.max(top, this.t.at(c.x, c.z) + 5.4);
          }
          if (path > -Infinity && top < path + HEADROOM) {
            const want = Math.min(path + HEADROOM, this.railCap(e));
            if (want >= path + HEADROOM - 0.3 && (top > -Infinity || want > Math.min(ya, yb) + 0.05)) top = Math.max(top, want);
          }
          if (top > -Infinity) holds.set(st, top);
          continue;
        }
        let need = 0, s0 = Infinity, s1 = -Infinity;
        for (const c of this.under(e)) {
          if (c.e.layer < 0 || c.e.cls === 'walk' || (c.e.cls === 'drive' && c.e.rank < 3)) continue;
          const n = this.t.at(c.x, c.z) + 5.4 - lerp(ya, yb, c.s / e.line.len);
          if (n <= 1) continue;
          need = Math.max(need, n); s0 = Math.min(s0, c.s - c.e.hw); s1 = Math.max(s1, c.s + c.e.hw);
        }
        if (need <= 0) continue;
        s0 = Math.max(0, s0); s1 = Math.min(e.line.len, s1);
        const inner = Math.min(need, Math.min(s0, e.line.len - s1) * grade(e) * 1.2);
        hump.set(st, { h: inner, s0, s1 });
        const rest = need - inner;
        if (rest > 0.05) for (const n of comp.length > 1 ? nodes : [e.a, e.b]) raise.set(n, Math.max(raise.get(n) ?? 0, rest));
      }
    }
    for (const comp of comps) for (const st of comp) {
      if (st.e.cls !== 'walk') continue;
      for (const n of [st.e.a, st.e.b]) for (const h of this.g.near(n.x, n.z, 14, (e) => e.bridge && e.rank >= 3)) {
        const r = raise.get(h.e.a);
        if (r) raise.set(n, r);
      }
    }
    const open = [...raise.keys()];
    while (open.length) {
      const n = open.pop()!, r = raise.get(n)!;
      for (const e of n.edges) {
        const m = other(e, n), v = r - (e.bridge ? 0 : grade(e)) * e.line.len;
        if (v > (raise.get(m) ?? 0) + 0.01) { raise.set(m, v); open.push(m); }
      }
    }
    for (const st of this.streets) {
      const e = st.e, ra = raise.get(e.a) ?? 0, rb = raise.get(e.b) ?? 0, br = e.bridge && base.has(e.a) && !e.hidden;
      if (e.hidden || (!br && !ra && !rb)) continue;
      const N = Math.max(2, Math.ceil(e.line.len / 4) + 1), prof = new Float32Array(N), gr = grade(e), hp = hump.get(st);
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1), s = u * e.line.len, [x, z] = e.line.at(s), g = this.t.at(x, z);
        if (br) {
          const lift = hp?.h ? hp.h * clamp(Math.min(s / Math.max(hp.s0, 1e-3), (e.line.len - s) / Math.max(e.line.len - hp.s1, 1e-3)), 0, 1) : 0;
          prof[i] = Math.max(g, lerp(base.get(e.a)! + ra, base.get(e.b)! + rb, u) + lift);
        } else prof[i] = g + Math.max(0, ra - gr * s, rb - gr * (e.line.len - s));
      }
      st.prof = prof;
    }
    if (holds.size) this.gradeRail(holds);
    gradeSpans(this);
    openUnderpasses(this, (st, si) => sideW(st.side[si]));
    for (const j of this.junctions) {
      const st = j.arms.map((a) => a.st).find((s) => s.prof);
      if (st) j.y = this.deck(st, st.e.a === j.n ? 0 : st.e.line.len);
    }
  }
  private railCap(br: Edge) {
    let cap = Infinity;
    const walk: [GNode, Edge, number][] = [[br.a, br, 0], [br.b, br, 0]], seen = new Set([br]);
    while (walk.length) {
      const [n, from, d0] = walk.pop()!;
      for (const e of n.edges) {
        if (e === from || e.cls !== 'rail' || e.hidden || seen.has(e)) continue;
        seen.add(e);
        if (!e.bridge) for (const c of this.under(e)) {
          if (c.e.cls === 'rail' || c.e.bridge || c.e.layer < 0) continue;
          cap = Math.min(cap, this.t.at(c.x, c.z) + RAIL_GRADE * Math.max(0, d0 + (e.a === n ? c.s : e.line.len - c.s) - c.e.hw));
        }
        const d = d0 + (e.bridge ? 0 : e.line.len);
        if (d < 200) walk.push([other(e, n), e, d]);
      }
    }
    return cap;
  }
  private gradeRail(holds: Map<Street, number>) {
    const SPAN = 450;
    const level = new Map<Street, Float64Array>(), top = new Map<GNode, number>(), open: GNode[] = [];
    const each = (st: Street, from: GNode, f: (d: number) => number) => {
      let l = level.get(st);
      if (!l) level.set(st, l = new Float64Array(st.prof?.length ?? Math.max(2, Math.ceil(st.e.line.len / 4) + 1)).fill(-Infinity));
      const N = l.length, ds = st.e.line.len / (N - 1);
      for (let k = 0; k < N; k++) { const i = st.e.a === from ? k : N - 1 - k; l[i] = Math.max(l[i], f(k * ds)); }
    };
    const reach = (n: GNode, y: number) => { if (y > this.t.at(n.x, n.z) && y > (top.get(n) ?? -Infinity) + 0.005) { top.set(n, y); open.push(n); } };
    const held = new Map<GNode, number>();
    for (const [st, y] of holds) { each(st, st.e.a, () => y); for (const n of [st.e.a, st.e.b]) { held.set(n, Math.max(y, held.get(n) ?? y)); reach(n, y); } }
    for (const [from, y] of held) {
      const walk: { n: GNode; d: number; path: [Street, GNode, number][] }[] = [{ n: from, d: 0, path: [] }], seen = new Set([from]);
      while (walk.length) {
        walk.sort((p, q) => q.d - p.d);
        const w = walk.pop()!;
        if (w.d > 0 && held.has(w.n)) {
          const y2 = held.get(w.n)!;
          for (const [st, n, d0] of w.path) { each(st, n, (d) => lerp(y, y2, (d0 + d) / w.d)); reach(n, lerp(y, y2, d0 / w.d)); }
          continue;
        }
        for (const e of w.n.edges) {
          const st = this.streets[e.i], m = other(e, w.n), d = w.d + e.line.len;
          if (e.cls !== 'rail' || e.hidden || holds.has(st) || d > SPAN || seen.has(m)) continue;
          seen.add(m); walk.push({ n: m, d, path: [...w.path, [st, w.n, w.d]] });
        }
      }
    }
    while (open.length) {
      const n = open.pop()!, y = top.get(n)!;
      for (const e of n.edges) {
        if (e.cls !== 'rail' || e.hidden) continue;
        const fall = e.bridge ? 0 : RAIL_GRADE;
        each(this.streets[e.i], n, (d) => y - fall * d);
        reach(other(e, n), y - fall * e.line.len);
      }
    }
    for (const [st, l] of level) {
      const prof = st.prof ?? new Float32Array(l.length), ds = st.e.line.len / (l.length - 1);
      for (let i = 0; i < l.length; i++) {
        const [x, z] = st.e.line.at(i * ds);
        prof[i] = Math.max(st.prof ? prof[i] : this.t.at(x, z), l[i]);
      }
      st.prof = prof;
    }
  }
  private touchesBuilding(comp: Street[]) {
    return comp.some((st) => [st.e.a, st.e.b].some((n) => [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].some(([dx, dz]) => this.inside(n.x + dx, n.z + dz))));
  }

  toe(st: Street, s: number, d: number, w = 2) {
    const [x, z] = st.e.line.at(s), full = w + 0.4 + Math.max(0, this.deck(st, s) - this.t.at(x, z)) * 1.4;
    let o = w;
    while (o < full) {
      const n = Math.min(full, o + 1), [px, pz] = st.e.line.pt(s, d * (n + 0.5));
      if (this.onRoad(px, pz, 0.5) || this.onPath(px, pz)) break;
      o = n;
    }
    return o;
  }

  private onPath(x: number, z: number) {
    for (const c of this.cover.at(x, z)) if (c.st.e.cls === 'walk' && !c.st.e.bridge && c.st.e.line.probe(c.k, x, z).d < c.st.e.hw + 0.3) return true;
    return false;
  }

  private crossed(e: Edge, x: number, z: number) {
    for (const { st, k } of this.cover.at(x, z)) if (st.e !== e && st.e.cls === 'rail' && st.e.layer > e.layer && this.g.hit({ e: st.e, k }, x, z).d < 2.5) return true;
    return false;
  }

  under(e: Edge) {
    const out: { e: Edge; s: number; x: number; z: number }[] = [], p = e.line.p;
    for (let k = 0; k < p.length - 1; k++) {
      const a = p[k], b = p[k + 1];
      for (const sg of this.g.segs.box(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]))) {
        const o = sg.e;
        if (o === e || o.hidden || o.a === e.a || o.a === e.b || o.b === e.a || o.b === e.b) continue;
        if (o.bridge && o.layer >= e.layer) continue;
        const x = segX(a, b, o.line.p[sg.k], o.line.p[sg.k + 1]);
        if (x) out.push({ e: o, s: lerp(e.line.s[k], e.line.s[k + 1], x[0]), x: lerp(a[0], b[0], x[0]), z: lerp(a[1], b[1], x[0]) });
      }
    }
    return out;
  }

  deck(st: Street, s: number) {
    if (st.prof) {
      const f = clamp(s / st.e.line.len, 0, 1) * (st.prof.length - 1), i = Math.min(st.prof.length - 2, Math.floor(f));
      return lerp(st.prof[i], st.prof[i + 1], f - i);
    }
    const [x, z] = st.e.line.at(s);
    return this.t.at(x, z);
  }
  y(st: Street, s: number, x: number, z: number) { return st.prof ? this.deck(st, s) : this.t.at(x, z); }

  private controls(props: Prop[]) {
    const kindOf = (p: Prop): End['ctl'] => (p.kind === 'stop' || p.kind === 'all_way_stop' || /stop_?sign/.test(p.kind) || p.tags?.highway === 'stop' ? 'stop' : /yield|give_way/.test(p.kind) || p.tags?.highway === 'give_way' ? 'yield' : 'none');
    const given = props.filter((p) => p.at && kindOf(p) !== 'none');
    const controlled = new Set<Junction>();
    const set = (j: Junction, a: Arm, k: End['ctl']) => { if (!j.sig && inbound(a)) { const en = a.st.end[a.end]; en.ctl = k; en.mapped = true; controlled.add(j); } };
    for (const p of given) {
      const k = kindOf(p), [x, z] = p.at, near = this.jGrid.near(x, z, 45).filter((j) => !j.fill);
      const exact = near.find((j) => Math.hypot(j.n.x - x, j.n.z - z) < 1.5);
      if (exact) { exact.arms.forEach((a) => set(exact, a, k)); continue; }
      let best: Arm | undefined, bj: Junction | undefined, bs = Infinity;
      const dir = p.tags?.direction;
      for (const j of near) for (const a of j.arms) for (let q: Arm | undefined = a, before = 0; q && inbound(a) && before < 40; before += q.st.e.line.len, q = q.st.end[1 - q.end].next) {
        const e = q.st.e, [s, d, off] = e.line.project(x, z), left = before + (q.end ? e.line.len - s : s);
        if (d > Math.max(8, e.hw + 6) || left > 40 || (left < 0.5 && d > 2)) continue;
        const fwd = q.end === 1;
        let sc = left * 0.3 + d * 2;
        if (d < 1 && (dir === 'forward' || dir === 'backward')) {
          const along = (q: number) => (dir === 'forward') === (fwd !== this.g.partAt(e, q).rev);
          sc += along(s - 0.5) || along(s + 0.5) ? -10 : 50;
        }
        else if (d >= 1 && (fwd ? off : -off) < 0) sc += 20;
        if (p.yaw !== undefined && d >= 1 && -Math.sin(p.yaw) * -a.dx + -Math.cos(p.yaw) * -a.dz > 0.5) sc += 8;
        if (!e.parts && e.line.len < 15 && Math.abs(left - before - e.line.len) < 1 && !q.st.end[1 - q.end].next) sc += 10;
        if (sc < bs) { bs = sc; best = a; bj = j; }
      }
      if (!best || !bj) continue;
      if (p.tags?.stop === 'all' || dir === 'both' || p.kind === 'all_way_stop') bj.arms.forEach((a) => set(bj!, a, k)); else set(bj, best, k);
    }
    const infer = given.length < this.junctions.filter((j) => j.arms.some((a) => a.st.e.rank > 1)).length * 0.08;
    const short = (j: Junction) => j.arms.some((a) => a.st.e.rank > 1 && a.st.end[1 - a.end].junction && (a.st.e.line.len < 20 || (a.st.e.oneway && a.st.e.line.len <= 24)));
    const circ = (a: Arm) => /roundabout|circular/.test(a.st.e.tags.junction ?? '');
    for (const j of this.junctions) {
      if (j.sig) { for (const a of j.arms) if (j.sig.phase.has(a.st.e) && inbound(a)) a.st.end[a.end].ctl = 'signal'; continue; }
      if (controlled.has(j)) continue;
      const ins = j.arms.filter(inbound);
      if (ins.some(circ)) { for (const a of ins) if (!circ(a)) a.st.end[a.end].ctl = 'yield'; continue; }
      if (!infer || short(j)) continue;
      const rk = (a: Arm) => (a.st.e.kind === 'residential' ? 2 : a.st.e.rank);
      const top = Math.max(...j.arms.map(rk)), majors = j.arms.filter((a) => rk(a) === top);
      for (const a of ins) if (majors.length >= 2 && ((rk(a) < top && rk(a) >= 2 && top >= 3) || (majors.length >= 3 && top >= 2 && top <= 4))) a.st.end[a.end].ctl = 'stop';
    }
  }

  private crossings(props: Prop[]) {
    const painted = new Grid<{ st: Street; x: number; z: number; dx: number; dz: number }>(16);
    const add = (st: Street, s: number, w: number, style: Crossing['style']) => {
      if (st.e.hidden || st.minor || st.inLot) return;
      if (st.cross.some((c) => Math.abs(c.s - s) < 7)) return;
      if (style !== 'none') {
        const [x, z, dx, dz] = st.e.line.at(s), h = st.e.hw - 1;
        const clash = painted.near(x, z, 20).some((o) => o.st !== st && Math.abs(o.dx * dx + o.dz * dz) < 0.97 && [-1, -0.5, 0, 0.5, 1].some((f) => {
          const px = x - dz * h * f - o.x, pz = z + dx * h * f - o.z;
          return Math.abs(px * o.dx + pz * o.dz) < w && Math.abs(-px * o.dz + pz * o.dx) < o.st.e.hw - 0.5;
        }));
        if (clash) style = 'none'; else painted.add({ st, x, z, dx, dz }, x, z);
      }
      st.cross.push({ s, w, style });
    };
    const known = (t: Record<string, string> = {}) => (t.crossing && t.crossing !== 'unknown') || !!t['crossing:markings'];
    const bare = props.filter((p) => p.kind === 'crossing' && known(p.tags)).length + this.g.edges.filter((e) => e.cls === 'walk' && known(e.tags)).length > 100;
    const styleOf = (tags: Record<string, string> = {}): Crossing['style'] => {
      if (!known(tags)) return bare ? 'none' : 'zebra';
      const m = tags['crossing:markings'] || tags.crossing;
      if (m === 'no' || m === 'unmarked' || m === 'informal') return 'none';
      if (m === 'surface') return 'surface';
      if (m.startsWith('ladder')) return 'ladder';
      if (m === 'lines' || m === 'lines:paired') return 'lines';
      return 'zebra';
    };
    const W = 2.8;
    const mapped: { x: number; z: number; style: Crossing['style'] }[] = [];
    for (const p of props) if (p.kind === 'crossing' || p.kind === 'crosswalk') mapped.push({ x: p.at[0], z: p.at[1], style: styleOf(p.tags) });
    for (const st of this.streets) {
      const e = st.e;
      if (e.cls !== 'walk' || e.hidden) continue;
      const p = e.line.p;
      for (let k = 0; k < p.length - 1; k++) {
        const a = p[k], b = p[k + 1], l = dist(a, b);
        const ex = 0.5 / l, A: XZ = k === 0 ? [a[0] - (b[0] - a[0]) * ex, a[1] - (b[1] - a[1]) * ex] : a;
        const B: XZ = k === p.length - 2 ? [b[0] + (b[0] - a[0]) * ex, b[1] + (b[1] - a[1]) * ex] : b;
        for (const sg of this.g.segs.box(Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[0], B[0]), Math.max(A[1], B[1]))) {
          const o = sg.e;
          if (o.cls !== 'drive' || o.hidden || o.bridge !== e.bridge) continue;
          const c = o.line.p[sg.k], d = o.line.p[sg.k + 1], x = segX(A, B, c, d);
          if (!x) continue;
          const m = dist(c, d);
          if (Math.abs(((b[0] - a[0]) * (d[0] - c[0]) + (b[1] - a[1]) * (d[1] - c[1])) / (l * m)) > 0.7) continue;
          const tagged = wayOf(e.tags) === 'crossing' || !!e.tags.crossing;
          mapped.push({ x: lerp(A[0], B[0], x[0]), z: lerp(A[1], B[1], x[0]), style: tagged && (known(e.tags) || !bare) ? styleOf(e.tags) : o.rank >= 4 && !bare && !/island|aisle/.test(e.tags.footway ?? '') ? 'zebra' : 'none' });
        }
      }
    }
    mapped.sort((p, q) => +(p.style === 'none') - +(q.style === 'none'));
    for (const m of mapped) {
      const h = this.g.near(m.x, m.z, 4, (e) => e.cls === 'drive' && !e.hidden && !this.streets[e.i].minor)[0];
      if (!h) continue;
      const st = this.streets[h.e.i], inset = (k: number) => (st.end[k].junction ? Math.max(st.end[k].trim - 2.5, 0) + W / 2 : st.end[k].next ? -W / 2 : W / 2);
      const lo = inset(0), hi = h.e.line.len - inset(1);
      if (hi < lo) {
        const k = st.end[0].next ? 0 : 1, nx = st.end[k].next, back = st.end[1 - k].junction ? st.end[1 - k].trim - 2.5 + W / 2 : Infinity;
        if (nx && back - h.e.line.len < 6) add(nx.st, armS(nx, Math.max(0, back - h.e.line.len)), W, m.style);
        continue;
      }
      const s = clamp(h.s, lo, hi);
      if ([0, 1].some((k) => { const nx = st.end[k].next, d = k ? h.e.line.len - s : s; return nx && d < 7 && nx.st.cross.some((c) => (nx!.end ? nx!.st.e.line.len - c.s : c.s) + d < 7); })) continue;
      add(st, s, W, m.style);
    }
    joinCrossings(this, styleOf);
    for (const j of this.junctions) {
      const real = j.arms.filter((a) => a.st.e.rank >= 3);
      for (const a of j.arms) a.st.end[a.end].stop = a.st.end[a.end].trim + 0.8;
      if (real.length < 3) continue;
      const walks = j.arms.filter((a) => a.st.side[0].walk || a.st.side[1].walk).length;
      for (const a of j.arms) {
        const st = a.st, en = st.end[a.end], len = st.e.line.len;
        let d = en.trim;
        const existing = st.cross.find((c) => Math.abs(c.s - armS(a, d)) < 12);
        if (existing) d = Math.max(d, (a.end ? len - existing.s : existing.s) + existing.w / 2);
        else if (st.e.rank >= 3 && len - st.end[0].trim - st.end[1].trim > 14 && !bare && (j.sig || (walks >= 2 && (st.e.rank >= 4 || en.ctl === 'stop')))) {
          const style = j.sig || st.e.rank >= 4 ? 'zebra' : 'lines';
          if (walks >= 2 || j.sig) { add(st, armS(a, d - 1 + W / 2), W, style); d += W - 1; }
        }
        const nx = st.end[1 - a.end].next;
        en.stop = nx ? Math.min(d + 1.0, len - Math.min(1, len / 2)) : d + 1.0;
      }
    }
    stopBehindSpans(this);
    for (const st of this.streets) {
      for (const c of st.cross) for (const side of [0, 1]) {
        const s0 = c.s - c.w / 2, s1 = c.s + c.w / 2;
        st.cuts.push({ s0, s1, side, depth: 0.85 });
        for (const k of [0, 1]) {
          const nx = st.end[k].next, d0 = k ? st.e.line.len - s1 : s0, d1 = d0 + c.w;
          if (!nx || d0 > 1.2) continue;
          const p = armS(nx, -d1), q = armS(nx, -d0);
          nx.st.cuts.push({ s0: Math.min(p, q), s1: Math.max(p, q), side: k === nx.end ? 1 - side : side, depth: 0.85 });
        }
      }
      st.cross.sort((a, b) => a.s - b.s);
    }
  }

  rival(st: Street, x: number, z: number, pad: number, major = false): Street | null {
    const cs = this.cover.at(x, z);
    for (let i = 0; i < cs.length; i++) {
      const o = cs[i].st, e = o.e;
      if (o === st || e.cls !== 'drive' || o.prof || o.minor || st.end[0].next?.st === o || st.end[1].next?.st === o) continue;
      if (e.rank !== st.e.rank && (e.rank < 3 || st.e.rank < 3) && spurOf(e.rank < st.e.rank ? o : st, e.rank < st.e.rank ? st : o)) continue;
      if (major && (e.rank < st.e.rank || (e.rank === st.e.rank && e.i > st.e.i))) continue;
      const h = e.line.probe(cs[i].k, x, z);
      if (h.d < e.hw + pad + 3 && h.d < hwAt(o, h.s) + pad && h.s > o.end[0].trim && h.s < e.line.len - o.end[1].trim) return o;
    }
    return null;
  }
  private covered(st: Street, x: number, z: number, pad: number) {
    if (this.rival(st, x, z, pad)) return true;
    for (const j of this.jGrid.at(x, z)) if (j.y === undefined && inRing(j.ring, x, z) && j.arms.some((a) => !a.st.minor)) return true;
    return false;
  }
  private crowded(st: Street) {
    const e = st.e, p = e.line.p;
    for (let k = 0; k < p.length - 1; k++) {
      const a = p[k], b = p[k + 1], r = e.hw + 21;
      const x0 = Math.min(a[0], b[0]) - r, z0 = Math.min(a[1], b[1]) - r, x1 = Math.max(a[0], b[0]) + r, z1 = Math.max(a[1], b[1]) + r;
      for (const j of this.jGrid.box(x0 + 21, z0 + 21, x1 - 21, z1 - 21)) if (j !== st.end[0].junction && j !== st.end[1].junction) return true;
      for (const { e: q, k: m } of this.g.segs.box(x0, z0, x1, z1)) {
        if (q === e || q.cls !== 'drive' || this.streets[q.i].minor || (q.rank < e.rank && spurOf(this.streets[q.i], st)) || st.end[0].next?.st.e === q || st.end[1].next?.st.e === q) continue;
        const c = q.line.p[m], d = q.line.p[m + 1];
        if (segX(a, b, c, d) || Math.min(segDist(c[0], c[1], a, b), segDist(d[0], d[1], a, b), segDist(a[0], a[1], c, d), segDist(b[0], b[1], c, d)) < e.hw + q.hw + 1) return true;
      }
    }
    return false;
  }
  private overlaps() {
    for (const j of this.junctions) {
      if (j.y !== undefined) continue;
      for (const c of j.corners) {
        if ((!c.sa.curb && !c.sb.curb) || c.line.len < 0.05) continue;
        let hit = 0;
        for (const f of [0.2, 0.5, 0.8]) {
          const [x, z] = c.line.pt(c.line.len * f, -0.45);
          if (this.rival(c.a.st, x, z, 0) || this.jGrid.at(x, z).some((o) => o !== j && o.y === undefined && inRing(o.ring, x, z))) hit++;
        }
        if (hit >= 2 || [c.pts[0], c.pts[c.pts.length - 1]].some((p) => this.inLane(p[0], p[1], -1))) c.sa = c.sb = NO_SIDE;
      }
    }
    for (const st of this.streets) {
      const e = st.e, lo = st.end[0].trim, hi = e.line.len - st.end[1].trim;
      if (e.cls !== 'drive' || e.hidden || st.prof || st.minor || hi - lo < 1 || !this.crowded(st)) continue;
      const n = Math.max(1, Math.ceil((hi - lo) / 2));
      for (const si of [0, 1]) {
        const d = si ? 1 : -1, hit = (s: number) => { const [x, z] = e.line.pt(s, d * (hwAt(st, s) + 0.3)); return this.covered(st, x, z, 0.15); };
        const runs: [number, number][] = [];
        let ps = lo, prev = hit(lo + 0.05), from = lo;
        for (let i = 1; i <= n; i++) {
          const s = lerp(lo, hi, i / n), cur = hit(Math.min(s, hi - 0.05));
          if (cur !== prev) {
            let a = ps, b = s;
            for (let k = 0; k < 3; k++) { const m = (a + b) / 2; if (hit(m) === prev) a = m; else b = m; }
            if (cur) { from = a < lo + 1.5 ? lo : a; if (runs.length && a - runs[runs.length - 1][1] < 4) from = runs.pop()![0]; } else runs.push([from, b]);
            prev = cur;
          }
          ps = s;
        }
        if (prev) runs.push([from, hi]);
        for (const r of runs) {
          if (hi - r[1] < 1.5) r[1] = hi;
          if (r[1] - r[0] < 2 && !(r[0] === lo && r[1] === hi)) continue;
          (st.shared ??= [[], []])[si].push([r[0] === lo ? lo - 0.1 : r[0], r[1] === hi ? hi + 0.1 : r[1]]);
          if (e.oneway && r[1] - r[0] > 30 && !e.road.surface) {
            const [x, z] = e.line.pt((r[0] + r[1]) / 2, d * (e.hw + 0.3)), o = this.rival(st, x, z, 0.15);
            if (o?.e.oneway && o.e.road.surface && o.e.road.name && o.e.road.name === e.road.name) st.s = o.s;
          }
        }
      }
    }
  }

  cutAt(st: Street, s: number, side: number) {
    let v = 0;
    const cs = st.cuts;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      if (c.side !== side) continue;
      const out = Math.max(c.s0 - s, s - c.s1, 0);
      if (out < 1.2) v = Math.max(v, c.depth * (1 - out / 1.2));
    }
    return v;
  }

  inLane(x: number, z: number, pad = 0) {
    for (const { st, k } of this.cover.at(x, z)) {
      if (st.e.rank < 3) continue;
      const h = st.e.line.probe(k, x, z);
      if (h.d < Math.min(st.e.hw, hwAt(st, h.s)) + pad && Math.abs(h.d - Math.abs(h.off)) < 0.05) return true;
    }
    return false;
  }

  onRoad(x: number, z: number, pad = 0, ground = true): boolean {
    const X = this.flat;
    if (X) {
      const N = X.nodes, n = N.cell(x, z), R = X.rings.length;
      if (n >= 0) for (let m = N.start[n], e = N.start[n + 1]; m < e && N.list[m] < R; m++) {
        const k = N.list[m];
        if (!X.inRing(k, x, z)) continue;
        const j = X.rings[k];
        if (!ground || j.y === undefined || j.y - this.t.at(x, z) < 1) return true;
      }
      const G = X.roads, c = G.cell(x, z);
      if (c >= 0) for (let m = G.start[c], e = G.start[c + 1]; m < e; m++) {
        const k = G.list[m], i = X.owner[k], r = X.f[k * SEG + 6] + pad;
        if ((ground && X.bits[i] & BRIDGE) || X.far(k, x, z, r)) continue;
        X.probe(k, x, z);
        const o = X.at[i];
        if (X.d < r && X.s >= X.row[o + 1] - 0.01 && X.s <= X.row[o] - X.row[o + 2] + 0.01) return true;
      }
      return false;
    }
    const js = this.jGrid.at(x, z);
    for (let i = 0; i < js.length; i++) { const j = js[i]; if ((!ground || j.y === undefined || j.y - this.t.at(x, z) < 1) && inRing(j.ring, x, z)) return true; }
    const cs = this.cover.at(x, z);
    for (let i = 0; i < cs.length; i++) {
      const st = cs[i].st, e = st.e;
      if (e.cls !== 'drive' || (ground && e.bridge)) continue;
      const h = e.line.probe(cs[i].k, x, z);
      if (h.d < e.hw + pad && h.s >= st.end[0].trim - 0.01 && h.s <= e.line.len - st.end[1].trim + 0.01) return true;
    }
    return false;
  }

  band(x: number, z: number): Band | null {
    const X = this.flat;
    if (X) return this.flatBand(X, x, z) ?? (this.medians ? this.medians.at(this, x, z) : null);
    const B = this.bandHit, cs = this.cover.at(x, z);
    for (let i = 0; i < cs.length; i++) {
      const st = cs[i].st, e = st.e;
      if (e.cls !== 'drive' || !(st.side[0].curb || st.side[1].curb)) continue;
      const h = e.line.probe(cs[i].k, x, z);
      if (h.s < st.end[0].trim || h.s > e.line.len - st.end[1].trim || Math.abs(Math.abs(h.off) - h.d) > 0.05) continue;
      const si = h.off > 0 ? 1 : 0, sd = st.side[si], o = h.d - e.hw;
      if (!sd.curb || o < 0 || o > sideW(sd) || (st.shared && isShared(st, h.s, si))) continue;
      B.st = st; B.s = h.s; B.h = CURB_H * (1 - this.cutAt(st, h.s, si));
      B.key = o < CURB_W ? 'concrete' : o < CURB_W + sd.verge ? (B.h === 0 && st.cuts.some((c) => c.apron && c.side === si && h.s >= c.s0 && h.s <= c.s1) ? 'concrete' : 'grass') : 'sidewalk';
      return B;
    }
    const js = this.jGrid.at(x, z);
    for (let i = 0; i < js.length; i++) for (let k = 0; k < js[i].corners.length; k++) {
      const c = js[i].corners[k];
      if (!c.sa.curb && !c.sb.curb) continue;
      const L = c.line, h = L.probeAll(x, z), s = h.s, d = h.d;
      if (h.off >= 0 || s <= 0 || s >= L.len) continue;
      const u = s / L.len, w = lerp(sideW(c.sa), sideW(c.sb), u);
      if (d > w) continue;
      B.st = c.a.st; B.s = armS(c.a, 0); B.h = CURB_H;
      B.key = d < CURB_W ? 'concrete' : d < CURB_W + lerp(c.sa.verge, c.sb.verge, u) ? 'grass' : 'sidewalk';
      return B;
    }
    return this.medians ? this.medians.at(this, x, z) : null;
  }

  private flatBand(X: GroundIndex, x: number, z: number): Band | null {
    const B = this.bandHit, G = X.segs, c = G.cell(x, z), row = X.row;
    if (c >= 0) for (let m = G.start[c], e = G.start[c + 1]; m < e; m++) {
      const k = G.list[m], i = X.owner[k], bits = X.bits[i];
      if (X.kind[i] !== DRIVE || !(bits & (CURB0 | CURB1))) continue;
      const o = X.at[i], hw = X.f[k * SEG + 6];
      if (X.far(k, x, z, hw + (row[o + 4] > row[o + 5] ? row[o + 4] : row[o + 5]))) continue;
      X.probe(k, x, z);
      const s = X.s, d = X.d;
      if (s < row[o + 1] || s > row[o] - row[o + 2] || Math.abs(Math.abs(X.off) - d) > 0.05) continue;
      const si = X.off > 0 ? 1 : 0, w = d - hw;
      if (!(bits & (si ? CURB1 : CURB0)) || w < 0 || w > row[o + 4 + si]) continue;
      const st = X.streets[i];
      if (bits & SHARED && isShared(st, s, si)) continue;
      B.st = st; B.s = s; B.h = CURB_H * (1 - this.cutAt(st, s, si));
      B.key = w < CURB_W ? 'concrete' : w < CURB_W + row[o + 6 + si] ? (B.h === 0 && st.cuts.some((c) => c.apron && c.side === si && s >= c.s0 && s <= c.s1) ? 'concrete' : 'grass') : 'sidewalk';
      return B;
    }
    const N = X.nodes, n = N.cell(x, z), R = X.rings.length;
    if (n >= 0) for (let m = N.start[n], e = N.start[n + 1]; m < e; m++) {
      const k = N.list[m] - R;
      if (k < 0 || !X.corner(k, x, z)) continue;
      const q = X.cornerRow, o = k * 6, s = X.s, d = X.d, len = q[o];
      if (X.off >= 0 || s <= 0 || s >= len) continue;
      const u = s / len;
      if (d > lerp(q[o + 1], q[o + 2], u)) continue;
      B.st = X.corners[k].a.st; B.s = q[o + 5]; B.h = CURB_H;
      B.key = d < CURB_W ? 'concrete' : d < CURB_W + lerp(q[o + 3], q[o + 4], u) ? 'grass' : 'sidewalk';
      return B;
    }
    return null;
  }

  private visible(st: Street) {
    const e = st.e, len = e.line.len;
    st.vis = [];
    if (e.hidden) return;
    if (e.bridge) { st.vis.push([0, len]); return; }
    const rail = e.cls === 'rail', drawn = rail ? null : taperedCover(this, st);
    const blocked = (s: number) => {
      const [x, z] = e.line.at(s);
      if (st.prof && this.deck(st, s) - this.t.at(x, z) > 1) return false;
      if (!rail && e.layer < 0 && this.crossed(e, x, z)) return true;
      const cut = drawn?.(x, z);
      if (cut !== undefined) return cut;
      if (this.onRoad(x, z, rail ? 0.3 : -0.1)) return true;
      if (rail) return false;
      const b = this.band(x, z);
      return !!b && b.key !== 'grass';
    };
    const b = bbox(e.line.p);
    const anyRoad = this.g.segs.box(b.minX - 25, b.minZ - 25, b.maxX + 25, b.maxZ + 25).some((q) => q.e.cls === 'drive' || (e.layer < 0 && q.e.cls === 'rail'));
    if (!anyRoad) { st.vis.push([0, len]); return; }
    const step = 1.5, n = Math.max(1, Math.ceil(len / step));
    let prev = blocked(0), start = 0, ps = 0;
    for (let i = 1; i <= n; i++) {
      const s = (len * i) / n, cur = blocked(s);
      if (cur !== prev) {
        let lo = ps, hi = s;
        for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2; if (blocked(m) === prev) lo = m; else hi = m; }
        if (cur) { if (lo - start > 0.8) st.vis.push([start, lo]); } else start = hi;
        prev = cur;
      }
      ps = s;
    }
    if (!prev && len - start > 0.8) st.vis.push([start, len]);
    if (rail) for (const c of this.under(e)) if (c.e.cls === 'drive' && !c.e.bridge && !this.streets[c.e.i].minor && !this.railX.some((q) => q.road.e === c.e && Math.hypot(q.x - c.x, q.z - c.z) < 1)) this.railX.push({ st, road: this.streets[c.e.i], s: c.s, x: c.x, z: c.z });
  }
}
