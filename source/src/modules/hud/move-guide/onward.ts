import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { outDir, type Edge, type GNode, type Hit } from '../../world/graph.ts';
import { driveNet, type DriveNet } from '../../world/move-guide/drivenet.ts';
import { Heap } from '../../world/route.ts';
import { dist, projectOnPath } from '../util.ts';

const ALIGNED = 0.75;
const SHOULDER = 3;
const SNAP = 0.15;
const DETOUR = 600;
const HURRY = 150;
const HAIRPIN = 45;
const AGAINST = 1.5;

interface Start { h: Hit; fwd: boolean }

function startAt({ router: R }: DriveNet, p: XZ, [fx, fz]: XZ): Start | null {
  let best: Start | null = null, low = Infinity;
  for (const h of R.g.near(p[0], p[1], 20, (e) => R.cost[e.i] < Infinity)) {
    const e = h.e, gap = Math.max(0, h.d - e.hw), c = h.dx * fx + h.dz * fz, m = Math.abs(c);
    if (gap > SHOULDER || m < ALIGNED) continue;
    const fwd = c > 0, wrong = e.oneway && !fwd, ahead = fwd ? e.line.len - h.s : h.s;
    const score = gap * 2 + h.d / Math.max(2, e.hw) + (1 - m) * 10 + (wrong ? 4 : 0) + (e.kind === 'service' ? 1 : 0) + (ahead < 1 ? 0.5 : 0);
    if (score < low) { low = score; best = wrong ? null : { h, fwd }; }
  }
  return best;
}

interface Scratch { gs: Float64Array; prev: Int32Array; stamp: Uint32Array; gen: number;   dirs: Float32Array }
const scratch = new WeakMap<DriveNet, Scratch>();

function scratchOf(net: DriveNet): Scratch {
  let S = scratch.get(net);
  if (S) return S;
  const E = net.router.g.edges, n = E.length * 2, dirs = new Float32Array(n * 2);
  for (const e of E) {
    if (net.router.cost[e.i] === Infinity) continue;
    dirs.set(outDir(e, e.a, 15), e.i * 4); dirs.set(outDir(e, e.b, 15), e.i * 4 + 2);
  }
  scratch.set(net, (S = { gs: new Float64Array(n), prev: new Int32Array(n), stamp: new Uint32Array(n), gen: 0, dirs }));
  return S;
}

interface Leg { e: Edge; s0: number; s1: number }

function search(net: DriveNet, { h: a, fwd }: Start, to: XZ): { pts: XZ[]; cost: number } | null {
  const { router: R, penalty } = net, g = R.g, comp = R.comp[a.e.a.i];
  const B = R.snaps(to, comp).filter((b) => R.comp[b.e.a.i] === comp);
  if (!B.length) return null;
  const S = scratchOf(net), { gs, prev, stamp, dirs } = S, gen = ++S.gen, heap = new Heap();
  const H = (n: GNode) => Math.hypot(n.x - to[0], n.z - to[1]) * R.minCost;
  const head = (v: number) => (v & 1 ? g.edges[v >> 1].a : g.edges[v >> 1].b);
  const turn = (v: number, w: number) => {
    if (v >> 1 === w >> 1) return Infinity;
    const i = (v ^ 1) * 2, o = w * 2;
    return dirs[i] * dirs[o] + dirs[i + 1] * dirs[o + 1] > 0.8 ? HAIRPIN : 0;
  };
  const relax = (v: number, c: number, via: number) => {
    if (stamp[v] === gen && gs[v] <= c) return;
    stamp[v] = gen; gs[v] = c; prev[v] = via; heap.push(c + H(head(v)), v);
  };
  const stop = fwd ? a.e.line.len : 0;
  let best = Infinity, direct: Hit | null = null, goal: { b: Hit; w: number; v: number } | null = null;
  const ends = new Map<number, { b: Hit; c: number; w: number }[]>();
  const addEnd = (n: GNode, b: Hit, c: number, w: number) => {
    const l = ends.get(n.i);
    if (l) l.push({ b, c, w }); else ends.set(n.i, [{ b, c, w }]);
  };
  for (const b of B) {
    const w = R.cost[b.e.i], tail = b.d * SNAP;
    if (b.e === a.e && (fwd ? b.s >= a.s : b.s <= a.s)) {
      const c = Math.abs(b.s - a.s) * w + tail;
      if (c < best) { best = c; direct = b; }
      continue;
    }
    addEnd(b.e.a, b, b.s * w + tail, b.e.i * 2);
    if (!b.e.oneway) addEnd(b.e.b, b, (b.e.line.len - b.s) * w + tail, b.e.i * 2 + 1);
  }
  relax(a.e.i * 2 + (fwd ? 0 : 1), Math.abs(stop - a.s) * R.cost[a.e.i], -1);
  while (heap.size && heap.k[0] < best) {
    const f = heap.k[0], v = heap.pop(), n = head(v), c = gs[v];
    if (f > c + H(n) + 1e-6) continue;
    const ts = ends.get(n.i);
    if (ts) for (const t of ts) { const k = c + t.c + turn(v, t.w); if (k < best) { best = k; goal = { b: t.b, w: t.w, v }; direct = null; } }
    const pen = penalty(n);
    for (const e of n.edges) {
      const w = R.cost[e.i];
      if (w === Infinity) continue;
      const on = e.a === n;
      if (!on && e.oneway) continue;
      const x = e.i * 2 + (on ? 0 : 1);
      relax(x, c + pen + w * e.line.len + turn(v, x), v);
    }
  }
  const legs: Leg[] = [];
  if (direct) legs.push({ e: a.e, s0: a.s, s1: direct.s });
  else if (goal) {
    const chain: number[] = [];
    for (let v = goal.v; prev[v] >= 0; v = prev[v]) chain.push(v);
    legs.push({ e: a.e, s0: a.s, s1: stop });
    for (const v of chain.reverse()) { const e = g.edges[v >> 1]; legs.push({ e, s0: v & 1 ? e.line.len : 0, s1: v & 1 ? 0 : e.line.len }); }
    legs.push({ e: goal.b.e, s0: goal.w & 1 ? goal.b.e.line.len : 0, s1: goal.b.s });
  } else return null;
  const pts: XZ[] = [];
  for (const l of legs) {
    if (Math.abs(l.s1 - l.s0) < 0.05) continue;
    const part = l.e.line.slice(Math.min(l.s0, l.s1), Math.max(l.s0, l.s1));
    if (l.s1 < l.s0) part.reverse();
    for (const p of part) if (!pts.length || dist(pts[pts.length - 1], p) > 0.3) pts.push([p[0], p[1]]);
  }
  return pts.length > 1 ? { pts, cost: best } : null;
}

