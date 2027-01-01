import type { Agent } from '../agent.ts';
import { wayOut } from '../bugpeds/spurs.ts';
import type { WEdge, WNode } from '../network.ts';
import type { Crowd } from '../reactions/crowd.ts';
import type { Act } from '../reactions/mind.ts';
import { segT, type Sample } from '../util.ts';

const AHEAD = 30;
const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

const open = (e: WEdge) => !e.corridor?.shut && !e.corridor?.closed;
const other = (e: WEdge, n: WNode) => (e.a === n ? e.b : e.a);

function worth(c: Crowd, e: WEdge, s: number, dir: number, x: number, z: number) {
  const d = (px: number, pz: number) => Math.hypot(px - x, pz - z);
  e.line.sample(s, q);
  const start = d(q.x, q.z);
  let near = start, gone = 0, at = s, cur = e, way = dir, end = start;
  for (let hops = 0; hops < 6 && gone < AHEAD; hops++) {
    const len = Math.min(AHEAD - gone, way > 0 ? cur.len - at : at);
    for (let k = Math.min(3, len); k > 0; k = k < len ? Math.min(len, k + 3) : 0) {
      cur.line.sample(at + way * k, q);
      end = d(q.x, q.z); near = Math.min(near, end);
    }
    gone += len;
    if (gone >= AHEAD) break;
    const n = way > 0 ? cur.b : cur.a;
    let next: WEdge | null = null, top = -Infinity;
    for (const o of n.edges) {
      if (o === cur || !open(o)) continue;
      const m = other(o, n), v = d(m.x, m.z);
      if (v > top) { top = v; next = o; }
    }
    if (!next) { end -= 15; break; }
    cur = next; way = cur.a === n ? 1 : -1; at = way > 0 ? 0 : cur.len;
  }
  return end - Math.max(0, start - near) * 3 - (near < 3 ? 6 : 0);
}

function best(c: Crowd, e: WEdge, s: number) {
  const { x, z } = c.f, cor = e.corridor;
  const up = cor && s > cor.to ? -Infinity : worth(c, e, s, 1, x, z) + (wayOut(c.sim.net, e, 1) > 0 ? 8 : 0);
  const dn = cor && s < cor.from ? -Infinity : worth(c, e, s, -1, x, z) + (wayOut(c.sim.net, e, -1) < 0 ? 8 : 0);
  return up >= dn ? { dir: 1, v: up } : { dir: -1, v: dn };
}

interface Exit { e: WEdge; s: number; dir: number }
const exits = new WeakMap<Agent, Exit>();

export function walkOff(c: Crowd, a: Agent, act: Act, d: number, pace: number) {
  exits.delete(a);
  const me = c.f, p = a.position, net = c.sim.net, here = Math.hypot(p.x - me.x, p.z - me.z);
  if (!c.cut(a)) return false;
  const road = !!net.roadAt(p.x, p.z, 0.8, false);
  const found: (Exit & { x: number; z: number; v: number })[] = [];
  for (const e of net.edgesNear(p.x, p.z, d + 4)) {
    if (e.kind === 'crossing' || e.deck || e.through || e.bridge || e.passage) continue;
    const s0 = e.line.project(p.x, p.z);
    e.line.sample(s0, q);
    const off = Math.hypot(q.x - p.x, q.z - p.z);
    if (off > d + 2) continue;
    c.sim.host().ensure(e);
    if (!open(e)) continue;
    const run = Math.sqrt(Math.max(0, d * d - off * off));
    for (const dir of [1, -1]) {
      const s = Math.min(e.corridor?.to ?? e.len, Math.max(e.corridor?.from ?? 0, s0 + dir * Math.max(run, 2)));
      e.line.sample(s, q);
      const x = q.x, z = q.z, gone = Math.hypot(x - me.x, z - me.z);
      if (gone < here + 1.5) continue;
      const t = segT(me.x, me.z, p.x, p.z, x, z), pass = Math.hypot(p.x + (x - p.x) * t - me.x, p.z + (z - p.z) * t - me.z);
      if (pass < Math.min(here, 3) - 0.4) continue;
      const v = worth(c, e, s, dir, me.x, me.z) + (wayOut(net, e, dir) === dir ? 8 : 0) + gone * 0.5;
      found.push({ e, s, dir, x, z, v });
    }
  }
  found.sort((u, v) => v.v - u.v);
  for (const f of found.slice(0, 4)) {
    if (!c.clear(a, f.x, f.z, road && !net.roadAt(f.x, f.z, 0, false))) continue;
    if (!c.walk(a, act, { x: f.x, z: f.z }, pace)) return false;
    exits.set(a, f);
    return true;
  }
  return false;
}

