import { BIKE, type Conflict, type Edge, type Lane, type Move, type Node } from '../graph.ts';
import { Path, sample, type Sample } from '../path.ts';
import type { Agent, Sim } from '../sim.ts';

const P = sample(), Q = sample();
const TOUCH = 1.7;
const CLEAR = 2.3;
const MOST = 20;

interface Stretch { lane: Lane; s0: number; s1: number; r0: number; r1: number }
const tails = new WeakMap<Lane, Path>();
const around = new WeakMap<object, Lane[]>();
const crossed = new WeakMap<Lane, Stretch[]>();
const NONE: Stretch[] = [];

const level = (e: Edge) => Number(e.road.layer ?? e.road.tags?.layer ?? 0) || (e.road.bridge ? 1 : 0);
const isPath = (l: Lane) => l.edge.cls === BIKE;

function lanesAt(n: Node): Lane[] {
  const key = n.group ?? n;
  let out = around.get(key);
  if (out) return out;
  around.set(key, (out = []));
  const seen = new Set<Edge>();
  const visit = (m: Node, depth: number) => {
    for (const e of [...m.ins, ...m.outs]) {
      if (seen.has(e) || !e.lanes.length || e.rank < 2) continue;
      seen.add(e); out!.push(...e.lanes);
      if (depth < 2 && e.center.len < 30) visit(e.from === m ? e.to : e.from, depth + 1);
    }
  };
  for (const m of n.group?.nodes ?? [n]) visit(m, 0);
  return out;
}

function near(lanes: Lane[], x: number, z: number, r: number) {
  for (const l of lanes) {
    const h = l.path.project(x, z);
    if (h.dist < r) return true;
    if (h.dist < r + 4 && (h.s <= 0 || h.s >= l.len)) {
      l.path.at(h.s, Q);
      const rx = x - Q.x, rz = z - Q.z;
      if (Math.abs(rx * Q.dx + rz * Q.dz) < 4 && Math.abs(rz * Q.dx - rx * Q.dz) < r) return true;
    }
  }
  return false;
}

export function clearPathEnds(edges: Edge[]) {
  for (const e of edges) {
    const b = e.bike;
    if (e.cls !== BIKE || !b || e.internal || !e.to.group || b.len < 2.5) continue;
    const lanes = lanesAt(e.to).filter((l) => level(l.edge) === level(e)), p = b.path;
    if (!lanes.length) continue;
    const hit = (d: number, r: number) => { p.at(p.len - d, P); return near(lanes, P.x, P.z, r); };
    if (!hit(0.5, TOUCH) && !hit(1.8, TOUCH)) continue;
    const lim = Math.min(MOST, p.len - 1.5, Math.max(p.len * 0.5, 4));
    for (let d = 1; d <= lim; d += 0.5) {
      if (hit(d, CLEAR) || hit(d + 1.5, CLEAR)) continue;
      tails.set(b, new Path(p.slice(p.len - d, p.len)));
      b.path = new Path(p.slice(0, p.len - d));
      break;
    }
  }
}

export function pathWay(from: Lane, dst: Lane, move: Move, curve: (a: Sample, b: Sample, m: Move) => Path): Path | null {
  const t = from.isBike && move.turn !== 'uturn' ? tails.get(from) : undefined;
  return t ? new Path([...t.pts, ...curve(t.at(t.len, sample()), dst.path.at(0, sample()), move).pts]) : null;
}

function stretches(link: Lane): Stretch[] {
  if (!link.isBike || !link.src || !link.group) return NONE;
  let out = crossed.get(link);
  if (out) return out;
  const src = link.src, dst = link.dst!;
  out = NONE;
  if ((isPath(src) || isPath(dst)) && link.move!.turn !== 'uturn' && link.len > 4) {
    for (const lane of lanesAt(src.edge.to)) {
      if (lane === dst.shared || lane === src.shared || lane.group || level(lane.edge) !== level(src.edge)) continue;
      let s0 = Infinity, s1 = -1, r0 = Infinity, r1 = -1;
      for (let s = 0; s <= link.len; s += 1) {
        link.path.at(s, P);
        const h = lane.path.project(P.x, P.z);
        if (h.dist > TOUCH || (h.s > MOST && h.s < lane.len - MOST)) continue;
        s0 = Math.min(s0, h.s); s1 = Math.max(s1, h.s); r0 = Math.min(r0, s); r1 = s;
      }
      if (s1 >= 0) { if (out === NONE) out = []; out.push({ lane, s0, s1, r0, r1 }); }
    }
  }
  crossed.set(link, out);
  return out;
}

export function widenConflict(a: Lane, b: Lane, c: Conflict | null): Conflict | null {
  if (a.isBike === b.isBike || !a.src || !b.src) return c;
  const ride = a.isBike ? a : b, car = a.isBike ? b : a;
  const list = stretches(ride);
  if (!list.length || (c && (c.merge || c.o0 < 0))) return c;
  let r0 = Infinity, r1 = -1, o0 = Infinity, o1 = -Infinity;
  for (const st of list) {
    const off = st.lane === car.dst ? car.len : st.lane === car.src ? -st.lane.len : NaN;
    if (off !== off) continue;
    r0 = Math.min(r0, st.r0); r1 = Math.max(r1, st.r1); o0 = Math.min(o0, off + st.s0); o1 = Math.max(o1, off + st.s1);
  }
  if (r1 < 0) return c;
  if (c) {
    const rc = a.isBike ? c : b.conflicts.get(a)!, cc = a.isBike ? b.conflicts.get(a)! : c;
    r0 = Math.min(r0, rc.s0); r1 = Math.max(r1, rc.s1); o0 = Math.min(o0, cc.s0); o1 = Math.max(o1, cc.s1);
  }
  const rc = { other: car, s0: r0, s1: r1, o0: Math.max(0, o0), merge: false }, cc = { other: ride, s0: o0, s1: o1, o0: r0, merge: false };
  ride.conflicts.set(car, rc); car.conflicts.set(ride, cc);
  return a.isBike ? rc : cc;
}

const found: Agent[] = [];
const collect = (o: Agent) => { if (o.cls !== BIKE) found.push(o); };

export function crossingBusy(sim: Sim, a: Agent, link: Lane, dist: number) {
  if (a.cls !== BIKE || a.stuck > 25) return false;
  const list = stretches(link);
  if (!list.length) return false;
  link.path.at(link.len / 2, P);
  found.length = 0;
  sim.around(P.x, P.z, 70, collect);
  for (const st of list) {
    const need = (Math.max(0, dist) + st.r1 + 2) / Math.max(3, Math.min(a.v, 5)) + 1;
    for (const o of found) {
      let d = -o.s, l: Lane | undefined = o.lane;
      for (let k = 0; l && d < 90; d += l.len, l = o.plan[k++]) {
        if (l !== st.lane) continue;
        const gap = d + st.s0 - o.hl;
        if (d + st.s1 + o.hl < 0) break;
        if (gap < 1) return true;
        if (o.v >= 1 && gap / Math.max(o.v, 4) < need) return true;
        break;
      }
    }
  }
  return false;
}
