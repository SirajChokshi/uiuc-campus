import { BIKE, type Edge, type Group, type Node } from '../graph.ts';

const REACH = 30;

const known = new WeakMap<Edge, boolean>();

function toLights(e: Edge, back: boolean) {
  let cur: Edge | undefined = e, d = 0;
  for (let i = 0; cur && i < 6; i++) {
    d += cur.center.len;
    if (d > REACH) break;
    const n: Node = back ? cur.from : cur.to, g: Group | null = n.group;
    if (g?.signalled) return d;
    if (g && !n.minor) break;
    const here: Edge = cur;
    cur = back
      ? n.ins.find((o) => o.cls !== BIKE && o.moves.some((m) => m.to === here && m.turn === 'straight'))
      : cur.moves.find((m) => m.turn === 'straight' && m.to.cls !== BIKE)?.to;
  }
  return Infinity;
}

export function farSide(e: Edge) {
  if (e.cls === BIKE || !e.to.minor || e.to.group?.signalled) return false;
  let hit = known.get(e);
  if (hit === undefined) {
    const up = toLights(e, true);
    const on = e.moves.find((m) => m.turn === 'straight' && m.to.cls !== BIKE)?.to;
    hit = up < Infinity && (!on || up < toLights(on, false));
    known.set(e, hit);
  }
  return hit;
}
