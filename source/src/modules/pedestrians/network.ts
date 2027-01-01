import { closeSlivers } from './bugpeds/slivers.ts';
import type { Building, Road, WorldData, XZ } from '../../core/data.ts';
import { groundsOf, type ResolvedGrounds } from '../../core/building-grounds.ts';
import { isDrivable } from '../../core/geo.ts';
import type { Corridor } from './corridor.ts';
import { untieNooses } from './bugpeds/nooses.ts';
import type { Obstacles } from './obstacles.ts';
import { PointCells } from './people-pdata/cells.ts';
import { EdgeIndex } from './people-pdata/edges.ts';
import { endsOfPiece, lineFrom, lineOf, piece, pinned, segment } from './people-pdata/lines.ts';
import { MappedPaths } from './people-pdata/mapped.ts';
import { RoadIndex, type RSeg } from './people-pdata/roads.ts';
import { Gather, Segs } from './people-pdata/segs.ts';
import { twinned } from './turns/turns.ts';
import { Grid, Line, cellKey, clamp, dist, segCross, segT, type Sample } from './util.ts';

export type EdgeKind = 'path' | 'sidewalk' | 'crossing' | 'link' | 'steps' | 'cycle';

export interface Crossing {
  road: Road;
  node?: string;
  dx: number; dz: number;
  x: number; z: number;
  diagonal?: boolean;
  ctl?: { node: string; road: Road } | null;
}

export interface Junction { x: number; z: number; arms: { node: string; road: Road; dx: number; dz: number }[] }

export interface WNode { id: number; x: number; z: number; edges: WEdge[]; comp: number }

export interface WEdge {
  id: number;
  a: WNode; b: WNode;
  line: Line;
  len: number;
  hw: number;
  kind: EdgeKind;
  cross?: Crossing;
  through: boolean;
  demand?: Float32Array;
  share?: number;
  shift?: number;
  corridor?: Corridor;
  paved?: [number, number];
  verge?: Uint8Array[];
  clipped?: boolean;
  bridge?: boolean;
  passage?: boolean;
  deck?: Float32Array;
}

export interface NetHit { edge: WEdge; s: number; x: number; z: number; dist: number }

interface Raw { line: Line; hw: number; kind: EdgeKind; cross?: Crossing; through: boolean; cuts: number[]; mapped?: boolean; bridge?: boolean; pass?: boolean }

const RANK: Record<string, number> = { primary: 6, secondary: 5, tertiary: 4, busway: 3, residential: 3, service: 1 };
const DEF_W: Record<string, number> = { primary: 14, secondary: 12, tertiary: 10, residential: 8, service: 4.5, busway: 7 };
const halfOf = (r: Road) => clamp((r.width || DEF_W[r.kind] || 8) / 2, 1.25, 20);
const walkOf = (r: Road) => {
  const k = RANK[r.kind] ?? 3, w = k >= 5 ? 2.4 : k >= 4 ? 2.2 : 1.6, verge = !r.bridge && r.kind === 'residential' ? 1.2 : 0;
  return { gap: 0.3 + verge + w / 2 + (verge ? 0 : 0.2), hw: Math.max(0.3, w / 2 - 0.45) };
};
const MAX_EDGE = 50;

const tag = (r: Road, k: string) => r.tags?.[k];
const onSignals = (j: Junction) => j.arms.some((a) => tag(a.road, 'crossing') === 'traffic_signals');
const isCrossingWay = (r: Road) => /cross/.test(r.kind) || /cross/.test(tag(r, 'footway') ?? '') || tag(r, 'cycleway') === 'crossing' || tag(r, 'path') === 'crossing' || (!!tag(r, 'crossing') && tag(r, 'crossing') !== 'no' && !isDrivable(r));
const isPassage = (r: Road) => (tag(r, 'tunnel') === 'building_passage' || tag(r, 'covered') === 'yes') && !r.bridge && !(Number(r.layer ?? 0) > 0);
const cutThrough = (b: Building) => Array.isArray(b.openings) && b.openings.some((o) => o?.kind === 'passage');
const layerOf = (r: Road) => Number(r.layer ?? r.tags?.layer ?? 0) || (r.bridge ? 1 : r.tunnel && !isPassage(r) ? -1 : 0);

export const isBridge = (r: Road) => !!r.bridge || (tag(r, 'bridge') !== undefined && tag(r, 'bridge') !== 'no');

function walkable(r: Road) {
  if (r.kind !== 'footway' && r.kind !== 'path' && r.kind !== 'steps' && r.kind !== 'cycleway' && !/^(pedestrian|sidewalk|crossing|crosswalk)$/.test(r.kind)) return false;
  const t = r.tags ?? {};
  if (t.foot === 'no' || t.foot === 'private' || t.access === 'private' || t.access === 'no' || t.indoor === 'yes' || t.highway === 'corridor' || t.highway === 'elevator') return false;
  if (t.location === 'underground') return false;
  if ((r.tunnel || (t.tunnel !== undefined && t.tunnel !== 'no')) && !isPassage(r)) return false;
  return true;
}

const nodeName = (p: readonly number[]) => `@${p[0].toFixed(1)},${p[1].toFixed(1)}`;

const isMajor = (r: Road) => r.kind !== 'service' || (r.sidewalk !== undefined && r.sidewalk !== 'none');

const NO_CUTS: number[] = [];
const cutAt = (r: Raw, s: number) => { if (r.cuts === NO_CUTS) r.cuts = [s]; else r.cuts.push(s); };

