import { CAR, type Edge, type Move } from '../graph.ts';

const onward = (m: Move) => (m.to.roam & CAR) !== 0 && m.turn !== 'uturn';
const known = new WeakMap<Edge, Edge | null>();

export function trapOf(e: Edge): Edge | null {
  let hit = known.get(e);
  if (hit === undefined) {
    hit = null;
    let cur: Edge | undefined = e;
    for (let d = 0; cur && d < 400;) {
      d += cur.center.len;
      if (cur.portal > 0) { if (!cur.moves.some((m) => m.to.cls & CAR)) hit = cur; break; }
      let next: Edge | undefined, forks = false;
      for (const m of cur.moves) if (onward(m)) { if (next) { forks = true; break; } next = m.to; }
      cur = forks ? undefined : next;
    }
    known.set(e, hit);
  }
  return hit;
}

export function trapped(e: Edge, focus: { x: number; z: number }) {
  const t = trapOf(e);
  return !!t && (t.to.x - focus.x) ** 2 + (t.to.z - focus.z) ** 2 < 340 * 340;
}

export function shunTraps(e: Edge, opts: Move[], focus: { x: number; z: number }) {
  if (opts.length < 2 || trapOf(e)) return opts;
  let near = false;
  for (const m of opts) if (trapped(m.to, focus)) { near = true; break; }
  if (!near) return opts;
  const rest = opts.filter((m) => onward(m) && !trapOf(m.to));
  return rest.length ? rest : opts;
}
