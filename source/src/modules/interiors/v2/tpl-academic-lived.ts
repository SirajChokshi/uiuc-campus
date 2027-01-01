import { itemRect, type Item } from '../furnish.ts';
import { inset, overlaps, type Rect } from '../geom.ts';
import type { Bit, Fit } from './tpl-academic-fit.ts';
import type { Slot } from './tpl-academic-stock.ts';

export type Habit = 'study' | 'home' | 'quiet' | 'law' | 'cafe' | 'games';

const THINGS: Record<Habit, Slot[]> = {
  study: ['laptop', 'textbook', 'papers', 'phones', 'textbook', 'laptop', 'takeaway'],
  home: ['laptop', 'textbook', 'phones', 'takeaway', 'papers', 'laptop', 'textbook'],
  quiet: ['textbook', 'papers', 'textbook', 'laptop'],
  law: ['papers', 'textbook', 'laptop', 'textbook', 'papers'],
  games: ['games', 'laptop', 'games', 'textbook'],
  cafe: ['latte', 'laptop', 'takeaway', 'textbook'],
};
const TABLES = /^(table|round_table|cafe_table|conference_table|reading_table)$/;

const dir = (yaw: number): [number, number] => [-Math.sin(yaw), -Math.cos(yaw)];
const inside = (q: Rect, o: Rect) => q.x0 >= o.x0 && q.x1 <= o.x1 && q.z0 >= o.z0 && q.z1 <= o.z1;

export function liveIn(a: Fit, habit: Habit) {
  const tables = a.items.filter((i) => TABLES.test(i.kind) && i.y < 0.1 && i.w >= 0.7);
  if (!tables.length) return;
  const seats = a.items.filter((i) => i.seat && !i.solid && i.kind === 'chair');
  const used = new Set(a.npcs.map((n) => `${n.x},${n.z}`));
  const tops = a.items.filter((i) => i.y > 0.3 && i.y < 1.2).map((i) => inset(itemRect(i), -0.03));
  const list = THINGS[habit], most = Math.round(Math.min(40, 6 + a.r.area / 6) * a.share);
  let n = 0, k = a.tint;
  const lay = (b: Bit, x: number, z: number, y: number, yaw: number, on: Rect) => {
    const it: Item = { kind: b.kind, src: b.src, x, z, y, yaw, w: b.w, h: b.h, d: b.d, solid: false, tint: a.tint, room: a.r.i, model: b.model };
    const q = itemRect(it);
    if (!inside(q, on) || tops.some((o) => overlaps(o, q))) return false;
    tops.push(inset(q, -0.03)); a.items.push(it); n++;
    return true;
  };
  seats.sort((p, q) => Number(used.has(`${q.x},${q.z}`)) - Number(used.has(`${p.x},${p.z}`)));
  for (const s of seats) {
    if (n >= most) break;
    const [fx, fz] = dir(s.yaw);
    const t = tables.find((t) => { const q = itemRect(t), x = s.x + fx * (s.d / 2 + 0.15), z = s.z + fz * (s.d / 2 + 0.15); return x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1; });
    if (!t || (!used.has(`${s.x},${s.z}`) && a.R() > 0.55)) continue;
    const round = t.kind === 'round_table' || /group_study_a/.test(t.src ?? '');
    const on = inset(itemRect(t), round ? 0.1 : 0.04);
    const b = a.m(list[k++ % list.length]), reach = s.d / 2 + b.d / 2 + (round ? 0.1 : 0.02), y = t.h > 0.9 ? 0.76 : t.h;
    if (t.kind === 'cafe_table') continue;
    lay(b, s.x + fx * reach, s.z + fz * reach, y, s.yaw + Math.PI, on);
  }
}
