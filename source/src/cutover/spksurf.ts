

interface Node { parent: Node | null; name?: string; isScene?: boolean }
interface Store { drawn: Map<Node, unknown>; holds: Set<unknown>; now: number; target: number; floor: number }

const MOST = 12;
const seen = new WeakMap<Store, WeakRef<Node>[]>();
const onFloor = new WeakSet<Node>();
const shown = new WeakSet<Node>();
const moved = new WeakSet<Store>();
export const surfStats = { held: 0, skipped: 0, dropped: 0 };

function place(o: Node) {
  let floor = false;
  for (let p: Node | null = o; p; p = p.parent) {
    if (p.isScene) return floor ? 'shown' : 'other';
    if (!floor && p.name?.startsWith('interior:')) floor = true;
  }
  return floor ? 'away' : 'other';
}

export function left(o: Node) {
  const at = place(o);
  if (at !== 'other') {
    onFloor.add(o);
    if (at === 'shown') shown.add(o);
    return at === 'away';
  }
  if (!onFloor.has(o)) return false;
  for (let p: Node | null = o; p; p = p.parent) if (p.isScene) return false;
  return true;
}

export function noteDraw(o: Node) {
  if (!shown.has(o)) left(o);
}

export function noteDraws(s: Store) {
  if (!s.drawn.size) return;
  let list = seen.get(s);
  if (!list) seen.set(s, (list = []));
  for (const o of [...s.drawn.keys()]) {
    if (left(o) && (s.now > 0 || shown.has(o))) s.drawn.delete(o);
    const i = list.findIndex((r) => r.deref() === o);
    if (i >= 0) list.splice(i, 1);
    list.push(new WeakRef(o));
  }
  list = list.filter((r) => r.deref());
  while (list.length > MOST) {
    const i = list.findIndex((r) => left(r.deref()!));
    const k = i >= 0 ? i : list.findIndex((r) => onFloor.has(r.deref()!));
    list.splice(k >= 0 ? k : 0, 1);
  }
  seen.set(s, list);
}

export function abandoned(s: Store) {
  if (s.holds.size) return false;
  const list = seen.get(s);
  if (!list) return false;
  for (const r of list) { const o = r.deref(); if (o && !left(o)) return false; }
  for (const o of s.drawn.keys()) if (!left(o)) return false;
  return true;
}

export function holdLevel(s: Store, want: number, min: number) {
  const most = Math.max(s.now, s.floor || min);
  if (want <= most || !abandoned(s)) return want;
  surfStats.held++;
  return most;
}

export const idle = (s: Store) => s.now > 0 && abandoned(s);

export function unwanted(s: Store, n: number) {
  if (s.target <= s.floor || s.target === s.now || (s.now > 0 && abandoned(s))) { surfStats.skipped++; return true; }
  if (s.target === n || !s.now || moved.has(s)) return false;
  moved.add(s);
  surfStats.skipped++;
  return true;
}

export function discard(s: Store) {
  moved.delete(s);
  if (s.now > 0 && abandoned(s)) { surfStats.dropped++; return true; }
  return false;
}
