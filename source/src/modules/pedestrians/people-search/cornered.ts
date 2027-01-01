import type { Agent } from '../agent.ts';
import type { Clearance } from '../footing/around.ts';
import { roomAt } from '../footing/mend.ts';
import { walkEdge, type WEdge } from '../network.ts';
import { mindOf } from '../reactions/mind.ts';
import type { Sim } from '../sim.ts';
import { clamp, type Sample } from '../util.ts';

const TRY = 1.2, GIVE_UP = 1.4;
const MOVED = 1, CLEAR = 5;
const REMEMBER = 12;

interface Run {
  x: number; z: number; t: number; seen: number;
  tried: { x: number; z: number } | null;
  way: { goal: Agent['goal']; e: WEdge; dir: number } | null;
  gaveUp: number; gx: number; gz: number;
}
const runs = new WeakMap<Agent, Run>();
const searched = new WeakMap<Sim, number>();
const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const gap = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

interface Way { e: WEdge; s: number; dir: number; x: number; z: number; score: number }

const inRoad = (sim: Sim, x: number, z: number) => sim.footing.lanes.on(x, z) || !!sim.net.roadAt(x, z, 0, false);

function filled(sim: Sim, x: number, z: number, y: number, r: number) {
  for (const v of sim.crowd.vehicles) {
    const p = v.position;
    if (!p || Math.abs(p.x - x) > 8 || Math.abs(p.z - z) > 8 || Math.abs(v.speed || 0) > 0.8 || Math.abs(p.y - y) > 2.5) continue;
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), ox = x - p.x, oz = z - p.z;
    if (Math.abs(ox * fx + oz * fz) < (v.size?.z || 4.5) / 2 + r && Math.abs(oz * fx - ox * fz) < (v.size?.x || 1.9) / 2 + r) return true;
  }
  return false;
}

function ways(sim: Sim, a: Agent, road: boolean) {
  const p = a.position, { levels, ensure } = sim.host(), layered = levels.near(p.x, p.z), d0 = gap(p.x, p.z, a.threatX, a.threatZ);
  const g = a.goal, was = a.edge, out: Way[] = [];
  let hx = 0, hz = 0;
  if (g) { hx = g.x - p.x; hz = g.z - p.z; } else if (was) { was.line.sample(a.dir > 0 ? a.s : was.len - a.s, q); hx = q.dx * a.dir; hz = q.dz * a.dir; }
  const hl = Math.hypot(hx, hz) || 1;
  const near: { e: WEdge; s: number; d: number }[] = [];
  for (const e of sim.net.edgesNear(p.x, p.z, 18)) {
    if ((!walkEdge(e) && !(road && e === was)) || e.deck || e.through || e.passage || e.len < 2) continue;
    const s = e.line.project(p.x, p.z);
    e.line.sample(s, q);
    const d = gap(p.x, p.z, q.x, q.z);
    if (d <= 18) near.push({ e, s, d });
  }
  near.sort((u, v) => u.d - v.d);
  for (const { e, s } of near.slice(0, 6)) {
    if (layered && Math.abs(levels.on(e, s) - p.y) > 0.9) continue;
    ensure(e);
    const c = e.corridor!;
    if (c.shut || sim.footing.closed(e) || (e.clipped && !c.spine)) continue;
    for (const dir of [1, -1]) {
      if (e === was && !g && dir === a.dir) continue;
      const at = clamp(s + dir * 5, c.from, c.to);
      if ((at - s) * dir < 1.5) continue;
      const l = roomAt(e, at), run = gap(p.x, p.z, l.x, l.z);
      if (run < 2.5) continue;
      if (((l.x - p.x) * hx + (l.z - p.z) * hz) / (run * hl) > 0.8) continue;
      const gain = gap(l.x, l.z, a.threatX, a.threatZ) - d0;
      out.push({ e, s: at, dir, x: l.x, z: l.z, score: gain - run * 0.4 });
    }
  }
  return out.sort((u, v) => v.score - u.score);
}

function take(sim: Sim, a: Agent, r: Run, w: Way, pts: number[]) {
  sim.crowd.host.setEdge(a, w.e, w.dir, w.dir > 0 ? w.s : w.e.len - w.s);
  a.goal = { x: w.x, z: w.z, then: 'route', way: { pts, i: 0, tries: 1 } };
  a.stuck = 0; a.checkT = 0; a.checkX = a.position.x; a.checkZ = a.position.z;
  r.way = { goal: a.goal, e: w.e, dir: w.dir };
}

