import type { XZ } from '../../../core/data.ts';
import type { Carriageways } from '../../world/api.ts';
import { CAR, type Edge, type Lane, type LaneGraph, type Node } from '../graph.ts';
import { clamp, sample, yawOf } from '../path.ts';
import type { KerbStop } from './api.ts';

export interface Box { x: number; z: number; dx: number; dz: number; hw: number; hl: number; y?: number; ref?: unknown;   soft?: boolean;   afoot?: boolean }

export interface Ground {
  height(lane: Lane, s: number, x: number, z: number): number;
  ways?(): Carriageways | undefined;
  parked(x: number, z: number, r: number, out: Box[]): Box[];
  props?(x: number, z: number, r: number, out: Box[]): void;
}

export interface Size { hw: number; hl: number }
export const CAR_SIZE: Size = { hw: 0.95, hl: 2.4 };

export interface Berth {
  stop: KerbStop;
  lane: Lane;
  s: number;
  off: number;
  edge: number;
}

export const GAP = 0.3;
const REACH = 9;
const P = sample(), Q = sample();

export const pullRoom = (off: number) => (Math.abs(off) < 0.5 ? 3 : clamp(Math.abs(off) * 2.4 + 3.5, 6, 12));

export const swingIn = (off: number) => clamp(Math.abs(off) * 3.2 + 2, 5, off > 4.5 || off < -4.5 ? Math.abs(off) * 3 : 14);


const CELL = 32;
const cell = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

class Ways {
  private segs: number[] = [];
  private rings: { r: readonly XZ[]; x0: number; z0: number; x1: number; z1: number }[] = [];
  private grid = new Map<number, number[]>();

  constructor(c: Carriageways) {
    const add = (id: number, x0: number, z0: number, x1: number, z1: number) => {
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const k = cell(i, j), l = this.grid.get(k);
        if (l) l.push(id); else this.grid.set(k, [id]);
      }
    };
    for (const w of c.ways) {
      if (w.minor) continue;
      for (let i = 1; i < w.points.length; i++) {
        const [ax, az] = w.points[i - 1], [bx, bz] = w.points[i], h = w.half;
        add(this.segs.length, Math.min(ax, bx) - h, Math.min(az, bz) - h, Math.max(ax, bx) + h, Math.max(az, bz) + h);
        this.segs.push(ax, az, bx, bz, h);
      }
    }
    for (const j of c.junctions) {
      if (j.minor) continue;
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [x, z] of j.ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      this.rings.push({ r: j.ring, x0, z0, x1, z1 });
      add(-this.rings.length, x0, z0, x1, z1);
    }
  }

  on(x: number, z: number) {
    const l = this.grid.get(cell(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!l) return false;
    const S = this.segs;
    for (const k of l) {
      if (k >= 0) {
        const ax = S[k], az = S[k + 1], ux = S[k + 2] - ax, uz = S[k + 3] - az, h = S[k + 4], rx = x - ax, rz = z - az;
        const t = clamp((rx * ux + rz * uz) / (ux * ux + uz * uz || 1), 0, 1), ex = rx - ux * t, ez = rz - uz * t;
        if (ex * ex + ez * ez <= h * h) return true;
      } else {
        const q = this.rings[-k - 1];
        if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1) continue;
        let inside = false;
        for (let i = 0, j = q.r.length - 1; i < q.r.length; j = i++) {
          const [xi, zi] = q.r[i], [xj, zj] = q.r[j];
          if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
        }
        if (inside) return true;
      }
    }
    return false;
  }
}


const major = (n: Node) => n.junction && !n.minor;

function beyond(e: Edge, fwd: boolean) {
  let d = 0;
  for (let i = 0; i < 6 && d < 30; i++) {
    const n = fwd ? e.to : e.from;
    if (major(n)) return d;
    let next: Edge | undefined;
    if (fwd) next = e.moves.find((m) => m.turn === 'straight' && m.to.cls & CAR && (m.to.rank >= 2 || e.rank < 2))?.to;
    else next = e.revMoves.find((u) => u.cls & CAR && (u.rank >= 2 || e.rank < 2) && u.moves.some((m) => m.to === e && m.turn === 'straight'));
    if (!next) return d;
    e = next; d += e.center.len;
  }
  return d;
}