const lengthOf = (r: XZ[]) => { let s = 0; for (let i = 1; i < r.length; i++) s += dist(r[i - 1], r[i]); return s; };

export function onward(net: DriveNet, from: XZ, facing: XZ, to: XZ, plain: () => XZ[], timed = false): XZ[] | null {
  const A = startAt(net, from, facing);
  if (!A) return null;
  const r = search(net, A, to);
  if (!r) return null;
  const most = timed ? HURRY : DETOUR, len = lengthOf(r.pts);
  if ((timed || !A.h.e.oneway) && len - dist(from, to) > most) {
    const back = plain();
    if (back.length > 1 && len - lengthOf(back) > most) return null;
  }
  return r.pts;
}

export class Progress {
  led = false;
  private along = 0;
  private against = 0;

  plan(ctx: Ctx, from: XZ, to: XZ, plain: () => XZ[], timed = false): XZ[] {
    this.led = false; this.along = 0; this.against = 0;
    const v = ctx.services.player?.vehicle, net = v && v.kind !== 'bike' && v.kind !== 'scooter' && Number.isFinite(v.yaw) ? driveNet(ctx) : undefined;
    const r = net ? onward(net, from, yawForward(v!.yaw), to, plain, timed) : null;
    this.led = !!r;
    return r ?? plain();
  }

  locate(pts: XZ[], from: XZ, cum: number[]) {
    if (!this.led) return projectOnPath(pts, from, cum);
    const lo = this.along - 30, hi = this.along + 100;
    let i = 0;
    while (i < pts.length - 2 && cum[i + 1] < lo) i++;
    let hit = projectOnPath([pts[i], pts[i + 1]], from, [cum[i], cum[i + 1]]);
    hit.seg = i;
    for (let j = i + 1; j < pts.length - 1 && cum[j] < hi; j++) {
      const q = projectOnPath([pts[j], pts[j + 1]], from, [cum[j], cum[j + 1]]);
      if (q.off < hit.off - (q.along - hit.along > 30 ? 3 : 0)) { hit = q; hit.seg = j; }
    }
    if (hit.off > 12) {
      const any = projectOnPath(pts, from, cum);
      if (any.off < 8 && any.along > this.along) hit = any;
    }
    this.along = hit.along;
    return hit;
  }

  turned(ctx: Ctx, dt: number, pts: XZ[], seg: number) {
    const v = this.led ? ctx.services.player?.vehicle : null;
    if (!v || !(dt > 0) || seg + 1 >= pts.length) return false;
    if (seg === 0 && pts.length > 2 && dist(pts[0], pts[1]) < 16) seg = 1;
    const a = pts[seg], b = pts[seg + 1], l = dist(a, b) || 1, [fx, fz] = yawForward(v.yaw);
    const back = v.speed > 3 && ((b[0] - a[0]) * fx + (b[1] - a[1]) * fz) / l < -0.7;
    this.against = back ? this.against + dt : Math.max(0, this.against - dt);
    return this.against > AGAINST;
  }
}
