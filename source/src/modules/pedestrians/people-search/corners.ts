import type { Agent } from '../agent.ts';
import { onwardWeight } from '../bugpeds/onward.ts';
import { spurWeight } from '../bugpeds/spurs.ts';
import type { WEdge, WNode } from '../network.ts';
import { onward } from '../reactions/route.ts';
import type { Sim } from '../sim.ts';

const STUB = 8;
const FEW = 4, FULL = 8;
const DETOUR = 40;

const other = (e: WEdge, n: WNode) => (e.a === n ? e.b : e.a);
const own = (id: number, salt: number) => {
  let h = Math.imul(id ^ Math.imul(salt, 0x27d4eb2d), 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

function leadsOver(e: WEdge, n: WNode, left: number): boolean {
  if (e.kind === 'crossing') return true;
  if (e.len > left || e.passage) return false;
  const m = other(e, n);
  if (m.edges.length < 2) return false;
  for (const o of m.edges) if (o !== e && !leadsOver(o, m, left - e.len)) return false;
  return true;
}

interface Corner { over: WEdge[]; along: WEdge[]; size: number }
const corners = new WeakMap<WNode, Corner>();

function corner(n: WNode) {
  let k = corners.get(n);
  if (k && k.size === n.edges.length) return k;
  k = { over: [], along: [], size: n.edges.length };
  for (const e of n.edges) (leadsOver(e, n, STUB) ? k.over : k.along).push(e);
  corners.set(n, k);
  return k;
}

interface Crowd { at: number; list: Agent[]; coming: Agent[] }
const crowds = new WeakMap<Sim, Crowd>();

export function waitingAt(sim: Sim, x: number, z: number, self?: Agent) {
  let c = crowds.get(sim);
  if (!c) crowds.set(sim, (c = { at: -1, list: [], coming: [] }));
  if (sim.time - c.at > 0.5 || sim.time < c.at) {
    c.at = sim.time; c.list.length = c.coming.length = 0;
    for (const a of sim.everyone()) {
      const L = a.group?.leader ?? a;
      if (L.state === 'wait' || (a.spot && a.state !== 'sit')) c.list.push(a);
      else if (L === a && a.next && a.edge && a.edge.kind !== 'crossing' && a.state === 'walk') c.coming.push(a);
    }
  }
  let n = 0;
  for (const a of c.list) {
    const dx = a.position.x - x, dz = a.position.z - z;
    if (dx * dx + dz * dz < 49) n += a.spot ? 0.75 : 1;
  }
  for (const a of c.coming) {
    const e = a.edge, to = a.next;
    if (!e || !to || a === self || a.state !== 'walk') continue;
    const m = a.dir > 0 ? e.b : e.a, dx = m.x - x, dz = m.z - z;
    if (dx * dx + dz * dz < 36 && (to.a === m || to.b === m) && corner(m).over.includes(to)) n += a.group ? a.group.members.length : 1;
  }
  return n;
}

function walkOn(sim: Sim, a: Agent, k: Corner, n: WNode) {
  const e = a.edge!;
  let best: WEdge | null = null, score = 0.2;
  for (const o of k.along) {
    if (o === e || o.kind === 'cycle') continue;
    const w = sim.footing.weigh(a, o, n, onwardWeight(a, o, n) * spurWeight(sim.net, a, o, n));
    if (w > score && !o.corridor?.shut) { score = w; best = o; }
  }
  return best;
}

function leadsOut(e: WEdge, n: WNode, left: number): boolean {
  if (e.kind === 'crossing' || e.len > left) return false;
  const m = other(e, n);
  if (corner(m).along.length) return true;
  for (const o of m.edges) if (o !== e && leadsOut(o, m, left - e.len)) return true;
  return false;
}

interface Choice { a: Agent | null; e: WEdge | null; n: WNode | null; t: number; over: number; side: WEdge | null; sideK: number }
const now: Choice = { a: null, e: null, n: null, t: -1, over: 1, side: null, sideK: 1 };

function decide(sim: Sim, a: Agent, k: Corner, n: WNode) {
  const e = a.edge!, errand = a.mind?.errand, inner = !k.along.length;
  now.a = a; now.e = e; now.n = n; now.t = sim.time; now.over = 1; now.side = null; now.sideK = 1;
  if (!inner && k.over.includes(e)) return;
  if (inner && e.kind !== 'crossing' && leadsOut(e, n, STUB)) return;
  let out: WEdge | null = null;
  if (inner) { for (const o of n.edges) if (o !== e && leadsOut(o, n, STUB) && sim.footing.weigh(a, o, n, 1) > 0) { out = o; break; } }
  else if (!errand) out = walkOn(sim, a, k, n);
  if (!out && (inner || !errand)) return;
  const crowd = waitingAt(sim, n.x, n.z, a) + (a.group ? (a.group.members.length - 1) * 0.75 : 0);
  if (errand) {
    if (crowd < FEW + 1 || errand.why !== 'class') return;
    const f = errand.field;
    let low = Infinity, side = Infinity, by: WEdge | null = null;
    for (const o of n.edges) {
      if (o === e) continue;
      const d = onward(f, n, o);
      low = Math.min(low, d);
      if (d < side && !k.over.includes(o) && sim.footing.weigh(a, o, n, 1) > 0) { side = d; by = o; }
    }
    if (!by || side <= low) return;
    if (side - low > DETOUR) {
      if (crowd < FULL - 1 || errand.late || own(a.id, n.id) > 0.6) return;
      sim.crowd.living.done(a);
    }
    now.over = 0.01; now.side = by; now.sideK = 150;
    return;
  }
  const share = inner ? 0.6 : 1.2 / Math.max(1.2, k.over.length);
  now.over = crowd < FEW ? share : crowd >= FULL ? 0.01 : share * (1 - (crowd - FEW + 1) / (FULL - FEW + 1)) ** 2;
}

export function cornerWeight(sim: Sim, a: Agent, c: WEdge, n: WNode) {
  if (n.edges.length < 3) return 1;
  const k = corner(n);
  if (!k.over.length) return 1;
  if (now.a !== a || now.e !== a.edge || now.n !== n || now.t !== sim.time) decide(sim, a, k, n);
  return c === now.side ? now.sideK : k.over.includes(c) ? now.over : 1;
}
