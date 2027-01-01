import type { Agent } from '../agent.ts';
import { bandAt, type Band } from '../corridor.ts';
import { lengthOf, type Clearance } from '../footing/around.ts';
import type { Way } from '../footing/footing.ts';
import { roomAt } from '../footing/mend.ts';
import { sweep } from '../footing/sweep.ts';
import type { WEdge } from '../network.ts';
import type { Sim } from '../sim.ts';
import { clamp, dist, type Sample } from '../util.ts';

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 }, b: Band = { lo: 0, hi: 0, min: 0, max: 0 }, to = { x: 0, z: 0 };
const KEEP: Clearance = { road: 'keep' };
const BODY = 0.28;

interface Snag { due: number; e?: WEdge; dir: number; x: number; z: number; until: number; fails: number; failed: number }
const snags = new WeakMap<Agent, Snag>();
const memo = new WeakMap<Sim, { next: number; ways: Map<string, { pts: number[] | null; at: number }> }>();
export const regained = { x: 0, z: 0 };

const raw = (a: Agent, e: WEdge, s: number) => (a.dir > 0 ? s : e.len - s);

function laneAt(a: Agent, e: WEdge, s: number) {
  const r = raw(a, e, clamp(s, 0, e.len)), p = a.position;
  e.line.sample(r, q); bandAt(e, r, 1, b);
  const here = (p.z - q.z) * q.dx - (p.x - q.x) * q.dz, inset = Math.min(0.2, (b.max - b.min) / 2), o = clamp(here, b.min + inset, b.max - inset);
  to.x = q.x - q.dz * o; to.z = q.z + q.dx * o;
  return to;
}

function clear(sim: Sim, x: number, z: number, u: number, v: number, r = BODY) {
  return !sweep(sim.obs, x, z, u, v, r);
}

export function regain(sim: Sim, a: Agent, tx: number, tz: number) {
  if (a.dist > 60 || a.state !== 'walk') return 0;
  const e = a.edge!, now = sim.time, p = a.position;
  let m = snags.get(a);
  if (m?.e) {
    if (m.e === e && m.dir === a.dir && now < m.until && dist(m.x - p.x, m.z - p.z) > 0.35) {
      if (now >= m.due) {
        m.due = now + 0.25;
        if (clear(sim, p.x, p.z, tx, tz)) { m.e = undefined; return 0; }
      }
      regained.x = m.x; regained.z = m.z;
      return 1;
    }
    if (now >= m.until) { m.fails++; m.failed = now; }
    m.e = undefined; m.due = 0;
  }
  if (m && m.due > now) return 0;
  if (!m) snags.set(a, (m = { due: 0, dir: 0, x: 0, z: 0, until: 0, fails: 0, failed: -100 }));
  m.due = now + 0.4 + (a.id % 5) * 0.05;
  const c = e.corridor!, o = sim.obs;
  if (e.deck || e.through || e.cross || c.closed || c.cutOff || (e.clipped && !c.spine) || !o.busy(p.x, p.z)) return 0;
  if (clear(sim, p.x, p.z, tx, tz, 0.15)) return 0;
  const r = raw(a, e, a.s);
  e.line.sample(r, q); bandAt(e, r, 1, b);
  const here = (p.z - q.z) * q.dx - (p.x - q.x) * q.dz, off = here < b.min ? b.min - here : here > b.max ? here - b.max : 0;
  const astray = Math.abs((p.x - q.x) * q.dx + (p.z - q.z) * q.dz) > 1.5;
  if ((off < 0.3 && !astray && a.stuck < 1) || o.buildingAt(p.x, p.z)) return 0;
  const F = sim.footing;
  if (F.lanes.on(p.x, p.z)) return 0;
  if (now - m.failed > 20) m.fails = 0;
  const end = a.dir > 0 ? c.to : e.len - c.from;
  if (m.fails < 2 && !astray && off >= 0.3) for (const d of [1.2, 0.5, 0, -0.8]) {
    const s = Math.min(end, a.s + d), l = laneAt(a, e, s);
    if (dist(l.x - p.x, l.z - p.z) < 0.4 || !clear(sim, p.x, p.z, l.x, l.z)) continue;
    m.e = e; m.dir = a.dir; m.x = regained.x = l.x; m.z = regained.z = l.z; m.until = now + 1 + dist(l.x - p.x, l.z - p.z) * 1.2; m.due = now + 0.25;
    return 1;
  }
  let k = memo.get(sim);
  if (!k) memo.set(sim, (k = { next: 0, ways: new Map() }));
  let s = Math.min(end, a.s + (m.fails > 2 ? 1.5 : 3));
  if (s - a.s < 0.8) { if (!astray) return 0; s = Math.min(end, a.s); }
  roomAt(e, raw(a, e, s), to);
  const key = `${Math.round(p.x * 2)},${Math.round(p.z * 2)},${Math.round(to.x)},${Math.round(to.z)}`;
  let w = k.ways.get(key);
  if (!w || now - w.at > 30 || (w.pts && !clear(sim, p.x, p.z, w.pts[0], w.pts[1], 0.2))) {
    if (now < k.next) { m.due = k.next; return 0; }
    k.next = now + 0.1;
    let pts = F.around.find(p.x, p.z, to.x, to.z, KEEP, 600);
    if (pts && lengthOf(p.x, p.z, pts) > dist(to.x - p.x, to.z - p.z) + 14) pts = null;
    if (k.ways.size > 200) k.ways.clear();
    k.ways.set(key, (w = { pts, at: now }));
  }
  if (!w.pts) { m.due = now + 4; return 0; }
  a.goal = { x: w.pts[w.pts.length - 2], z: w.pts[w.pts.length - 1], then: 'route', way: { pts: w.pts, i: 0, detour: true, tries: 1 } };
  a.s = s; a.next = null; a.avoid = a.veer = 0;
  m.due = now + 1 + m.fails * 3;
  return 2;
}

export function gaveUp(sim: Sim, a: Agent) {
  const m = snags.get(a);
  if (!m) return;
  m.fails = Math.max(2, m.fails + 1); m.failed = sim.time; m.due = sim.time + (m.fails > 3 ? 8 : 1);
}

export function rounds(sim: Sim, a: Agent, d: number, nx: number, nz: number, own: string | undefined) {
  if (d < 0.3) return true;
  if (d >= 1.3) return false;
  const p = a.position;
  return !sweep(sim.obs, p.x, p.z, nx, nz, 0.31, own) || (d < 0.5 && !sweep(sim.obs, p.x, p.z, nx, nz, 0.27, own));
}

export const threading = (a: Agent) => { const w: Way | undefined = a.goal?.way; return !!w && (!!w.detour || (!!w.tries && w.pts.length > 2)); };

export function brush(a: Agent, b: Agent, usual: number) {
  if (b.state !== 'walk' || a.state !== 'walk' || !(threading(a) || threading(b))) return usual;
  return Math.min(usual, 0.42);
}
