import type { XZ } from '../../../../../core/data.ts';
import { yawFromDir } from '../../../../../core/geo.ts';
import { dist, Path, type CoursePoint } from '../../../graph.ts';
import { local, type Rng, type Roads } from '../../../packs/jobs/roads.ts';
import { isCarRoad } from '../../../sites.ts';
import type { DriveStyle } from '../api.ts';
import type { RouteOpts, Routes } from '../contract.ts';
import { Net, type Leg, type Snap } from './net.ts';
import { Planner, plans, TASTE, type Found, type Span, type Toll } from './plan.ts';

export interface Fork { s: number; k: number; leg: number;   side: number; at: XZ }

export class Chart implements Routes {
  readonly roads: Roads;
  private made?: Planner;
  constructor(roads: Roads) { this.roads = roads; }

  get plan(): Planner { return (this.made ??= new Planner(new Net(this.roads.sites))); }
  get net(): Net { return this.plan.net; }

  way(a: XZ, b: XZ, style: DriveStyle = 'direct', yaw?: number): Path | null {
    if (this.net.empty) return null;
    const P = this.plan, f = P.find(P.starts(a, yaw, TASTE[style].uturn), P.ends(b), style);
    return f && this.lay(f, style);
  }

  escape(p: XZ, yaw: number, from: XZ, style: DriveStyle, len: number, rng: Rng, o: RouteOpts = {}): Path | null {
    if (this.net.empty) return null;
    const f = this.plan.escape({ p, yaw, from, style, len, rng, toward: o.toward, shun: o.shun, avoid: o.avoid ? [o.avoid] : undefined });
    return f && this.lay(f, style);
  }

  private lay(f: Found, style: DriveStyle) {
    const path = this.plan.path(f, style);
    return path.length > 3 ? path : null;
  }

  adopt(path: Path, style: DriveStyle = 'direct') {
    if (plans.has(path) || this.net.empty || path.length < 10) return;
    const net = this.net, spans: Span[] = [];
    let missed = 0, n = 0;
    for (let s = 2; s < path.length; s += 6) {
      n++;
      const q = path.sample(s), last = spans[spans.length - 1];
      if (last) {
        const m = last.from + s - last.s0, l = net.legs[last.leg];
        if (m < l.len) { const a = net.at(l, m); if (Math.hypot(a.x - q.at[0], a.z - q.at[1]) < 2.5) continue; }
      }
      let hit: Snap | null = null;
      for (const c of net.near(q.at[0], q.at[1], 2.5)) {
        const dot = c.dx * q.dx + c.dz * q.dz, l = net.legs[c.leg];
        if (Math.abs(dot) < 0.8) continue;
        const o = dot > 0 ? c : net.flip(c, true)!;
        if (o.s > l.len - 0.5 && s < path.length - 6) continue;
        hit = o; break;
      }
      if (!hit) { missed++; continue; }
      if (last?.leg === hit.leg) continue;
      const prev = last && net.legs[last.leg], l = net.legs[hit.leg];
      const s0 = last ? Math.max(last.s0, s - hit.s) : 0;
      if (prev && last) {
        last.s1 = s0;
        if (prev.to !== l.from) {
          const j = net.out[prev.to].find((i) => net.legs[i].to === l.from && i !== prev.back);
          if (j !== undefined) { const a = Math.max(last.s0, s0 - net.legs[j].len); last.s1 = a; spans.push({ leg: j, s0: a, s1: s0, from: 0 }); }
        }
      }
      spans.push({ leg: hit.leg, s0, s1: path.length, from: Math.max(0, hit.s - (s - s0)) });
    }
    if (spans.length && missed <= n * 0.15) plans.set(path, { legs: spans.map((x) => x.leg), spans, style });
  }

  spanAt(path: Path, s: number): Span | null {
    const sp = plans.get(path)?.spans;
    if (!sp) return null;
    for (let i = 0; i < sp.length; i++) if (s <= sp[i].s1 || i === sp.length - 1) return sp[i];
    return null;
  }

  snapOn(path: Path, s: number): Snap | null {
    const sp = this.spanAt(path, s);
    if (sp) {
      const l = this.net.legs[sp.leg], m = Math.min(l.len, sp.from + Math.max(0, s - sp.s0)), q = this.net.at(l, m);
      return { leg: l.id, s: m, d: 0, ...q };
    }
    const q = path.sample(s), n = this.net.near(q.at[0], q.at[1], 10)[0];
    if (!n) return null;
    return n.dx * q.dx + n.dz * q.dz >= 0 ? n : this.net.flip(n);
  }

  onward(p: XZ, yaw: number, b: XZ, style: DriveStyle, o: { avoid?: readonly XZ[]; uturn?: number; start?: Snap | null; wrong?: boolean } = {}): Path | null {
    if (this.net.empty) return null;
    const P = this.plan, closed = o.avoid?.length ? P.around(o.avoid) : null;
    let starts = o.start ? [{ q: o.start, cost: 0 }] : P.starts(p, yaw, o.uturn ?? TASTE[style].uturn, false, !!o.wrong);
    if (closed) starts = starts.filter((s) => !o.avoid!.some((a) => P.before(s.q, a)));
    const toll: Toll | undefined = closed ? (l: Leg) => (closed.has(l.pair) ? Infinity : 0) : undefined;
    const f = P.find(starts, P.ends(b), style, toll, 12000, !!o.wrong);
    return f && this.lay(f, style);
  }

  flee(p: XZ, yaw: number, from: XZ, style: DriveStyle, len: number, rng: Rng, avoid?: readonly XZ[]): Path | null {
    if (this.net.empty) return null;
    const f = this.plan.escape({ p, yaw, from, style, len, rng, avoid, keep: true });
    return f && this.lay(f, style);
  }

