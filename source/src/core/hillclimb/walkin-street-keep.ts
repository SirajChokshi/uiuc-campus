
import type { Keeping } from './walkin-street-budget.ts';

type Any = any;

let before: WeakSet<object> | null = null;
let kept = new WeakSet<object>();
let room: Keeping | null = null;

export function keptForReturn(ro: object) {
  if (before === null || room === null || room.over) return false;
  if (kept.has(ro)) return true;
  if (!before.has(ro) || !room.object()) return false;
  kept.add(ro);
  return true;
}

export function keepDrawn(renderer: unknown, k: Keeping) {
  const all = (renderer as Any)?._objects?._renderObjects;
  if (!(all instanceof Set) || k.most.objects <= 0) return;
  const set = (before = new WeakSet<object>());
  for (const ro of all) set.add(ro);
  kept = new WeakSet(); room = k;
  k.hold(() => { if (before === set) { before = null; room = null; kept = new WeakSet(); } });
}