function elsewhere(sim: Sim, a: Agent, r: Run) {
  const p = a.position, e = a.edge, { around } = sim.footing;
  if (e?.deck || e?.through || a.dist > 90) return false;
  const road = inRoad(sim, p.x, p.z) || e?.kind === 'crossing';
  const inside = filled(sim, p.x, p.z, p.y, 0.3);
  const c: Clearance = { road: road ? 'shy' : 'keep', taken: (x, z, k) => !(inside && gap(x, z, p.x, p.z) < 2.5) && filled(sim, x, z, p.y, k) };
  const list = ways(sim, a, road);
  for (const w of list.slice(0, 6)) {
    if (sim.obs.rails.crosses(p.x, p.z, w.x, w.z, p.y)) continue;
    if (around.clear(p.x, p.z, w.x, w.z, 0.27, c, 0.5, 0.4)) { take(sim, a, r, w, []); return true; }
  }
  const w = list[0], last = searched.get(sim) ?? -1;
  if (!w || (sim.time >= last && sim.time - last < 0.3)) return false;
  searched.set(sim, sim.time);
  const pts = around.find(p.x, p.z, w.x, w.z, c, 600);
  if (!pts || pts.length < 4) return false;
  take(sim, a, r, w, pts);
  return true;
}

function giveUp(sim: Sim, a: Agent, r: Run) {
  const p = a.position, c = sim.crowd, e = a.edge, m = mindOf(a);
  r.gaveUp = sim.time; r.gx = p.x; r.gz = p.z; r.tried = r.way = null; r.t = 0;
  m.panic = 0; m.cool = Math.max(m.cool, sim.time + REMEMBER);
  a.state = 'walk'; a.timer = c.r(20, 40); a.next = null; a.goal = null; a.stuck = 0; a.checkT = 0; a.checkX = p.x; a.checkZ = p.z;
  a.velocity.x = a.velocity.z = a.speed = 0; a.anim = 'idle';
  if (e?.kind === 'crossing') a.resume = 'cross';
  if (!e?.deck) c.host.rejoin(a);
  if (!a.alive || a.state !== 'walk' || inRoad(sim, p.x, p.z)) return;
  const close = gap(p.x, p.z, a.threatX, a.threatZ) < 12;
  c.start(a, 'watch', c.r(1.8, 3), close ? 'calm_down' : 'catch_breath', { x: a.threatX, z: a.threatZ });
}

export function cornered(sim: Sim, a: Agent, dt: number, speed: number) {
  const p = a.position, now = sim.time;
  let r = runs.get(a);
  if (!r) runs.set(a, r = { x: p.x, z: p.z, t: 0, seen: now, tried: null, way: null, gaveUp: -100, gx: 0, gz: 0 });
  if (now - r.seen > 1 || now < r.seen) {
    r.x = p.x; r.z = p.z; r.t = 0; r.tried = r.way = null;
    if (now >= r.gaveUp && now - r.gaveUp < REMEMBER && gap(p.x, p.z, r.gx, r.gz) < CLEAR) r.tried = { x: p.x, z: p.z };
  }
  r.seen = now;
  if (r.tried && gap(p.x, p.z, r.tried.x, r.tried.z) > CLEAR) r.tried = null;
  if (gap(p.x, p.z, r.x, r.z) > MOVED) { r.x = p.x; r.z = p.z; r.t = 0; } else r.t += dt;
  if (a.timer < -8) { giveUp(sim, a, r); return true; }
  if (r.t > (r.tried ? GIVE_UP : TRY)) {
    r.t = 0;
    if (!r.tried && elsewhere(sim, a, r)) r.tried = { x: p.x, z: p.z };
    else { giveUp(sim, a, r); return true; }
  }
  const w = r.way, g = a.goal;
  if (!w) return false;
  if (!g || g !== w.goal) { r.way = null; return false; }
  if (a.timer <= 0 && w.e.kind !== 'crossing') { r.way = null; return false; }
  if (gap(p.x, p.z, g.x, g.z) < 1) {
    r.way = null; a.goal = null; a.stuck = 0;
    const s = w.e.line.project(p.x, p.z);
    sim.crowd.host.setEdge(a, w.e, w.dir, w.dir > 0 ? s : w.e.len - s);
    return false;
  }
  const to = sim.footing.aim(a, g);
  sim.crowd.host.steer(a, to.x, to.z, speed, dt);
  return true;
}