export class WalkNet {
  readonly nodes: WNode[] = [];
  readonly edges: WEdge[] = [];
  private grid: EdgeIndex | null = null;
  private roads: RoadIndex;
  private minor: RoadIndex | null = null;
  private minorRoads: Road[] = [];
  private junctions = new Grid<Junction>(48);
  private raws: Raw[] = [];
  private roadEnds = new Map<number, number>();
  private stubs: { road: Road; x: number; z: number; cx: number; cz: number; reach: number }[] = [];
  private obs: Obstacles;
  private authored: boolean;
  private grounds: ResolvedGrounds | undefined;

  constructor(data: WorldData, obs: Obstacles) {
    this.obs = obs;
    this.grounds = groundsOf(data);
    if (!this.grounds?.gaps.length) this.grounds = undefined;
    this.authored = (data.buildings ?? []).some(cutThrough);
    const roads = (data.roads ?? []).filter((r) => r.points?.length >= 2);
    const drive = roads.filter((r) => isDrivable(r) && !r.tunnel);
    const major = drive.filter(isMajor);
    this.roads = new RoadIndex(major, true, halfOf);
    for (const road of drive) if (!isMajor(road)) this.minorRoads.push(road);
    const ends = new Map<string, Junction>();
    const arm = (road: Road, a: XZ, b: XZ, id: string | undefined) => {
      const node = id ?? nodeName(a), l = dist(b[0] - a[0], b[1] - a[1]) || 1;
      let j = ends.get(node);
      if (!j) ends.set(node, (j = { x: a[0], z: a[1], arms: [] }));
      j.arms.push({ node, road, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l });
    };
    for (const road of major) { const p = road.points; arm(road, p[0], p[1], road.from); arm(road, p[p.length - 1], p[p.length - 2], road.to); }
    for (const j of ends.values()) if (j.arms.length !== 2 || onSignals(j)) this.junctions.insert(j, j.x, j.z);
    const paths = roads.filter(walkable);
    for (const r of paths) for (let i = 0; i < r.points.length; i += r.points.length - 1) {
      const x = r.points[i][0], z = r.points[i][1];
      const k = cellKey(Math.round(x), Math.round(z));
      this.roadEnds.set(k, (this.roadEnds.get(k) ?? 0) + 1);
    }
    for (const r of paths) this.addPath(r);
    this.addSidewalks(major, paths);
    this.addPropCrossings(data);
    this.assemble();
    this.grid = new EdgeIndex(this.edges);
    for (const n of this.nodes) if (n.edges.length) n.edges = n.edges.slice();
    this.raws = []; this.stubs = []; this.walks = null; this.roadEnds = new Map(); this.roads.release(); this.minor?.release();
  }

  streetsNear(x0: number, z0: number, x1: number, z1: number) { return this.roads.touches(x0, z0, x1, z1); }

  roadAt(x: number, z: number, margin = 0, majorOnly = true): RSeg | undefined {
    const hit = this.roads.at(x, z, margin);
    if (hit || majorOnly) return hit;
    if (!this.minor) { this.minor = new RoadIndex(this.minorRoads, false, halfOf); this.minorRoads = []; }
    return this.minor.at(x, z, margin);
  }
  private raw(pts: number[] | Line, hw: number, kind: EdgeKind, extra?: Partial<Raw>) {
    const line = pts instanceof Line ? pts : lineFrom(pts);
    if (line.len < 0.4) return undefined;
    const r: Raw = { line, hw: extra?.hw ?? hw, kind, through: extra?.through ?? false, cuts: NO_CUTS, cross: extra?.cross, mapped: extra?.mapped, bridge: extra?.bridge, pass: extra?.pass };
    this.raws.push(r);
    return r;
  }

  private crossing(road: Road, line: Line, node?: string): Crossing {
    const m = line.sample(line.len / 2), s = this.roadAt(m.x, m.z, 0.5, false);
    let n = node;
    if (!n) {
      const a = road.points[0], b = road.points[road.points.length - 1];
      const da = Math.hypot(a[0] - m.x, a[1] - m.z), db = Math.hypot(b[0] - m.x, b[1] - m.z);
      if (Math.min(da, db) < 35) n = (da < db ? road.from : road.to) ?? nodeName(da < db ? a : b);
    }
    const c: Crossing = { road, node: n, dx: s?.dx ?? -m.dz, dz: s?.dz ?? m.dx, x: m.x, z: m.z };
    const len = Math.hypot(line.p[line.n * 2 - 2] - line.p[0], line.p[line.n * 2 - 1] - line.p[1]) || 1;
    const ux = (line.p[line.n * 2 - 2] - line.p[0]) / len, uz = (line.p[line.n * 2 - 1] - line.p[1]) / len;
    const cells = this.roads.cells, slot = cells.at(m.x, m.z);
    if (slot >= 0) for (let k = cells.start[slot]; k < cells.start[slot + 1]; k++) {
      const o = this.roads.seg(cells.items[k]);
      if (!o.major || Math.abs(o.dx * ux + o.dz * uz) >= Math.abs(c.dx * ux + c.dz * uz)) continue;
      const t = segT(m.x, m.z, o.ax, o.az, o.bx, o.bz);
      if (Math.hypot(o.ax + (o.bx - o.ax) * t - m.x, o.az + (o.bz - o.az) * t - m.z) < o.hw) { c.dx = o.dx; c.dz = o.dz; c.road = o.road; }
    }
    if (this.junctions.touches(m.x - 9, m.z - 9, m.x + 9, m.z + 9, (j) => j.arms.length >= 3 && dist(j.x - m.x, j.z - m.z) < 9 && j.arms.every((a) => Math.abs(a.dx * ux + a.dz * uz) < 0.9))) c.diagonal = true;
    return c;
  }

