import type { Item } from '../furnish.ts';
import type { Plan, PRoom } from '../plan.ts';
import { leavesAmong, type Leaf } from './doors-leaves.ts';

const key = (i: Item) => `${i.kind}|${i.x.toFixed(2)}|${i.z.toFixed(2)}|${i.w.toFixed(2)}|${i.d.toFixed(2)}`;
const within = (i: Item, x: number, z: number, pad: number) => {
  const dx = x - i.x, dz = z - i.z, co = Math.cos(i.yaw), si = Math.sin(i.yaw);
  return Math.abs(dx * co - dz * si) < i.w / 2 + pad && Math.abs(dx * si + dz * co) < i.d / 2 + pad;
};
const blocks = (i: Item, l: Leaf) => i.y < l.h && i.y < 2.2 && i.h > 0.1 && [0.05, 0.25, 0.5, 0.75, 1].some((k) => within(i, l.a[0] + (l.b[0] - l.a[0]) * k, l.a[1] + (l.b[1] - l.a[1]) * k, 0.12));
const NEEDED = /^(desk|bed|toilet|sink|toilet_stall|stall|urinal|shower|tub|bathtub|stove|range|counter|washer|dryer|fridge|table|sofa|piano|chair|office_chair|workbench)$/;

export function spareLeaves(plan: Plan, r: PRoom, was: Item[], now: Item[]): Item[] {
  let out = now, old: Set<string> | undefined;
  for (const d of r.doors) {
    if (d.a !== r.i || d.kind !== 'door') continue;
    const had = leavesAmong(plan, d, was);
    if (!had.length || leavesAmong(plan, d, out).length) continue;
    old ??= new Set(was.map(key));
    const gone = new Set(out.filter((i) => !old!.has(key(i)) && had.some((l) => blocks(i, l))));
    if (!gone.size || [...gone].some((i) => NEEDED.test(i.kind) || i.seat)) continue;
    const fresh = now.filter((i) => !old!.has(key(i))).length;
    if (now.length - out.length + gone.size > Math.max(1, fresh / 3) || fresh < 3) continue;
    for (const h of [...gone]) if (h.y < 0.3) for (const i of out) if (i !== h && !i.solid && i.y > 0.2 && i.y < h.y + h.h + 0.3 && within(h, i.x, i.z, 0)) gone.add(i);
    const left = out.filter((i) => !gone.has(i));
    if (leavesAmong(plan, d, left).length) out = left;
  }
  return out;
}
