import { CAR, type Edge, type Lane, type LaneGraph, type Move, type Turn } from '../graph.ts';
import { turnAngle } from '../path.ts';

interface Use {
  share: number;
  onto?: Edge;
  lane?: number;
}

const LONGEST = 120;
const open = (e: Edge) => (e.roam & CAR) !== 0 && e.lanes.length > 0;
const outs = (e: Edge) => e.moves.filter((m) => m.turn !== 'uturn' && open(m.to));
const ins = (e: Edge) => e.revMoves.filter((u) => u !== e.rev && open(u));
const move = (u: Edge, e: Edge) => u.moves.find((m) => m.to === e);
const bend = (p: Edge, q: Edge) => Math.abs(turnAngle(p.inX, p.inZ, q.outX, q.outZ));
const name = (e: Edge) => e.road.name?.replace(/^(North|South|East|West) /, '') ?? '';
const known = new WeakMap<LaneGraph, Slips>(), looped = new WeakSet<Move>();
export const loops = (m: Move) => looped.has(m);

export class Slips {
  private uses = new Map<Move, Use>();
  private edges = new Set<Edge>();

  static of(g: LaneGraph) {
    let s = known.get(g);
    if (!s) known.set(g, (s = new Slips(g)));
    return s;
  }

  private constructor(g: LaneGraph) {
    for (const e of g.edges) {
      if (!e.oneway || e.roundabout || e.internal || !open(e) || e.center.len > LONGEST) continue;
      if (e.from.outs.some((f) => f !== e && open(f)) && ins(e).length) this.look(e);
    }
  }

  has(e: Edge) { return this.edges.has(e); }
  allows(l: Lane, m: Move) {
    const u = this.uses.get(m);
    return !u || (u.share > 0 && (u.lane === undefined || l.isBike || l.index >= u.lane));
  }
  turn(m: Move): Turn { return this.uses.get(m)?.onto ? 'right' : m.turn; }
  toward(m: Move) { return this.uses.get(m)?.onto ?? m.to; }
  share(m: Move) { return this.uses.get(m)?.share ?? 1; }

  private look(e: Edge) {
    const chain = [e];
    let len = e.center.len, end = e;
    for (;;) {
      const next = outs(end);
      if (next.length !== 1 || !next[0].to.oneway || ins(next[0].to).length !== 1) break;
      end = next[0].to; len += end.center.len; chain.push(end);
      if (len > LONGEST || end.roundabout || end.internal) return;
    }
    const legs = this.around(e, end, len * 2 + 30);
    if (!legs || legs.length < 2 || legs.some((f) => f.roundabout)) return;
    const first = legs[0], last = legs[legs.length - 1];
    const turned = turnAngle(first.outX, first.outZ, last.inX, last.inZ);
    if (turned > -0.7 || turned < -2.6) return;
    const own = name(e);
    if (own && [...legs, ...ins(e), ...outs(end).map((m) => m.to)].some((f) => name(f) === own)) return;

    let corner: Move | undefined;
    for (let i = 1; i < legs.length; i++) {
      const m = move(legs[i - 1], legs[i])!;
      if (!corner || m.angle < corner.angle) corner = m;
    }
    if (!corner || corner.angle > -0.4) return;

    const back = (u: Edge) => u === first.rev || bend(u, first) > 2;
    const home = (f: Edge) => f === last.rev || bend(last, f) > 2;
    const feed = ins(e).filter((u) => bend(u, first) < 0.7 && move(u, first));
    const join = outs(end).find((m) => bend(last, m.to) < 0.7);
    if (!feed.length || !join) return;

    for (const c of chain) this.edges.add(c);
    for (const u of ins(e)) {
      if (back(u)) this.loop(move(u, e)!);
      else if (feed.includes(u)) this.uses.set(move(u, e)!, { share: 0.6 + 0.6 * Math.min(u.lanes.length, 3), onto: join.to, lane: u.lanes.length - 1 });
    }
    for (const m of outs(end)) if (home(m.to)) this.loop(m);
    this.uses.set(corner, { share: 0.2 });
  }

  private loop(m: Move) { this.uses.set(m, { share: 0 }); looped.add(m); }

  private around(e: Edge, end: Edge, limit: number) {
    let found: Edge[] | null = null, best = limit;
    const path: Edge[] = [];
    const walk = (f: Edge, d: number) => {
      if (d + f.center.len >= best || path.length > 5 || path.includes(f)) return;
      path.push(f);
      if (f.to === end.to) { best = d + f.center.len; found = [...path]; }
      else for (const m of outs(f)) walk(m.to, d + f.center.len);
      path.pop();
    };
    for (const f of e.from.outs) if (f !== e && open(f)) walk(f, 0);
    return found as Edge[] | null;
  }
}
