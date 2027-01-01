
import type { XZ } from '../../../core/data.ts';
import type { Part } from '../../indoorlife/casting.ts';
import { beside, dist, yawTo } from '../../indoorlife/grid.ts';
import type { Hall, Place, Seat as AnySeat } from '../../indoorlife/rooms.ts';
import type { SurveyItem } from '../api.ts';

type Seat = AnySeat & { on?: string };

const DINES = /^(dining|dining_room|cafe|restaurant|bar)$/;
const TABLE = /^(table|cafe_table|high_table|round_table|conference_table|reading_table|bar_counter|counter|serving_counter|coffee_table)$/;
const SERVED = /^(bar_counter|counter|serving_counter)$/;
const SOFT = /^(sofa|armchair)$/;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (a: number, m: number) => Math.max(-m, Math.min(m, a));

function local(it: SurveyItem, at: XZ): XZ {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw), dx = at[0] - it.at[0], dz = at[1] - it.at[1];
  return [-dx * s - dz * c, dx * c - dz * s];
}
function edge(it: SurveyItem, at: XZ): XZ {
  const [f, r] = local(it, at);
  return beside(it.at, it.yaw, clamp(f, it.size[2] / 2), clamp(r, it.size[0] / 2));
}

interface Spot { s: Seat; yaw: number; table?: object; bar: boolean; good: boolean; walled: boolean }
const known = new WeakMap<Seat, Spot>();

function about(hall: Hall, s: Seat): Spot {
  let o = known.get(s);
  if (o) return o;
  const near = hall.around(s.at, 1.4);
  const own = near.filter((i) => (i.seat || i.seats?.length) && dist(edge(i, s.at), s.at) < 0.1).sort((a, b) => dist(a.at, s.at) - dist(b.at, s.at))[0];
  const on = s.on ?? own?.kind ?? '';
  let t: SurveyItem | undefined, far = SOFT.test(on) ? 1.4 : 0.9;
  for (const i of near) {
    if (i === own || i.seat || i.y > 0.5 || !(TABLE.test(i.kind) || (i.kind === 'custom' && /table|sushi_bar/.test(i.src ?? '')))) continue;
    const e = edge(i, s.at), d = dist(e, s.at);
    if (d >= far) continue;
    const aim = d > 0.1 ? e : i.at;
    if (on !== 'stool' && Math.abs(wrap(yawTo(s.at, aim) - s.yaw)) > 1.1) continue;
    t = i; far = d;
  }
  let yaw = s.yaw;
  if (t && on === 'stool') {
    const [f, r] = local(t, s.at);
    yaw = Math.max(t.size[0], t.size[2]) <= 1.5 ? yawTo(s.at, t.at) : Math.abs(f) - t.size[2] / 2 >= Math.abs(r) - t.size[0] / 2 ? (f > 0 ? t.yaw + Math.PI : t.yaw) : yawTo(s.at, edge(t, s.at));
  }
  const booth = on === 'booth' && own && own.size[2] >= 1.2;
  const table = t ?? (booth ? own : undefined);
  o = { s, yaw, table, bar: !!t && SERVED.test(t.kind), good: !!table || (SOFT.test(on) && hall.W.sight(s.at, beside(s.at, yaw, 1.5))), walled: !hall.W.sight(s.at, beside(s.at, yaw, 1.6)) };
  known.set(s, o);
  return o;
}

export function dines(p: Place, seats: Seat[]) {
  const u = p.use as { as?: string; floor?: boolean; crew?: boolean } | null;
  return !!u && !u.floor && !u.crew && DINES.test(u.as ?? p.info.kind) && seats.some((s) => !s.cramped);
}

export function dine(hall: Hall, p: Place, parts: Part[], seats: Seat[]): Part[] {
  const up = (q: Part) => (q.role === 'idle' || q.role === 'roam' || q.role === 'chat') && !(q as { fixed?: boolean }).fixed;
  if (!parts.some(up)) return parts;
  const kind = (p.use as { as?: string }).as ?? p.info.kind;
  const open = seats.filter((s) => !s.cramped && !s.taken).map((s) => about(hall, s));
  const sat = parts.filter((q) => q.seat).map((q) => about(hall, q.seat!));
  const alone = (o: Spot) => !sat.some((m) => m !== o && dist(m.s.at, o.s.at) < 2.2);
  const out: Part[] = [];
  for (const q of parts) {
    if (!up(q)) { out.push(q); continue; }
    if (q.station) q.station.taken = false;
    const from = q.group?.at ?? q.at;
    let best: Spot | undefined, top = -Infinity;
    for (const o of open) {
      if (o.s.taken) continue;
      let v = (o.good ? 4 : 0) - (o.walled && !o.bar ? 2 : 0) - dist(o.s.at, from) * 0.25 + (o.bar ? (kind === 'bar' ? 0.5 : -0.5) : 0);
      if (hall.survey.ways.some((w) => dist(w.land, o.s.at) < 2.5)) v -= 3;
      for (const m of sat) {
        const d = dist(m.s.at, o.s.at);
        if (d > 2.4) continue;
        if (d < 0.55) v -= 3;
        else if (o.table && m.table === o.table) v += alone(m) ? 3 - Math.cos(m.yaw - o.yaw) * 0.5 : -0.5;
      }
      if (v > top) { top = v; best = o; }
    }
    if (!best) continue;
    best.s.taken = true; sat.push(best);
    out.push({ role: 'seat', at: best.s.at, yaw: best.yaw, lift: best.s.lift, look: { ...q.look, backpack: false }, anim: 'sit', acts: ['sit'], pace: q.pace, seat: best.s });
  }
  return out;
}
