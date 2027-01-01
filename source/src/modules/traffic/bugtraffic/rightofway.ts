import { CAR, type Edge, type Lane, type Move } from '../graph.ts';
import { clamp, sample } from '../path.ts';
import type { Agent, Body, Signal, Sim } from '../sim.ts';

const P = sample();
const HORIZON = 7;

class Track {
  b: Body | null = null;
  at = -9;
  lane: Lane | null = null;
  s = 0;
  v = 0;
  acc = 0;
}
const tracks = new WeakMap<Sim, Track>();

const open = (m: Move) => m.turn !== 'uturn' && (m.to.cls & CAR) !== 0 && m.to.lanes.length > 0;

function onward(e: Edge, call: Body['turn']): Move | undefined {
  let best: Move | undefined, low = Infinity;
  for (const m of e.moves) {
    if (!open(m)) continue;
    const sc = Math.abs(m.angle) + (m.to.rank < 2 && !m.to.internal ? 3 : 0) - (call && m.turn === call ? 5 : 0);
    if (sc < low) { low = sc; best = m; }
  }
  return best;
}

function track(sim: Sim, b: Body, v: number) {
  let t = tracks.get(sim);
  if (!t) tracks.set(sim, (t = new Track()));
  const dt = sim.time - t.at;
  if (t.b === b && dt < 0.15 && dt >= 0) return t;
  const fresh = t.b === b && dt > 0 && dt < 1;
  t.acc = fresh ? clamp(t.acc * 0.5 + ((v - t.v) / dt) * 0.5, -8, 6) : 0;
  const was = fresh && t.lane && t.lane.len - t.s < v * dt + 1 ? t.lane : null;
  t.b = b; t.at = sim.time; t.v = v; t.lane = null;
  let low = Infinity;
  for (const h of sim.g.near(b.x, b.z, 3, CAR)) {
    h.lane.path.at(h.s, P);
    const dot = P.dx * b.dx + P.dz * b.dz, sc = h.dist + (1 - dot) * 10;
    if (dot > 0.85 && h.s < h.lane.len - 0.3 && sc < low) { low = sc; t.lane = h.lane; t.s = h.s; }
  }
  if (!t.lane && was) { t.lane = was; t.s += v * dt; }
  return t;
}

function eta(a: Agent, d: number, top: number) {
  if (d <= 0) return 0;
  const acc = a.h.acc * 0.75, v = a.v, cap = Math.max(top, v);
  const t1 = (cap - v) / acc, d1 = ((v + cap) / 2) * t1;
  return d <= d1 ? (Math.sqrt(v * v + 2 * acc * d) - v) / acc : t1 + (d - d1) / cap;
}

export function letPlayerBy(sim: Sim, a: Agent, links: Lane[], dist: number, sig: Signal) {
  const b = sim.life.player;
  if (!b || b.kind !== 'vehicle' || a.stuck > 30 || Math.abs((b.y ?? a.y) - a.y) > 4) return false;
  const v = b.vx * b.dx + b.vz * b.dz, link = links[0], g = link.group!;
  const fresh = sig === 'green' && link.move!.turn === 'left' && sim.time - link.src!.edge.greenAt < 3.5;
  const starting = v < 4;
  if ((v < 2.5 && !(fresh && v > -0.5)) || (b.x - g.x) ** 2 + (b.z - g.z) ** 2 > (Math.max(v, 3) * HORIZON + 30) ** 2) return false;
  if (a.v > 3 && (a.v * a.v) / 12 > dist) return false;
  const t = track(sim, b, v);
  if (!t.lane) return false;
  const halt = t.acc < -2 ? (v * v) / (-2 * t.acc) : Infinity;
  const pace = fresh && starting ? Math.max(v, 5) : v;

  let lane: Lane | null = t.lane, d = -t.s - v * (sim.time - t.at), entry: Edge | null = null;
  const mine = link.src!.edge, top = Math.min(link.vmax, 8);
  const lowly = sig === 'red' || (sig === 'none' && (mine.control === 'yield' || mine.control === 'stop'));
  for (let n = 0; lane && n < 12 && d < pace * HORIZON; n++) {
    if (lane.group === g) {
      if (!entry) {
        entry = lane.src?.edge ?? null;
        if (!entry || entry === mine || (v < 2.5 && d > 14)) return false;
        const theirs = sim.signalFor(entry);
        if (d > 8 && (theirs === 'red' || (theirs === 'none' && !lowly && (entry.control === 'stop' || entry.control === 'yield')))) return false;
        if (!lowly && link.move!.turn === 'right' && theirs === 'none' && entry.rank < mine.rank) return false;
      }
      let along = Math.max(0, dist);
      for (const l of links) {
        const c = l === lane ? null : sim.g.conflict(l, lane);
        if (c && c.o0 >= 0) {
          const arrive = Math.max(0, d + c.o0 - b.hl) / pace;
          if (d + c.o0 > halt + 4 || arrive > HORIZON) return false;
          const clear = eta(a, along + (c.merge ? c.s0 : c.s1) + a.hl * 2 + 1, top) + (a.v < 1 ? 0.4 : 0);
          const margin = (c.merge ? 1.8 : 1.2) * clamp(1 - a.stuck / 30, 0.4, 1) + (a.heldGate === g ? 0.5 : 0);
          return arrive < clear + margin;
        }
        along += l.len;
      }
    } else if (entry) return false;
    d += lane.len;
    if (lane.src) lane = lane.dst;
    else {
      const m = onward(lane.edge, lane.edge.to.group === g ? b.turn : null);
      lane = m ? sim.g.link(lane, m) : null;
    }
  }
  return false;
}