export const stoppable = (e: Edge) => (e.cls & CAR) !== 0 && e.lanes.length > 0 && !e.internal && !e.roundabout && !e.portal;

export class Kerbs {
  private g: LaneGraph;
  readonly ground: Ground;
  private ways: Ways | null | undefined;
  private edges = new Map<string, number>();
  private spans = new WeakMap<Edge, [number, number]>();
  private boxes: Box[] = [];

  constructor(g: LaneGraph, ground: Ground) { this.g = g; this.ground = ground; }

  span(e: Edge): [number, number] {
    let r = this.spans.get(e);
    if (!r) {
      const len = e.lanes[0].len, back = beyond(e, false), on = beyond(e, true);
      let s0 = Math.max(1, 16 - back), s1 = Math.min(len - 1, len - Math.max(1, 12 - on));
      if (s1 < s0) { s0 = Math.max(1, 8 - back); s1 = Math.min(len - 1, len - Math.max(1, 8 - on)); }
      if (s1 < s0) s0 = s1 = len / 2;
      this.spans.set(e, (r = [s0, s1]));
    }
    return r;
  }

  sides(e: Edge): (1 | -1)[] { return e.oneway && !e.rev && !this.divided(e) ? [1, -1] : [1]; }
  divided(e: Edge) {
    let r = this.halves.get(e);
    if (r !== undefined) return r;
    r = false;
    if (e.oneway && !e.rev && e.road.name) {
      e.center.at(e.center.len / 2, Q);
      const { x, z, dx, dz } = Q;
      for (const f of this.g.edgesNear(x, z, 35)) {
        if (f === e || !f.oneway || !(f.cls & CAR) || f.rank < 2 || f.road.name !== e.road.name) continue;
        const h = f.center.project(x, z);
        f.center.at(h.s, Q);
        if (h.dist < 35 && Q.dx * dx + Q.dz * dz < -0.7 && (Q.z - z) * dx - (Q.x - x) * dz < 0) { r = true; break; }
      }
    }
    this.halves.set(e, r);
    return r;
  }
  private halves = new WeakMap<Edge, boolean>();

  laneFor(e: Edge, side: 1 | -1) { return side > 0 ? e.lanes[e.lanes.length - 1] : e.lanes[0]; }