  junctionsNear(x: number, z: number, r: number) {
    return this.junctions.near(x, z, r).filter((j) => Math.hypot(j.x - x, j.z - z) < r).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }

  private walks: Segs<Raw> | null = null;
  private walkNear(x: number, z: number) {
    if (!this.walks) return false;
    const g = this.walks.g, near = new Gather(this.walks);
    for (let it = 0, found = near.near(x, z, 6); it < found; it++) {
      const k = near.found[it] * 4, t = segT(x, z, g[k], g[k + 1], g[k + 2], g[k + 3]);
      if (Math.hypot(g[k] + (g[k + 2] - g[k]) * t - x, g[k + 1] + (g[k + 3] - g[k + 1]) * t - z) < 6) return true;
    }
    return false;
  }

  private hosted(line: Line) {
    const out: Building[] = [], n = Math.max(1, Math.ceil(line.len / 0.5)), q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
    for (let i = 0; i < n; i++) {
      line.sample(((i + 0.5) / n) * line.len, q);
      const b = this.obs.buildingAt(q.x, q.z);
      if (b && !out.includes(b)) out.push(b);
    }
    return out;
  }

  private addPath(r: Road) {
    const line = lineOf(r.points);
    if (line.len < 0.5) return;
    const hw = clamp((r.width || 2) / 2 - 0.35, 0.25, 3);
    const kind: EdgeKind = r.kind === 'steps' ? 'steps' : r.kind === 'cycleway' ? 'cycle' : 'path';
    const layer = layerOf(r);
    const bridge = isBridge(r);
    const tagged = isPassage(r);
    if (tagged && (r.tunnel || r.tags?.tunnel === 'building_passage') && this.hosted(line).some((b) => b.landmark)) return;
    let through = bridge || (!tagged && (tag(r, 'tunnel') === 'building_passage' || tag(r, 'covered') === 'yes' || layer !== 0));
    const explicit = isCrossingWay(r);

    const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
    const under = (s: number) => {
      line.sample(s, q);
      const seg = this.roadAt(q.x, q.z, 0.4);
      return seg && (layerOf(seg.road) === layer || (explicit && !bridge && !isBridge(seg.road))) ? seg : undefined;
    };
    const spans: { s0: number; s1: number; seg: RSeg }[] = [], [x0, z0, x1, z1] = line.box();
    const byRoad = this.roads.overlaps(x0, z0, x1, z1);
    const step = 1.5, n = Math.max(1, Math.ceil(line.len / step));
    let open: { s0: number; s1: number; seg: RSeg } | null = null;
    for (let i = byRoad ? 0 : n + 1; i <= n; i++) {
      const s = (line.len * i) / n, seg = under(s);
      if (seg && !open) {
        let a = Math.max(0, s - line.len / n), b = s;
        for (let k = 0; k < 5 && i > 0; k++) { const m = (a + b) / 2; if (under(m)) b = m; else a = m; }
        open = { s0: i === 0 ? 0 : a, s1: s, seg };
      } else if (!seg && open) {
        let a = (line.len * (i - 1)) / n, b = s;
        for (let k = 0; k < 5; k++) { const m = (a + b) / 2; if (under(m)) a = m; else b = m; }
        open.s1 = b; spans.push(open); open = null;
      }
    }
    if (open) { open.s1 = line.len; spans.push(open); }
    closeSlivers(spans, line.len);

    const solid = (s: number) => { line.sample(s, q); const b = this.obs.buildingAt(q.x, q.z); return !!b && !b.landmark; };
    let blocked = false;
    if (!r.bridge && this.obs.anyNear(x0, z0, x1, z1)) {
      let inside = 0;
      for (let i = 1; i < 6; i++) {
        line.sample((line.len * i) / 6, q);
        const b = this.obs.buildingAt(q.x, q.z);
        if (b?.landmark || (!b && this.obs.inWater(q.x, q.z))) inside++;
        else if (b) blocked = true;
      }
      if (!blocked) for (let s = 0; s <= line.len && !blocked; s += 2) blocked = solid(s);
      through ||= inside >= 2;
    }
    let cur = 0, pass = false;
    if (blocked && !spans.length && (tagged || this.authored)) {
      if (tagged) pass = true;
      else { const hosts = this.hosted(line); pass = hosts.some(cutThrough) && hosts.every((b) => b.landmark || cutThrough(b)); }
      if (pass) blocked = false;
    }
    const emit = (s0: number, s1: number) => {
      const put = (a: number, b: number) => { if (b - a > (a === 0 && b === line.len ? 0.4 : 0.6)) this.raw(a === 0 && b === line.len ? line : piece(line, a, b), hw, kind, bridge ? { through, bridge, hw: Math.min(hw, 0.6) } : pass ? { pass, hw: Math.min(hw, 1) } : { through }); };
      if (!blocked) { put(s0, s1); return; }
      const n = Math.max(1, Math.ceil((s1 - s0) / 0.5)), ds = (s1 - s0) / n;
      let from = s0, into = -1;
      for (let i = 0; i <= n; i++) {
        const hit = i < n && solid(s0 + (i + 0.5) * ds);
        if (hit && into < 0) into = i;
        if (!hit && into >= 0) {
          if ((i - into) * ds >= 2.5 || (into === 0 && i === n)) {
            put(from, Math.max(from, s0 + into * ds - 1));
            from = i === n ? s1 : Math.min(s1, s0 + i * ds + 1);
          }
          into = -1;
        }
      }
      put(from, s1);
    };
    for (const sp of spans) {
      const len = sp.s1 - sp.s0, atStart = sp.s0 < 0.8, atEnd = sp.s1 > line.len - 0.8;
      const mid = line.sample((sp.s0 + sp.s1) / 2);
      const o = this.roadAt(mid.x, mid.z, 0.5), seg = o && isBridge(o.road) === isBridge(sp.seg.road) ? o : sp.seg;
      const along = Math.abs(mid.dx * seg.dx + mid.dz * seg.dz);
      const joined = (s: number) => { const e = line.sample(s, q); return (this.roadEnds.get(cellKey(Math.round(e.x), Math.round(e.z))) ?? 0) > 1; };
      const full = (!atStart || joined(0)) && (!atEnd || joined(line.len));

      const joint = atStart && atEnd && full && len < 4;
      const keep = joint || ((full || explicit) && len < Math.max(seg.hw * 2 * 2.6, 14) + (explicit ? 20 : 0) && (along < 0.8 || explicit));
      emit(cur, sp.s0);
      if (!keep && atStart !== atEnd && along < 0.7) {
        const end = line.sample(atStart ? 0 : line.len), side = atStart ? sp.s1 : sp.s0, from = line.sample(side);
        const t = segT(end.x, end.z, sp.seg.ax, sp.seg.az, sp.seg.bx, sp.seg.bz), cx = sp.seg.ax + (sp.seg.bx - sp.seg.ax) * t, cz = sp.seg.az + (sp.seg.bz - sp.seg.az) * t;
        const reach = Math.hypot(from.x - cx, from.z - cz);
        if (Math.hypot(end.x - cx, end.z - cz) < 2.5 && reach > 0.5) this.stubs.push({ road: sp.seg.road, x: from.x, z: from.z, cx, cz, reach: reach + walkOf(sp.seg.road).gap - 0.4 });
      }
      if (keep) {
        const pts = piece(line, sp.s0, sp.s1);
        this.raw(pts, Math.min(hw, 1.4), 'crossing', { cross: this.crossing(seg.road, pts), through, mapped: true, bridge });
      }
      cur = sp.s1;
    }
    emit(cur, line.len);
  }

