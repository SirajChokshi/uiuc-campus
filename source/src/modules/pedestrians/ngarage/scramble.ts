import type { Road } from '../../../core/data.ts';
import type { Agent } from '../agent.ts';
import type { WalkNet, WEdge, WNode } from '../network.ts';
import type { Sim, World } from '../sim.ts';

export type Turn = 'drive' | 'clear' | 'walk' | 'drain';

export const DRIVE = 14, SET_OFF = 6, LONGEST = 32;
const SHARE = 0.7, PATIENCE = 25;

export interface Scramble {
  hub: WNode;
  edges: Set<WEdge>;
  r: number;
  ctl: { node: string; road: Road } | null | undefined;
  turn: Turn; since: number;
  asked: number; first: number;
  on: number; busy: boolean; next: number;
  wait: number;
}

interface Book { list: Scramble[]; of: Map<WEdge, Scramble>; side: Map<WEdge, Scramble>; lead: Map<WEdge, { s: Scramble; toward: WNode }>; world: World }
const books = new WeakMap<Sim, Book>();

const other = (e: WEdge, n: WNode) => (e.a === n ? e.b : e.a);
const inner = (n: WNode) => n.edges.every((o) => o.kind === 'crossing');

export function findScrambles(net: WalkNet): Scramble[] {
  const out: Scramble[] = [], seen = new Set<WNode>();
  for (const e of net.edges) {
    if (!e.cross?.diagonal) continue;
    for (const hub of [e.a, e.b]) {
      if (seen.has(hub) || hub.edges.length < 3 || !inner(hub)) continue;
      seen.add(hub);
      if (hub.edges.some((o) => o.len < 6 || o.deck) || hub.edges.filter((o) => o.cross?.diagonal).length < 3) continue;
      const edges = new Set<WEdge>();
      let r = 0;
      for (const arm of hub.edges) {
        let c = arm, n = other(arm, hub);
        edges.add(c);
        while (inner(n) && n.edges.length === 2) {
          const o = n.edges[0] === c ? n.edges[1] : n.edges[0];
          if (o.len > 3 || edges.has(o)) break;
          edges.add((c = o)); n = other(o, n);
        }
        r = Math.max(r, Math.hypot(n.x - hub.x, n.z - hub.z));
      }
      out.push({ hub, edges, r, ctl: undefined, turn: 'drive', since: -DRIVE, asked: -9, first: -1, on: 0, busy: false, next: 0, wait: 0 });
    }
  }
  return out;
}

function book(sim: Sim): Book {
  let b = books.get(sim);
  if (b) return b;
  b = { list: findScrambles(sim.net), of: new Map(), side: new Map(), lead: new Map(), world: sim.host().world };
  for (const s of b.list) {
    for (const e of s.edges) b.of.set(e, s);
    for (const e of sim.net.edgesNear(s.hub.x, s.hub.z, s.r + 6)) if (e.cross && !s.edges.has(e) && !e.deck) b.side.set(e, s);
    for (const e of s.edges) for (const end of [e.a, e.b]) {
      let n = end, c = e, len = 0;
      while (n.edges.length === 2 && len < 8) {
        const o = n.edges[0] === c ? n.edges[1] : n.edges[0];
        if (s.edges.has(o) || o.kind === 'crossing') break;
        b.lead.set(o, { s, toward: n }); len += o.len; c = o; n = other(o, n);
      }
    }
  }
  books.set(sim, b);
  return b;
}

export const scramblesOf = (sim: Sim) => book(sim).list;

function light(sim: Sim, b: Book, s: Scramble): number | null {
  const ask = b.world.scramble;
  if (!ask) return null;
  if (s.ctl === undefined) {
    s.ctl = null;
    for (const j of sim.net.junctionsNear(s.hub.x, s.hub.z, 12)) for (const a of j.arms) if (!s.ctl && ask(a.node, a.road) !== null) s.ctl = a;
  }
  return s.ctl ? ask(s.ctl.node, s.ctl.road) : null;
}

function intruder(sim: Sim, s: Scramble, held: boolean) {
  const { x, z } = s.hub;
  for (const c of sim.crowd.host.cars) {
    const ox = x - c.x, oz = z - c.z;
    if (Math.abs(ox) > 70 || Math.abs(oz) > 70 || c.small) continue;
    const sp = Math.abs(c.speed), ahead = ox * c.mx + oz * c.mz, side = Math.abs(oz * c.mx - ox * c.mz);
    if (side > s.r * 0.7 + c.hw) continue;
    if (Math.hypot(ox, oz) < s.r * 0.6 + c.hl * 0.5 && sp > 0.5) return true;
    if (sp < 1 || ahead < 0) continue;
    const free = !held || c.player || c.v.kind === 'bus';
    if (free && (ahead - c.hl - s.r * 0.6) / sp < (c.player ? 5 : 4)) return true;
  }
  return false;
}

