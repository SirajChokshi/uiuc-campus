import { CAR, type Edge } from '../graph.ts';

const LONGEST = 400;

export function closeDeadEnds(edges: Edge[]) {
  const open = (e: Edge) => (e.roam & CAR) !== 0 && e.lanes.length > 0;
  const shut = new Set<Edge>();
  const ways = (e: Edge) => e.moves.filter((m) => open(m.to) && !shut.has(m.to));
  let total = 0, lost = 0;
  for (const e of edges) if (open(e)) total += e.center.len;
  const work = edges.filter(open);
  while (work.length) {
    const e = work.pop()!;
    if (shut.has(e) || e.portal || !e.rev) continue;
    const out = ways(e);
    if (out.length !== 1 || out[0].turn !== 'uturn') continue;
    const chain = [e];
    let cur = e, len = e.center.len, back: Edge | undefined;
    for (;;) {
      const up = cur.revMoves.filter((q) => open(q) && !shut.has(q) && q !== cur.rev && q.moves.some((m) => m.to === cur && m.turn !== 'uturn'));
      if (up.length !== 1) { back = up[0]; break; }
      const q = up[0];
      if (q.portal || !q.rev || chain.includes(q) || ways(q).some((m) => m.to !== cur && m.turn !== 'uturn')) { back = q; break; }
      chain.push(q); len += q.center.len; cur = q;
    }
    if (!back || len > LONGEST) continue;
    for (const q of chain) { shut.add(q); shut.add(q.rev!); }
    lost += 2 * len;
    work.push(back);
  }
  if (lost > total * 0.25) return;
  for (const e of shut) e.roam &= ~CAR;
}