export function headOff(c: Crowd, a: Agent) {
  const exit = exits.get(a);
  exits.delete(a);
  if (exit && a.alive && a.state === 'walk' && !a.group && (!a.goal || a.goal.then === 'route')) {
    const s = exit.e.line.project(a.position.x, a.position.z);
    exit.e.line.sample(s, q);
    if (Math.hypot(q.x - a.position.x, q.z - a.position.z) < 3) {
      if (a.mind?.errand?.why === 'class') c.living.done(a);
      a.timer = Math.max(a.timer, 40);
      c.host.setEdge(a, exit.e, exit.dir, exit.dir > 0 ? s : exit.e.len - s);
      a.goal = Math.hypot(q.x - a.position.x, q.z - a.position.z) > 1.5 ? { x: q.x, z: q.z, then: 'route' } : null;
      return;
    }
  }
  const e = a.edge, me = c.f, p = a.position;
  if (!a.alive || !e || a.state !== 'walk' || (a.group && a.group.leader !== a) || e.kind === 'crossing') return;
  if (a.goal && a.goal.then !== 'route') return;
  const s = e.line.project(p.x, p.z);
  let pick = { e, s, ...best(c, e, s) };
  if (pick.v < 12 && !e.deck && !e.through) {
    const base = Math.atan2(p.z - me.z, p.x - me.x);
    for (const off of [0, 0.8, -0.8, 1.5, -1.5]) {
      const h = c.sim.net.nearest(p.x + Math.cos(base + off) * 8, p.z + Math.sin(base + off) * 8, 8, (o) => o !== e && o.kind !== 'crossing' && !o.deck && !o.through && !o.bridge && open(o));
      if (!h || h.dist > 8) continue;
      c.sim.host().ensure(h.edge);
      if (!open(h.edge)) continue;
      const t = segT(me.x, me.z, p.x, p.z, h.x, h.z), pass = Math.hypot(p.x + (h.x - p.x) * t - me.x, p.z + (h.z - p.z) * t - me.z);
      if (pass < Math.min(4, Math.hypot(p.x - me.x, p.z - me.z) - 0.5) || !c.clear(a, h.x, h.z)) continue;
      const w = best(c, h.edge, h.s), v = w.v - h.dist * 0.3 - 3;
      if (v > pick.v) pick = { e: h.edge, s: h.s, dir: w.dir, v };
    }
  }
  if (a.mind?.errand && a.mind.errand.why === 'class') c.living.done(a);
  a.timer = Math.max(a.timer, 40);
  if (pick.e === e && pick.dir === a.dir) return;
  const goal = a.goal;
  c.host.setEdge(a, pick.e, pick.dir, pick.dir > 0 ? pick.s : pick.e.len - pick.s);
  if (pick.e === e) a.goal = goal;
  else { pick.e.line.sample(pick.s, q); a.goal = { x: q.x, z: q.z, then: 'route' }; }
}

export function keepOff(c: Crowd, a: Agent) {
  const e = a.edge, me = c.f;
  if (!e || a.state !== 'walk' || a.goal || !a.next || e.kind === 'crossing' || (a.group && a.group.leader !== a)) return;
  const n = a.dir > 0 ? e.b : e.a;
  let top = -Infinity, pick: WEdge | null = null;
  for (const o of n.edges) {
    if (o === e || o.kind === 'crossing') continue;
    c.sim.host().ensure(o);
    if (!open(o) || o.corridor?.approach) continue;
    const dir = o.a === n ? 1 : -1;
    if (wayOut(c.sim.net, o, dir) !== dir) continue;
    const v = worth(c, o, dir > 0 ? 0 : o.len, dir, me.x, me.z) + (o === a.next ? 3 : 0);
    if (v > top) { top = v; pick = o; }
  }
  if (pick) a.next = pick;
}
