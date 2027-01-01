import type { Agent } from '../agent.ts';
import type { WEdge } from '../network.ts';
import type { Sim } from '../sim.ts';
import { clamp, segT, type Sample } from '../util.ts';

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const bound = new WeakMap<Agent, WEdge>();

interface Way { e: WEdge; s: number; dir: number; x: number; z: number; score: number }

const gap = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

function onward(e: WEdge, s: number, dir: number, left: number, tx: number, tz: number, hops = 2): number {
  const room = dir > 0 ? e.len - s : s;
  if (room >= left) { e.line.sample(s + dir * left, q); return gap(q.x, q.z, tx, tz); }
  const n = dir > 0 ? e.b : e.a;
  const here = gap(n.x, n.z, tx, tz);
  if (n.edges.length < 2) return here - (left - room);
  if (!hops) return here;
  let best = -Infinity;
  for (const c of n.edges) if (c !== e) best = Math.max(best, onward(c, c.a === n ? 0 : c.len, c.a === n ? 1 : -1, left - room, tx, tz, hops - 1));
  return best;
}

function crossesRoad(sim: Sim, ax: number, az: number, bx: number, bz: number) {
  const n = Math.ceil(gap(ax, az, bx, bz) / 2);
  for (let i = 1; i <= n; i++) if (sim.net.roadAt(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, 0, true)) return true;
  return false;
}

export function escape(sim: Sim, a: Agent) {
  bound.delete(a);
  const p = a.position, tx = a.threatX, tz = a.threatZ, d0 = gap(p.x, p.z, tx, tz), { levels, ensure } = sim.host();
  const layered = levels.near(p.x, p.z), ways: Way[] = [];
  const close: { e: WEdge; s0: number; off: number }[] = [];
  for (const e of sim.net.edgesNear(p.x, p.z, 16)) {
    if (e.kind === 'crossing' || e.deck || e.through || e.passage || e.len < 2) continue;
    const s0 = e.line.project(p.x, p.z);
    e.line.sample(s0, q);
    const off = gap(p.x, p.z, q.x, q.z);
    if (off <= 16) close.push({ e, s0, off });
  }
  if (close.length > 6) { close.sort((u, v) => u.off - v.off); close.length = 6; }
  for (const { e, s0 } of close) {
    if (layered && Math.abs(levels.on(e, s0) - p.y) > 0.9) continue;
    for (const dir of [1, -1]) {
      const far = onward(e, s0, dir, 25, tx, tz);
      for (const lead of [5, 10]) {
        const s = clamp(s0 + dir * lead, Math.min(0.5, e.len / 2), e.len - Math.min(0.5, e.len / 2));
        e.line.sample(s, q);
        const run = gap(p.x, p.z, q.x, q.z), d1 = gap(q.x, q.z, tx, tz);
        if (run < 2 || run > 20 || d1 < d0 + 1) continue;
        const t = segT(tx, tz, p.x, p.z, q.x, q.z), near = gap(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t, tx, tz);
        if (near < Math.min(d0 - 0.3, 4)) continue;
        const jitter = ((a.id * 7 + e.id * 13) % 10) * 0.15;
        ways.push({ e, s, dir, x: q.x, z: q.z, score: far + (d1 - d0) * 1.5 - run * 0.6 - (d0 - near) * 4 + jitter });
      }
    }
  }
  ways.sort((u, v) => v.score - u.score);
  const inRoad = !!sim.net.roadAt(p.x, p.z, 0, true);
  for (let i = 0; i < ways.length && i < 4; i++) {
    const w = ways[i];
    if (!inRoad && crossesRoad(sim, p.x, p.z, w.x, w.z)) continue;
    if (!sim.obs.clearLine(p.x, p.z, w.x, w.z, 0.25) || sim.obs.buildingAt(w.x, w.z)) continue;
    ensure(w.e);
    const c = w.e.corridor!;
    if (c.shut || w.s < c.from || w.s > c.to) continue;
    sim.crowd.host.setEdge(a, w.e, w.dir, w.dir > 0 ? w.s : w.e.len - w.s);
    a.goal = { x: w.x, z: w.z, then: 'route' };
    bound.set(a, w.e);
    return true;
  }
  return false;
}

export function joined(a: Agent) {
  const e = bound.get(a);
  bound.delete(a);
  if (!e || a.edge !== e || !a.goal || gap(a.position.x, a.position.z, a.goal.x, a.goal.z) > 1.5) return false;
  a.goal = null; a.stuck = 0;
  return true;
}
