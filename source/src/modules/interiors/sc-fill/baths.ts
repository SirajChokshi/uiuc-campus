
import type { XZ } from '../../../core/data.ts';
import { onSettled } from '../fix/essentials-seen.ts';
import { anchors, itemRect, stamp, type Item } from '../furnish.ts';
import { clearApproaches } from '../gen/ease-clear.ts';
import { inRect, rCenter, rd, rw } from '../geom.ts';
import type { Plan } from '../plan.ts';

const SMALL = 10;
const FIXTURE = /^(toilet|stall|sink|vanity|shower|bathtub)$/;

const laidIn = new WeakMap<Plan, Map<number, Item[]>>();

export function noteBaths(P: Plan, items: Item[]) {
  const m = new Map<number, Item[]>();
  for (const r of P.rooms) if (r.reached && (r.kind === 'bathroom' || r.kind === 'restroom') && r.area < SMALL && r.doors.filter((d) => d.kind !== 'window').length === 1) m.set(r.i, []);
  if (!m.size) return;
  for (const it of items) m.get(it.room)?.push(it);
  laidIn.set(P, m);
}

function mend(P: Plan, keep: XZ[]) {
  const m = laidIn.get(P);
  if (!m) return;
  try {
    const relay = () => { for (let k = 0; k < P.block.length; k++) if (P.block[k] === 2) P.block[k] = 0; stamp(P); return P.flood(P.starts()); };
    for (const [i, was] of m) {
      const here = P.items.filter((it) => it.room === i), has = (it: Item) => here.some((q) => q === it || (q.kind === it.kind && (FIXTURE.test(it.kind) || Math.hypot(q.x - it.x, q.z - it.z) < 0.3)));
      const lost = was.filter((it) => FIXTURE.test(it.kind) && !has(it));
      if (!lost.length || keep.some((q) => P.roomAt(q[0], q[1]) === i)) continue;
      const r = P.rooms[i], tops = lost.map(itemRect);
      const back = clearApproaches(P, was.filter((it) => !has(it) && (lost.includes(it) || (!it.solid && it.y > 0.2 && tops.some((t) => inRect(t, it.x, it.z))))));
      if (!back.some((it) => FIXTURE.test(it.kind))) continue;
      const before = P.items, reach = P.reach, ways = anchors(P, r, keep).map((q) => P.grid.idx(q[0], q[1]));
      P.items = [...before, ...back];
      const got = relay();
      let ok = ways.every((k) => !reach[k] || got[k]);
      for (let k = 0; ok && k < got.length; k++) if (reach[k] && !got[k] && P.cellRoom[k] !== i) ok = false;
      if (!ok) { P.items = before; relay(); continue; }
      P.reach = got;
      const c = rCenter(r.inner);
      r.spot = P.spotNear(c[0], c[1], i, Math.max(rw(r.box), rd(r.box))) ?? r.spot;
    }
  } catch (err) { console.warn('[interiors] fill baths', err); }
}
onSettled(10, mend);