  edge(l: Lane, s: number, side: 1 | -1) {
    const e = l.edge, key = `${e.id}:${l.index}:${side}:${Math.round(s * 2)}`;
    let d = this.edges.get(key);
    if (d !== undefined) return d;
    const guess = Math.max(1, e.width / 2 - side * l.lat);
    d = guess;
    if (this.ways === undefined) { const c = this.ground.ways?.(); this.ways = c?.ways.length ? new Ways(c) : null; }
    const W = this.ways;
    if (W && e.rank >= 2) {
      l.path.at(s, Q);
      const nx = -Q.dz * side, nz = Q.dx * side, at = (t: number) => W.on(Q.x + nx * t, Q.z + nz * t);
      if (at(0)) {
        let lo = Math.max(0, guess - 3);
        if (!at(lo)) lo = 0;
        const most = Math.max(guess + 5, REACH + 1.5);
        let hi = lo + 0.5;
        while (hi < most && at(hi)) { lo = hi; hi += 0.5; }
        if (hi < most) {
          for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (at(m)) lo = m; else hi = m; }
          d = (lo + hi) / 2;
        } else d = most;
      }
    }
    if (this.edges.size > 6000) this.edges.clear();
    this.edges.set(key, d);
    return d;
  }

  look(x: number, z: number, r: number, self?: unknown) {
    const out = this.ground.parked(x, z, r, (this.boxes.length = 0, this.boxes));
    if (self !== undefined) { let n = 0; for (const b of out) if (b.ref !== self) out[n++] = b; out.length = n; }
    this.ground.props?.(x, z, r, out);
    return out;
  }

  afoot() { return this.boxes.some((b) => b.afoot); }

  offset(edge: number, c: Size, side: 1 | -1) { return side * clamp(edge - c.hw - GAP, -0.6, REACH); }

  free(l: Lane, s: number, side: 1 | -1, c: Size, swing = true, out = false) {
    if (l.crossings) for (const x of l.crossings) if (Math.abs(x - s) < c.hl + 2.5) return false;
    const edge = this.edge(l, s, side), off = this.offset(edge, c, side);
    if (Math.abs(off) >= REACH) return false;
    l.path.at(s, P);
    const into = swing ? swingIn(off) : 0, fore = out ? pullRoom(off) : 3;
    for (const b of this.boxes) {
      const rx = b.x - P.x, rz = b.z - P.z;
      if (rx * rx + rz * rz > 1600) continue;
      const lon = rx * P.dx + rz * P.dz, lat = (rz * P.dx - rx * P.dz) * side;
      if (b.afoot) {
        if (lat > -c.hw - 1 && lat < off * side + c.hw + 0.8 && lon > -(c.hl + into + 6) && lon < c.hl + 6) return false;
        continue;
      }
      const co = Math.abs(b.dx * P.dx + b.dz * P.dz), sn = Math.abs(b.dx * P.dz - b.dz * P.dx);
      const el = co * b.hl + sn * b.hw, ew = sn * b.hl + co * b.hw, o = off * side;
      if (lon - el > c.hl + fore || lon + el < -(c.hl + into + 1)) continue;
      if (out && !b.soft && lon - el > c.hl + 1 && lat - ew < o + c.hw + 0.25 && lat + ew > Math.min(0, o) - c.hw - 0.2) return false;
      if (b.soft) { if (lon + el > -c.hl && lon - el < c.hl && lat + ew > o - c.hw && lat - ew < o + c.hw + 0.5) return false; continue; }
      if (lat - ew > o + c.hw + 0.25 || lat + ew < Math.min(0, o) - c.hw) continue;
      if (lon + el > -(c.hl + 1)) return false;
      if (swing && o > 0.4) {
        const u = clamp(1 + (lon + el + c.hl * 0.6) / into, 0, 1), at = o * u * u * (3 - 2 * u);
        if (lat - ew < at + c.hw + 0.3) return false;
      }
    }
    return true;
  }

  berth(l: Lane, s: number, side: 1 | -1, c: Size): Berth {
    const edge = this.edge(l, s, side), off = this.offset(edge, c, side);
    l.path.at(s, P);
    const x = P.x - P.dz * off, z = P.z + P.dx * off;
    const kerb: XZ = [P.x - P.dz * edge * side, P.z + P.dx * edge * side];
    return { lane: l, s, off, edge, stop: { x, y: this.ground.height(l, s, x, z), z, yaw: yawOf(P.dx, P.dz), side, kerb } };
  }

  nearest(l: Lane, s: number, side: 1 | -1, c: Size, s0: number, s1: number, swing = true, most = 60, out = false): Berth | null {
    const at = clamp(s, s0, Math.max(s0, s1));
    for (let d = 0; d <= most; d += 2) {
      for (const k of d ? [1, -1] : [1]) {
        const q = at + d * k;
        if (q < s0 - 0.01 || q > s1 + 0.01) continue;
        if (this.free(l, q, side, c, swing, out)) return this.berth(l, q, side, c);
      }
      if (at - d < s0 && at + d > s1) break;
    }
    return null;
  }

  streets(to: XZ, wide = 1): { e: Edge; s: number; dist: number }[] {
    const more = 60 * wide;
    const within = (r: number, core: boolean) => {
      const out: { e: Edge; s: number; dist: number }[] = [];
      for (const e of this.g.edgesNear(to[0], to[1], r)) {
        if (!stoppable(e) || (core && (!(e.roam & CAR) || e.rank < 2))) continue;
        const h = e.center.project(to[0], to[1]);
        if (h.dist > r) continue;
        const l = e.lanes[e.lanes.length - 1], [s0, s1] = this.span(e), q = l.path.project(to[0], to[1]);
        const s = clamp(q.s, s0, s1);
        l.path.at(s, P);
        out.push({ e, s, dist: Math.hypot(P.x - to[0], P.z - to[1]) + (s1 - s0 < 1 ? 15 : 0) });
      }
      return out.sort((a, b) => a.dist - b.dist);
    };
    for (const [r, core] of [[45, true], [120, true], [300, true], [300, false], [800, false]] as [number, boolean][]) {
      let out = within(r, core);
      if (!out.length) continue;
      const lim = out[0].dist + more;
      if (lim > r) out = within(lim + 15, core);
      return out.filter((q) => q.dist <= lim).slice(0, 16 * wide);
    }
    return [];
  }
}