  private addSidewalks(drive: Road[], paths: Road[]) {
    let mapped: MappedPaths | undefined;
    const mappedNear = (x: number, z: number, dx: number, dz: number, reach: number) => (mapped ??= new MappedPaths(paths, drive, isCrossingWay)).near(x, z, dx, dz, reach);
    const explicit = new Grid<Crossing>(32);
    for (const r of this.raws) if (r.cross) explicit.insert(r.cross, r.cross.x, r.cross.z);

    interface J { x: number; z: number; arms: Arm[] }
    interface Arm { j: J; e: RE; end: 0 | 1; dx: number; dz: number; ang: number; trim: number; node?: string }
    interface RE { road: Road; line: Line; hw: number; off: number; walk: number; rank: number; arms: Arm[]; sides: [boolean, boolean] }
    const key = (x: number, z: number) => cellKey(Math.round(x * 2), Math.round(z * 2));
    const uses = new Map<number, number>();
    for (const r of drive) r.points.forEach(([x, z], i) => { const k = key(x, z); uses.set(k, (uses.get(k) ?? 0) + (i === 0 || i === r.points.length - 1 ? 2 : 1)); });
    const junctions = new Map<number, J>();
    const junction = (x: number, z: number) => { const k = key(x, z); let j = junctions.get(k); if (!j) junctions.set(k, (j = { x, z, arms: [] })); return j; };
    const res: RE[] = [];
    for (const road of drive) {
      let start = 0;
      for (let i = 1; i < road.points.length; i++) {
        const [x, z] = road.points[i];
        if (i < road.points.length - 1 && (uses.get(key(x, z)) ?? 0) < 2) continue;
        const pts = road.points.slice(start, i + 1), line = lineOf(pts);
        const from = (start === 0 ? road.from : undefined) ?? nodeName(pts[0]), to = (i === road.points.length - 1 ? road.to : undefined) ?? nodeName(pts[pts.length - 1]);
        start = i;
        if (line.len < 1) continue;
        const hw = halfOf(road), sec = walkOf(road), off = hw + sec.gap;
        const sw: string | undefined = road.sidewalk;
        const sides: [boolean, boolean] = [false, false];
        for (const side of [0, 1] as const) {
          const name = side ? 'right' : 'left';
          if (sw !== undefined) { if (sw !== 'both' && sw !== name) continue; }
          else {
            if (road.kind === 'busway') continue;
            const t = tag(road, 'sidewalk') ?? tag(road, 'sidewalk:both'), one = tag(road, `sidewalk:${name}`);
            if (t ? t !== 'both' && t !== 'yes' && t !== name : one && one !== 'yes') continue;
          }
          const sgn = side ? 1 : -1, reach = sw !== undefined ? 3 : 4.5, o = (hw + reach - 0.5) * sgn;
          let dup = 0;
          for (const f of [0.25, 0.5, 0.75]) {
            const q = line.sample(line.len * f);
            if (mappedNear(q.x - q.dz * o, q.z + q.dx * o, q.dx, q.dz, reach)) dup++;
          }
          sides[side] = dup < 2;
        }
        const e: RE = { road, line, hw, off, walk: sec.hw, rank: RANK[road.kind] ?? 3, arms: [], sides };
        res.push(e);
        for (const end of [0, 1] as const) {
          const p = end ? pts[pts.length - 1] : pts[0], j = junction(p[0], p[1]);
          const q = line.sample(end ? line.len - Math.min(8, line.len) : Math.min(8, line.len));
          const l = Math.hypot(q.x - j.x, q.z - j.z) || 1, dx = (q.x - j.x) / l, dz = (q.z - j.z) / l;
          const arm: Arm = { j, e, end, dx, dz, ang: Math.atan2(dz, dx), trim: 0, node: end ? to : from };
          e.arms[end] = arm; j.arms.push(arm);
        }
      }
    }
    const has = (a: Arm, side: number) => a.e.sides[(side > 0) === (a.end === 0) ? 1 : 0];
    const at = (a: Arm, side: number, t = a.trim) => {
      const q = a.e.line.sample(a.end ? a.e.line.len - t : t), f = a.end ? -1 : 1, o = a.e.off * side * f;
      return [q.x - q.dz * o, q.z + q.dx * o];
    };
    const sweep = (a: Arm, b: Arm) => { let d = b.ang - a.ang; if (d <= 0) d += Math.PI * 2; return d; };

    const curb = new Map<Arm, [number, number]>();
    for (const j of junctions.values()) {
      j.arms.sort((a, b) => a.ang - b.ang);
      const n = j.arms.length;
      if (n < 2) continue;
      for (let i = 0; i < n; i++) {
        const a = j.arms[i], b = j.arms[(i + 1) % n], th = sweep(a, b);
        if (th > 2.95 || (n === 2 && a.dx * b.dx + a.dz * b.dz < -0.5)) continue;
        const sin = Math.max(Math.sin(th), 0.3), cos = Math.cos(th);
        const ha = a.e.hw, hb = b.e.hw, lim = Math.max(ha, hb) * 4 + 6, k = clamp(1 / Math.tan(Math.max(th, 0.6) / 2), 0.5, 1.6);
        const back = (m: Arm) => (m.e.rank >= 5 ? 6 : m.e.rank >= 3 ? 4.5 : 2.5) * k + (n >= 3 ? 1.9 : 0.5);
        const ta = clamp((hb + ha * cos) / sin, 0, lim), tb = clamp((ha + hb * cos) / sin, 0, lim);
        a.trim = Math.max(a.trim, ta + back(a)); b.trim = Math.max(b.trim, tb + back(b));
        curb.set(a, [ta, tb]);
      }
      for (const a of j.arms) a.trim = Math.min(a.trim, a.e.line.len * 0.45, 40);
    }

    for (const e of res) {
      const s0 = e.arms[0].trim, s1 = e.line.len - e.arms[1].trim;
      for (const side of [0, 1]) {
        if (!e.sides[side]) continue;
        const sgn = side ? 1 : -1;
        let off = e.off;
        if (!e.road.bridge) {
          const blocked = (o: number) => {
            let c = 0;
            for (let k = 0; k < 7; k++) { const q = e.line.sample(s0 + ((s1 - s0) * (k + 0.5)) / 7); if (this.obs.buildingAt(q.x - q.dz * o * sgn, q.z + q.dx * o * sgn) || this.obs.hits(q.x - q.dz * o * sgn, q.z + q.dx * o * sgn, 0.5, undefined, true)) c++; }
            return c;
          };
          if (blocked(off) > 0) {
            const tight = e.hw + 0.7;
            if (blocked(tight) < blocked(off)) off = tight;
            if (blocked(off) > 3) { e.sides[side] = false; continue; }
          }
        }
        const pts = new Line(e.line.slice(s0, s1)).offset(off * sgn);
        if (off !== e.off) { pts.unshift(...at(e.arms[0], sgn)); pts.push(...at(e.arms[1], -sgn)); }
        this.raw(pts, off === e.off ? e.walk : 0.3, 'sidewalk', { through: isBridge(e.road), bridge: isBridge(e.road) });
      }
    }

    const link = (pts: number[]) => {
      for (let i = 2; i < pts.length; i += 2) if (this.obs.crossesWall(pts[i - 2], pts[i - 1], pts[i], pts[i + 1])) return;
      this.raw(pts, 0.4, 'link');
    };
    const cross = (a: Arm) => {
      const p = at(a, -1), q = at(a, 1), line = new Line([...p, ...q]), c = this.crossing(a.e.road, line, a.node);
      if (explicit.near(c.x, c.z, 22).some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 22)) return;
      this.raw([...p, ...q], 1.1, 'crossing', { cross: c, through: isBridge(a.e.road), bridge: isBridge(a.e.road) });
    };
    const walks = (this.walks = new Segs(this.raws, 16, (raw) => raw.kind !== 'crossing' && !raw.through && !raw.pass));
    const near = new Gather(walks), g = walks.g;
    const walkNear = (x: number, z: number, a: Arm, side: number) => {
      let best: number[] | null = null, bd = 7;
      for (let it = 0, found = near.near(x, z, 7); it < found; it++) {
        const k = near.found[it] * 4, t = segT(x, z, g[k], g[k + 1], g[k + 2], g[k + 3]);
        const px = g[k] + (g[k + 2] - g[k]) * t, pz = g[k + 1] + (g[k + 3] - g[k + 1]) * t, d = Math.hypot(px - x, pz - z);
        const lat = ((pz - a.j.z) * a.dx - (px - a.j.x) * a.dz) * side;
        if (d < bd && lat > a.e.hw - 0.5) { bd = d; best = [px, pz]; }
      }
      return best;
    };
    for (const j of junctions.values()) {
      const arms = j.arms, n = arms.length;
      if (n < 2) continue;
      const junctionNode = arms.find((a) => a.node && !a.node.startsWith('@'))?.node;
      for (let i = 0; i < n; i++) {
        const a = arms[i], b = arms[(i + 1) % n], th = sweep(a, b);
        a.node = junctionNode ?? a.node;
        if (has(a, 1) && has(b, -1)) {
          const p = at(a, 1), q = at(b, -1);
          if (th > 3.5 && th < 6) {
            const mid = a.ang + th / 2, r = (a.e.off + b.e.off) / 2;
            link([...p, j.x + Math.cos(mid) * r, j.z + Math.sin(mid) * r, ...q]);
          } else if (curb.has(a)) {
            const set = n >= 3 ? 1.9 : 0.5, ta = Math.max(0, a.trim - set), tb = Math.max(0, b.trim - set), c = curb.get(a)![0];
            const p0 = at(a, 1, ta), p1 = at(b, -1, tb);
            let bx = -a.dz + b.dz, bz = a.dx - b.dx;
            const bl = Math.hypot(bx, bz) || 1; bx /= bl; bz /= bl;
            const g = (a.e.off - a.e.hw + b.e.off - b.e.hw) / 2, kx = j.x + a.dx * c - a.dz * a.e.hw + bx * g, kz = j.z + a.dz * c + a.dx * a.e.hw + bz * g, pts = [...p, ...p0];
            for (let u = 1; u <= 4; u++) { const t = u / 4, w0 = (1 - t) ** 2, w1 = 2 * t * (1 - t), w2 = t * t; pts.push(w0 * p0[0] + w1 * kx + w2 * p1[0], w0 * p0[1] + w1 * kz + w2 * p1[1]); }
            link([...pts, ...q]);
          } else link([...p, ...q]);
        }
        if (n < 3) continue;
        if (has(a, 1) && has(a, -1)) { cross(a); continue; }
        const t = a.trim, [lx, lz] = at(a, -1, t), [rx, rz] = at(a, 1, t), mx = (lx + rx) / 2, mz = (lz + rz) / 2;
        if (explicit.near(mx, mz, 30).some((o) => Math.hypot(o.x - mx, o.z - mz) < 30)) continue;
        const p = walkNear(lx, lz, a, -1), q = p && walkNear(rx, rz, a, 1);
        if (!p || !q || this.obs.crossesWall(p[0], p[1], q[0], q[1])) continue;
        const c = this.crossing(a.e.road, new Line([...p, ...q]), a.node);
        explicit.insert(c, c.x, c.z);
        this.raw([...p, ...q], 1, 'crossing', { cross: c });
      }
    }
  }

  private addPropCrossings(data: WorldData) {
    const props = (data.props ?? []).filter((p) => p.at && !p.landmark && /cross(ing|walk)/.test(p.kind) && !/rail/.test(p.kind));
    if (!props.length && !this.stubs.length) return;
    const have = new Grid<Crossing>(32);
    for (const r of this.raws) if (r.cross) have.insert(r.cross, r.cross.x, r.cross.z);
    for (const s of this.stubs) {
      if (have.near(s.cx, s.cz, 10).some((o) => Math.hypot(o.x - s.cx, o.z - s.cz) < 10)) continue;
      const d = Math.hypot(s.cx - s.x, s.cz - s.z), ex = s.cx + ((s.cx - s.x) / d) * s.reach, ez = s.cz + ((s.cz - s.z) / d) * s.reach;
      if (!this.obs.free(ex, ez) || !this.walkNear(ex, ez)) continue;
      const pts = [s.x, s.z, ex, ez], c = this.crossing(s.road, new Line(pts));
      have.insert(c, c.x, c.z);
      this.raw(pts, 1.1, 'crossing', { cross: c });
    }
    for (const p of props) {
      const [x, z] = p.at, s = this.roadAt(x, z, 0.5);
      if (!s || have.near(x, z, 12).some((o) => Math.hypot(o.x - x, o.z - z) < 12)) continue;
      const t = segT(x, z, s.ax, s.az, s.bx, s.bz), cx = s.ax + (s.bx - s.ax) * t, cz = s.az + (s.bz - s.az) * t, o = s.hw + walkOf(s.road).gap;
      const pts = [cx - s.dz * o, cz + s.dx * o, cx + s.dz * o, cz - s.dx * o], c = this.crossing(s.road, new Line(pts));
      have.insert(c, c.x, c.z);
      this.raw(pts, 1.1, 'crossing', { cross: c });
    }
  }

  private assemble() {
    const base = this.raws.slice(), segs = new Segs(base, 16), cells = segs.cells, g = segs.g, items = cells.items;
    const trait = new Uint8Array(base.length);
    for (let w = 0; w < base.length; w++) { const r = base[w]; trait[w] = (r.kind === 'crossing' ? 1 : 0) | (r.mapped ? 2 : 0) | (r.pass ? 4 : 0) | (r.through ? 8 : 0) | (r.bridge ? 16 : 0); }

    for (let s = 0; s < cells.count; s++) {
      const end = cells.start[s + 1];
      for (let u = cells.start[s]; u < end; u++) {
        const A = items[u], wa = segs.of[A], ta = trait[wa], i = A * 4, ax = g[i], az = g[i + 1], rx = g[i + 2] - ax, rz = g[i + 3] - az;
        for (let v = u + 1; v < end; v++) {
          const B = items[v], wb = segs.of[B];
          if (wa === wb) continue;
          const tb = trait[wb], diff = ta ^ tb;
          if ((diff & 28) || ((diff & 1) && !((ta | tb) & 2))) continue;
          const k = B * 4;
          const o1 = rx * (g[k + 1] - az) - rz * (g[k] - ax), o2 = rx * (g[k + 3] - az) - rz * (g[k + 2] - ax);
          if ((o1 > 0 && o2 > 0) || (o1 < 0 && o2 < 0)) continue;
          const hit = segCross(ax, az, g[i + 2], g[i + 3], g[k], g[k + 1], g[k + 2], g[k + 3]);
          if (!hit) continue;
          const ra = base[wa], rb = base[wb], ca = ra.line.c, cb = rb.line.c, ia = segs.i[A], ib = segs.i[B];
          const sa = ca[ia] + hit[0] * (ca[ia + 1] - ca[ia]), sb = cb[ib] + hit[1] * (cb[ib + 1] - cb[ib]);
          cutAt(ra, sa); cutAt(rb, sb);
        }
      }
    }

    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let k = 0; k < g.length; k += 2) { const x = g[k], z = g[k + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const ends = new PointCells(8, 0.8, 0.64, x0, z0, x1, z1, base.length * 2 + 1024);
    for (const r of base) { const p = r.line.p, m = r.line.n * 2; ends.add(p[0], p[1]); ends.add(p[m - 2], p[m - 1]); }
    const endsOf = (r: Raw) => [[r.line.p[0], r.line.p[1]], [r.line.p[r.line.n * 2 - 2], r.line.p[r.line.n * 2 - 1]]];
    const extra: Raw[] = [], near = new Gather(segs);
    for (let w = 0; w < base.length; w++) {
      const raw = base[w];
      for (let side = 0; side < 2; side++) {
        const x = ends.x(w * 2 + side), z = ends.z(w * 2 + side);
        if (ends.first(x, z, w * 2, w * 2 + 1) >= 0) continue;
        const reach = raw.kind === 'crossing' ? 10 : raw.kind === 'path' ? 12 : 6;
        let best: { raw: Raw; s: number; x: number; z: number; d: number } | null = null;
        const inRoad = raw.kind === 'crossing' && !!this.roadAt(x, z, -0.5);
        for (let it = 0, found = near.near(x, z, reach); it < found; it++) {
          const k = near.found[it];
          if (segs.of[k] === w) continue;
          const i = k * 4, t = segT(x, z, g[i], g[i + 1], g[i + 2], g[i + 3]);
          const px = g[i] + (g[i + 2] - g[i]) * t, pz = g[i + 1] + (g[i + 3] - g[i + 1]) * t, d = dist(px - x, pz - z);
          if (d > reach || (best && d >= best.d)) continue;
          const sg = { raw: base[segs.of[k]], i: segs.i[k] };
          if (!!raw.bridge !== !!sg.raw.bridge && (d > 2 || (t > 0.02 && t < 0.98))) continue;
          if (sg.raw.kind === 'crossing' && !inRoad && d > 1 && t > 0.02 && t < 0.98) continue;
          if (d > 1) {
            if ((raw.pass || sg.raw.pass) && d > 1.5 && (this.obs.buildingAt(x, z) || this.obs.buildingAt(px, pz))) continue;
            if (!raw.through && !(raw.pass && sg.raw.pass) && this.obs.crossesWall(x, z, px, pz)) continue;
          if (this.grounds?.bridges(x, z, px, pz)) continue;
            if (raw.through && this.obs.crossesWall(x, z, px, pz)) { const b = this.obs.buildingAt(x, z) ?? this.obs.buildingAt((x + px) / 2, (z + pz) / 2) ?? this.obs.buildingAt(px, pz); if (b && !b.landmark) continue; }
            if (!inRoad && this.roadAt((x + px) / 2, (z + pz) / 2, -0.5)) continue;
            if (inRoad && d > 6) continue;
          }
          const c = sg.raw.line.c;
          best = { raw: sg.raw, s: c[sg.i] + t * (c[sg.i + 1] - c[sg.i]), x: px, z: pz, d };
        }
        if (!best) continue;
        let { s, x: bx, z: bz } = best;
        if (s < 1.2) { s = 0; [bx, bz] = endsOf(best.raw)[0]; } else if (s > best.raw.line.len - 1.2) { s = best.raw.line.len; [bx, bz] = endsOf(best.raw)[1]; }
        cutAt(best.raw, s);
        const len = Math.hypot(bx - x, bz - z);
        if (len < 0.4) continue;
        const l: Raw = { line: segment(x, z, bx, bz), hw: 0.4, kind: inRoad ? 'crossing' : 'link', through: raw.through || best.raw.through, cuts: NO_CUTS, cross: inRoad ? raw.cross : undefined, mapped: undefined, bridge: !!(raw.bridge && best.raw.bridge), pass: raw.pass || best.raw.pass };
        extra.push(l);
        ends.add(x, z);
      }
    }

    const snap = new PointCells(8, 0.8, 0.64, x0, z0, x1, z1, base.length * 2 + 1024);
    const node = (x: number, z: number) => {
      const o = snap.first(x, z);
      if (o >= 0) return this.nodes[o];
      const n: WNode = { id: this.nodes.length, x, z, edges: [], comp: -1 };
      this.nodes.push(n); snap.add(x, z);
      return n;
    };
    for (const raw of [...base, ...extra]) {
      const L = raw.line.len;
      const cuts = raw.cuts.length ? [0, ...raw.cuts.filter((c) => c > 0.8 && c < L - 0.8).sort((a, b) => a - b), L] : [0, L];
      let s0 = 0;
      for (let i = 1; i < cuts.length; i++) {
        const s1 = cuts[i];
        if (s1 - s0 < 1 && i < cuts.length - 1) continue;
        const pieces = raw.kind === 'crossing' ? 1 : Math.max(1, Math.ceil((s1 - s0) / MAX_EDGE));
        for (let k = 0; k < pieces; k++) {
          const from = s0 + ((s1 - s0) * k) / pieces, to = s0 + ((s1 - s0) * (k + 1)) / pieces, pts = endsOfPiece(raw.line, from, to);
          const a = node(pts[0], pts[1]), b = node(pts[2], pts[3]);
          if (a === b) continue;
          const line = pinned(raw.line, from, to, a.x, a.z, b.x, b.z);
          if ((raw.kind === 'link' || raw.cross) && twinned(a, b, line.len, !!raw.cross)) continue;
          const e: WEdge = { id: this.edges.length, a, b, line, len: line.len, hw: raw.hw, kind: raw.kind, cross: raw.cross, through: raw.through };
          if (raw.bridge) e.bridge = true;
          if (raw.pass) e.passage = true;
          this.edges.push(e); a.edges.push(e); b.edges.push(e);
        }
        s0 = s1;
      }
    }

    if (this.edges.length > 200) {
      untieNooses(this.edges);
      const gone = new Set<WEdge>();
      for (const leaf of this.nodes) {
        if (leaf.edges.length !== 1) continue;
        const chain: WEdge[] = [];
        let n = leaf, len = 0;
        for (;;) {
          const e = n.edges.find((q) => q !== chain[chain.length - 1]);
          if (!e || e.kind === 'crossing') { len = Infinity; break; }
          chain.push(e); len += e.len; n = e.a === n ? e.b : e.a;
          if (n.edges.length !== 2 || len > 14) break;
        }
        if (len > 14 || n.edges.length < 3) continue;
        for (const e of chain) { gone.add(e); e.a.edges = e.a.edges.filter((q) => q !== e); e.b.edges = e.b.edges.filter((q) => q !== e); }
      }
      const left = this.edges.filter((e) => !gone.has(e));
      this.edges.length = 0;
      for (const e of left) this.edges.push(e);
    }

    if (this.obs.courts) {
      const sound = this.edges.filter((e) => {
        if (e.bridge || e.cross || e.kind === 'steps' || !this.obs.courts!.over(e.line)) return true;
        e.a.edges = e.a.edges.filter((q) => q !== e); e.b.edges = e.b.edges.filter((q) => q !== e);
        return false;
      });
      this.edges.length = 0;
      for (const e of sound) this.edges.push(e);
    }
    const compLen: number[] = [];
    for (const n of this.nodes) {
      if (n.comp >= 0 || !n.edges.length) continue;
      const c = compLen.length, stack = [n];
      let len = 0;
      n.comp = c;
      while (stack.length) {
        const m = stack.pop()!;
        for (const e of m.edges) {
          len += e.len / 2;
          const o = e.a === m ? e.b : e.a;
          if (o.comp < 0) { o.comp = c; stack.push(o); }
        }
      }
      compLen.push(len);
    }
    const minLen = Math.min(40, compLen.reduce((m, l) => Math.max(m, l), 0) * 0.5);
    const kept = this.edges.filter((e) => compLen[e.a.comp] >= minLen);
    for (const e of this.edges) if (compLen[e.a.comp] < minLen) { e.a.edges = []; e.b.edges = []; }
    this.edges.length = 0;
    for (const e of kept) {
      const hosts = e.passage ? this.hosted(e.line).filter((b) => !b.landmark) : [];
      if (!hosts.length) { delete e.passage; this.attach(e); continue; }
      for (const b of hosts) this.obs.expect(b, e.line);
      e.a.edges = e.a.edges.filter((q) => q !== e); e.b.edges = e.b.edges.filter((q) => q !== e);
      this.pending.push({ e, hosts: hosts.map((b) => b.id) });
    }
  }
  private attach(e: WEdge) {
    e.id = this.edges.length; this.edges.push(e);
    this.grid?.add(e);
  }

  readonly pending: { e: WEdge; hosts: string[] }[] = [];
  openPassages() {
    let any = false;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const { e, hosts } = this.pending[i];
      if (!hosts.every((id) => this.obs.built(id))) continue;
      this.pending.splice(i, 1);
      if (!this.obs.open(e.line)) continue;
      e.a.edges.push(e); e.b.edges.push(e); this.attach(e); any = true;
    }
    return any;
  }

  edgesNear(x: number, z: number, r: number): WEdge[] { return this.grid!.near(x, z, r); }

  nearest(x: number, z: number, r: number, filter?: (e: WEdge) => boolean): NetHit | null { return this.grid!.nearest(x, z, r, filter); }
}

export const walkEdge = (e: WEdge) => e.kind !== 'crossing';