  extend(path: Path, s: number, from: XZ, style: DriveStyle, len: number, rng: Rng, o: { toward?: XZ; avoid?: readonly XZ[]; recent?: ReadonlySet<number> } = {}): Path | null {
    const q = this.snapOn(path, s);
    if (!q) return null;
    const f = this.plan.escape({ p: [q.x, q.z], yaw: yawFromDir(q.dx, q.dz), from, style, len, rng, start: q, ...o });
    return f && this.lay(f, style);
  }

  forks(path: Path, lo: number, hi: number): Fork[] {
    const sp = plans.get(path)?.spans, out: Fork[] = [];
    if (!sp) return out;
    const net = this.net;
    for (let k = 0; k < sp.length - 1; k++) {
      const s = sp[k].s1;
      if (s < lo) continue;
      if (s > hi) break;
      const l = net.legs[sp[k].leg];
      for (const j of net.out[l.to]) {
        const n = net.legs[j];
        if (j === sp[k + 1].leg || j === l.back || n.wrong || !n.core) continue;
        const dot = l.bx * n.ax + l.bz * n.az;
        if (dot < -0.4) continue;
        out.push({ s, k, leg: j, side: dot > 0.75 ? 0 : Math.sign(l.bx * n.az - l.bz * n.ax), at: net.nodes[l.to] });
      }
    }
    return out;
  }

  branch(path: Path, s: number, fork: Fork, from: XZ, style: DriveStyle, rng: Rng, o: { toward?: XZ; avoid?: readonly XZ[]; to?: XZ } = {}): Path | null {
    const q = this.snapOn(path, s), sp = plans.get(path)?.spans;
    if (!q || !sp) return null;
    const k0 = sp.findIndex((x) => x.leg === q.leg);
    if (k0 < 0 || k0 > fork.k) return null;
    const head = sp.slice(k0, fork.k + 1).map((x) => x.leg), n = this.net.legs[fork.leg], start: Snap = { leg: n.id, s: 0, d: 0, x: fork.at[0], z: fork.at[1], dx: n.ax, dz: n.az };
    const P = this.plan, used = new Set(head.map((i) => this.net.legs[i].pair));
    let f: Found | null;
    if (o.to) {
      const closed = o.avoid?.length ? P.around(o.avoid) : new Set<number>();
      f = P.find([{ q: start, cost: 0 }], P.ends(o.to), style, (l) => (closed.has(l.pair) || used.has(l.pair) ? Infinity : 0), 3000);
    } else f = P.escape({ p: fork.at, yaw: yawFromDir(n.ax, n.az), from, style, len: 650, rng, start, toward: o.toward, avoid: o.avoid, recent: used });
    return f && this.lay({ legs: [...head, ...f.legs], a: q.s, b: f.b, cost: f.cost }, style);
  }

  laneOn(path: Path, s: number): { at: XZ; yaw: number } {
    const q = path.sample(s), yaw = yawFromDir(q.dx, q.dz), sp = this.spanAt(path, s);
    const r = sp ? this.net.legs[sp.leg].road : this.roads.sites.geo.nearestRoad(q.at[0], q.at[1], 6, isCarRoad)?.road;
    const w = r?.width ?? q.width;
    return { at: local(q.at, yaw, 0, Math.min(2.2, w / (r?.oneway ? 10 : 4.5))), yaw };
  }

  straightOn(path: Path, lo: number, hi: number): number | null {
    let best: number | null = null, low = Infinity;
    const sp = plans.get(path)?.spans;
    for (let s = lo; s <= Math.min(hi, path.length - 15); s += 10) {
      const a = path.sample(s - 25), b = path.sample(s + 25), bend = 1 - (a.dx * b.dx + a.dz * b.dz);
      if (bend > 0.08) continue;
      let gap = 99;
      if (sp) for (let k = 0; k < sp.length - 1; k++) gap = Math.min(gap, Math.abs(sp[k].s1 - s));
      else {
        const p = path.sample(s).at;
        for (const n of this.net.near(p[0], p[1], 6).slice(0, 1)) {
          const l = this.net.legs[n.leg];
          if (this.net.degree[l.from] > 2) gap = Math.min(gap, n.s);
          if (this.net.degree[l.to] > 2) gap = Math.min(gap, l.len - n.s);
        }
      }
      const cost = bend * 100 + Math.max(0, 35 - gap) + (s - lo) * 0.05;
      if (cost < low) { low = cost; best = s; }
    }
    return best;
  }
}

export function join(pts: XZ[], width = 9): Path {
  const out: CoursePoint[] = [];
  for (const at of pts) if (!out.length || dist(out[out.length - 1].at, at) > 2) out.push({ at, width });
  if (out.length < 2) out.push({ at: [pts[0][0] + 1, pts[0][1]], width });
  return new Path(out);
}

export function turns(path: Path) {
  let n = 0;
  for (let s = 15; s < path.length - 15; s += 10) {
    const a = path.sample(s - 12), b = path.sample(s + 12);
    if (1 - (a.dx * b.dx + a.dz * b.dz) > 0.6) { n++; s += 30; }
  }
  return n;
}

const made = new WeakMap<Roads, Routes>();
const byWorld = new WeakMap<object, Chart>();
export function routesOf(roads: Roads): Routes {
  let r = made.get(roads);
  if (!r) { const n = new Chart(roads); made.set(roads, (r = n)); byWorld.set(roads.sites.data, n); }
  return r;
}
export const planner = (r: Routes) => (r instanceof Chart ? r : null);
export const routesIn = (data: object | undefined) => (data && byWorld.get(data)) || null;
