import type { Fleet, LiveBus } from '../fleet.ts';
import { timeAt } from '../network.ts';
import { pose } from '../path.ts';
import type { Arrival, Sim } from '../sim.ts';

const NEAR = [30, 40, 50, 65];
const q = pose();

export function bringIn(sim: Sim, fleet: Fleet, a: Arrival): LiveBus | null {
  const { pattern: p, i } = a, c = p.calls[i], path = p.path;
  const most = path.loop ? path.length / 2 : c.s;
  for (let d = 0; d <= Math.min(most, 50); d += 25) { path.at(path.wrap(c.s - d), q); fleet.evict(q.x, q.z, 22); }
  for (const d of NEAR) {
    if (d > most && d !== NEAR[0]) break;
    const s = path.wrap(c.s - Math.min(d, most));
    const old = !a.trip.extra && !a.trip.live ? a.trip : null;
    const long = !!old?.long && fleet.canAppear(p, s, true);
    if (!long && !fleet.canAppear(p, s, false)) continue;
    let k = p.calls.findIndex((o) => o.s >= s);
    if (k < 0) k = p.calls.length;
    const t = Math.min(timeAt(p, s, k), p.duration - 0.01);
    const tr = old ?? sim.addExtra(p, t);
    Object.assign(tr, { s, t, i: k % p.calls.length, dwelling: false, delay: 0, holdUntil: 0, long });
    const b = fleet.spawn(tr, true);
    if (!b) { if (tr.extra) sim.removeExtra(tr); return null; }
    b.v = Math.min(b.v, Math.sqrt(2.4 * Math.max(0, b.toCall(i))));
    b.pinned = true;
    return b;
  }
  return null;
}
