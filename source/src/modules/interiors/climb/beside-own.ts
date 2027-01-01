
interface Link { a: number; b: number }
interface Way { lot: number; leave: boolean }

function graph(links: readonly Link[]) {
  const adj = new Map<number, Set<number>>();
  const tie = (a: number, b: number) => { let s = adj.get(a); if (!s) adj.set(a, (s = new Set())); s.add(b); };
  for (const { a, b } of links) if (a !== b) { tie(a, b); tie(b, a); }
  return adj;
}

function flood(adj: Map<number, Set<number>>, from: Iterable<number>) {
  const seen = new Set(from), todo = [...seen];
  for (let i = 0; i < todo.length; i++) for (const m of adj.get(todo[i]) ?? []) if (!seen.has(m)) { seen.add(m); todo.push(m); }
  return seen;
}

export function ownRooms(ways: readonly Way[], links: readonly Link[], room: (l: number) => boolean): Set<number> {
  const adj = graph(links), out = new Set<number>();
  for (const w of ways) {
    if (!w.leave || out.has(w.lot) || !room(w.lot)) continue;
    const others = ways.filter((o) => o.lot !== w.lot).map((o) => o.lot);
    if (!flood(adj, others).has(w.lot)) out.add(w.lot);
  }
  return out;
}

export function deadPassages(live: readonly number[], links: readonly Link[], passage: (l: number) => boolean, hall: (l: number) => boolean, doors: (l: number) => number, joined: (l: number) => boolean): Set<number> {
  const adj = graph(links), out = new Set<number>(), seen = new Set<number>();
  for (const l of live) {
    if (seen.has(l)) continue;
    const part = flood(adj, [l]);
    for (const m of part) seen.add(m);
    if ([...part].every(hall) && ![...part].some(joined) && [...part].reduce((n, m) => n + doors(m), 0) <= 1) for (const m of part) out.add(m);
  }
  for (let moved = true; moved;) {
    moved = false;
    for (const l of live) {
      if (out.has(l) || !passage(l) || doors(l) || joined(l)) continue;
      if ([...(adj.get(l) ?? [])].filter((m) => !out.has(m)).length > 1) continue;
      out.add(l);
      moved = true;
    }
  }
  return out;
}
