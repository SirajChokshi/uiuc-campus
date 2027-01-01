
import type { Entrance, XZ } from '../../../core/data.ts';
import type { Exit, Plan } from '../plan.ts';

const NEAR = 1;
const TOWARD = 0.4;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function prompt(e: Exit): { at: XZ; r: number } {
  const d = Math.min(1, gap(e.spot, e.door.at)), at: XZ = [e.door.at[0] + e.door.n[0] * d, e.door.at[1] + e.door.n[1] * d];
  return { at, r: Math.max(2.3, gap(e.spot, at) + 0.5, gap(e.spot, e.door.at)) };
}
function offers(e: Exit, p: XZ) {
  const { at, r } = prompt(e);
  return gap(at, p) <= r || (!!e.land && gap([e.land[0] - e.door.n[0], e.land[1] - e.door.n[1]], p) <= 1.8);
}

interface Stay { R: unknown; plan: Plan; ways: readonly { exit?: Exit }[] }
type Namer = { shopOut?(r: never, P: Plan, x: Exit): string | undefined };
interface Back { used: Exit; land: XZ; beside: Set<Exit> }
const backs = new WeakMap<Stay, Back>();

export function noteWayBack(host: object, l: Stay, used: Exit | undefined, door: Entrance | undefined) {
  if (!used || !door || gap(used.out.at, door.at) > 0.01) return;
  const street = (x: Exit) => !l.ways.some((w) => w.exit === x);
  if (!street(used)) return;
  const named = (x: Exit) => (host as Namer).shopOut?.(l.R as never, l.plan, x);
  const land = used.land ?? used.spot;
  const beside = new Set(l.plan.exits.filter((x) => x !== used && gap(x.out.at, door.at) > 0.01 && street(x) && offers(x, land) && named(x) === named(used)));
  if (beside.size) backs.set(l, { used, land, beside });
}

export function followWayBack(l: Stay, here: { x: number; z: number }) {
  const b = backs.get(l);
  if (!b) return;
  const q = l.plan.frame.toLocal(here.x, here.z);
  if (gap(b.land, q) > NEAR) { backs.delete(l); return; }
  for (const x of b.beside) if (gap(b.land, x.door.at) - gap(q, x.door.at) > TOWARD) { backs.delete(l); return; }
}

export function wayBack(l: Stay, via: Exit | undefined, here: { x: number; z: number }): Exit | undefined {
  followWayBack(l, here);
  const b = via && backs.get(l);
  return b && b.beside.has(via!) ? b.used : via;
}