function go(s: Scramble, turn: Turn, now: number) { s.turn = turn; s.since = now; if (turn === 'walk') s.first = -1; }

function advance(sim: Sim, b: Book, s: Scramble) {
  const now = sim.time, age = now - s.since, due = light(sim, b, s), open = due !== null && due < 0;
  let on = 0;
  const R = s.r + 4;
  for (const a of sim.agents) {
    if (a.state !== 'cross' || !a.edge || Math.abs(a.position.x - s.hub.x) > R || Math.abs(a.position.z - s.hub.z) > R) continue;
    if (s.edges.has(a.edge)) on++;
  }
  if (sim.far.n) on += sim.far.crossing(s.hub.x, s.hub.z, R, s.edges);
  s.on = on;
  const waiting = now - s.asked < 1.5;
  if (!waiting && s.turn === 'drive') s.first = -1;
  const share = b.world.shareMiddle;
  const hold = s.turn !== 'drive';
  s.busy = (!!share?.(s.hub.x, s.hub.z, hold) && hold) || (hold && intruder(sim, s, !!share));
  switch (s.turn) {
    case 'drive':
      if (on) go(s, 'drain', now);
      else if (due !== null ? due < -1.5 && waiting : waiting && age >= DRIVE && now - s.first > 1.5) { go(s, 'clear', now); share?.(s.hub.x, s.hub.z, true); }
      break;
    case 'clear':
      if ((due !== null && !open) || age > 12 || !waiting) { go(s, 'drive', now); s.since = now - DRIVE + 4; }
      else if (!s.busy) go(s, 'walk', now);
      break;
    case 'walk':
      if (due !== null ? !open : age > SET_OFF || (age > 2 && !on && !waiting)) go(s, 'drain', now);
      break;
    case 'drain':
      if (!on || age > LONGEST) go(s, 'drive', now);
      break;
    default: { const never: never = s.turn; void never; }
  }
  if (hold && s.turn === 'drive') share?.(s.hub.x, s.hub.z, false);
  const t = now - s.since, left = (s.r * 2) / 1.6;
  s.wait = due !== null ? Math.max(0, due) : s.turn === 'drive' ? Math.max(0, DRIVE - t) : s.turn === 'drain' ? DRIVE + Math.max(0, left - t) : 0;
}

export function runScrambles(sim: Sim) {
  const b = book(sim), f = sim.focus;
  for (const s of b.list) {
    if (sim.time < s.next) continue;
    s.next = sim.time + 0.2;
    if (Math.abs(s.hub.x - f.x) > 220 || Math.abs(s.hub.z - f.z) > 220) { if (s.turn !== 'drive') go(s, 'drive', sim.time); continue; }
    advance(sim, b, s);
  }
}

export function mayScramble(sim: Sim, c: WEdge, waited: number): boolean | null {
  const b = book(sim);
  const s = b.of.get(c);
  if (!s) {
    const q = b.side.get(c);
    return q && q.turn === 'clear' && q.busy && sim.time - q.since < 6 && waited < 10 ? false : null;
  }
  if (Math.abs(s.hub.x - sim.focus.x) > 220 || Math.abs(s.hub.z - sim.focus.z) > 220) return null;
  if (waited < 20 && sim.crowd.street.sirenNear(s.hub.x, s.hub.z)) return false;
  if (s.turn === 'walk') return !s.busy;
  s.asked = sim.time;
  if (s.first < 0) s.first = sim.time;
  return false;
}

export function straightOn(sim: Sim, a: Agent): WEdge | null {
  const e = a.edge!, s = e.kind === 'crossing' ? book(sim).of.get(e) : undefined;
  if (!s || a.state === 'flee') return null;
  const n = a.dir > 0 ? e.b : e.a;
  if (!inner(n)) return null;
  const from = other(e, n), il = Math.hypot(n.x - from.x, n.z - from.z) || 1;
  let best: WEdge | null = null, score = -2;
  for (const o of n.edges) {
    if (o === e || o.corridor?.closed) continue;
    const to = other(o, n), k = ((n.x - from.x) * (to.x - n.x) + (n.z - from.z) * (to.z - n.z)) / (il * (Math.hypot(to.x - n.x, to.z - n.z) || 1));
    if (k > score) { score = k; best = o; }
  }
  return best;
}

const share = (s: Scramble) => (s.wait > PATIENCE ? SHARE * 0.2 : SHARE);

export function scrambleWeight(sim: Sim, c: WEdge, n: WNode, w: number) {
  const b = book(sim);
  if (!b.list.length) return w;
  const s = b.of.get(c);
  if (s) return inner(n) && s.turn !== 'walk' ? 0 : share(s);
  const l = b.lead.get(c);
  return l && l.toward !== n ? share(l.s) : w;
}
