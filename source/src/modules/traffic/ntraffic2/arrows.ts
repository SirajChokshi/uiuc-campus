import { CAR, type Edge, type Lane, type LaneGraph, type Move } from '../graph.ts';

type Links = Pick<LaneGraph, 'link'>;

const REACH = 200;
const ROOM = 20;

const through = (l: Lane) => !l.turns || l.turns.includes('through');
const marked = (e: Edge) => e.lanes.some((l) => l.turns);

function onward(e: Edge): Move | undefined {
  let best: Move | undefined;
  for (const m of e.moves) {
    if (m.turn !== 'straight' || !m.to.lanes.length || (m.to.rank < 2) !== (e.rank < 2)) continue;
    if (!best || Math.abs(m.angle) < Math.abs(best.angle)) best = m;
  }
  return best;
}

const next = (e: Edge) => e.moves.find((m) => m.turn === 'straight' && (m.to === e.approach || m.to.approach === e.approach));
const UNTAGGED = 60;

function runsOn(e: Edge, to: Edge) {
  if (e.to.minor || !e.to.junction) return true;
  return e.moves.every((m) => m.to === to || m.turn === 'uturn' || !m.to.lanes.length || m.to.rank < 2);
}

export function leadIn(edges: Edge[], tags: (e: Edge) => string[] | null) {
  for (const end of edges) {
    if (end.approach || end.internal || !marked(end)) continue;
    let cur = end, run = end.center.len, bare = 0;
    while (run < REACH) {
      const up = cur.from.ins.filter((q) => q.lanes.length > 1 && onward(q)?.to === cur);
      if (up.length !== 1 || !runsOn(up[0], cur)) break;
      const e = up[0], t = tags(e);
      if (e.internal || e.approach || e.lanes.length > cur.lanes.length) break;
      let own: string[];
      if (t) {
        if (t.length !== e.lanes.length) break;
        own = t.map((a) => (/left|right|through/.test(a) ? a : ''));
      } else {
        bare += e.center.len;
        if (e.lanes.length !== cur.lanes.length || bare > UNTAGGED) break;
        own = cur.lanes.map((l) => l.turns);
      }
      if (!own.some(Boolean)) break;
      e.lanes.forEach((l, i) => (l.turns = own[i]));
      e.approach = end;
      cur = e; run += e.center.len;
    }
  }
}

export function widen(from: Edge, to: Edge, th: number) {
  const own = from.approach ? Math.max(0, from.lanes.findIndex(through)) : 0;
  return Math.max(0, Math.min(to.lanes.length - from.lanes.length, th - own));
}

export function downhill(g: Links, l: Lane): Lane {
  let at = l;
  while (at.edge.approach) {
    const m = next(at.edge);
    if (!m) break;
    at = g.link(at, m).dst!;
  }
  return at;
}

export function serves(g: Links, l: Lane, ok: (m: Move) => boolean) {
  const d = l.edge.approach ? downhill(g, l) : l;
  return d.edge.moves.some((m) => ok(m) && g.link(d, m).legal);
}

export function sorting(e: Edge, sorted: Edge | null, room: number): Edge | null {
  const end = e.approach ?? e;
  if (sorted === end) return null;
  if (end === e) return marked(e) ? e : null;
  if (room > ROOM) return end;
  for (let m = next(e); m; m = m.to.approach ? next(m.to) : undefined) if (m.to.lanes[0].len > ROOM) return null;
  return end;
}

export function routed(g: Links, lane: Lane, route: Edge[], i: number): Lane | null {
  const e = lane.edge;
  let k = i;
  while (k < route.length - 1 && route[k] !== e.approach && route[k].approach === e.approach) k++;
  if (route[k] !== e.approach || k === route.length - 1) return null;
  const m = route[k].moves.find((q) => q.to === route[k + 1]);
  if (!m) return null;
  const fits = (l: Lane) => g.link(downhill(g, l), m).legal;
  if (fits(lane)) return lane;
  let best = lane, gap = Infinity;
  for (const l of e.lanes) if (Math.abs(l.index - lane.index) < gap && fits(l)) { best = l; gap = Math.abs(l.index - lane.index); }
  return best;
}

const closed = new WeakMap<Lane, boolean>();
export function shut(g: Links, l: Lane) {
  if (through(l) || l.isBike) return false;
  let v = closed.get(l);
  if (v === undefined) {
    const open = (m: Move) => !!(m.to.roam & CAR) && m.turn !== 'uturn';
    closed.set(l, (v = !serves(g, l, open) && l.edge.lanes.some((q) => through(q) && serves(g, q, open))));
  }
  return v;
}

export function wayOut(g: Links, l: Lane): Lane | null {
  if (!shut(g, l)) return null;
  const ls = l.edge.lanes;
  for (let k = 1; k < ls.length; k++) for (const dir of [1, -1]) {
    const q = ls[l.index + dir * k];
    if (q && !shut(g, q)) return ls[l.index + dir];
  }
  return null;
}
