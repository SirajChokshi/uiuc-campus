import { makeRng } from '../../../core/load.ts';
import type { Ctx } from '../../../core/types.ts';
import { pressed } from '../entry-struggle/haste.ts';
import type { Car } from '../vehicle.ts';
import type { Plan, Style, Temper } from './api.ts';

interface Memory { rng: () => number; last: Temper | null; fled: Style | null; fought: number }
const memories = new WeakMap<object, Memory>();

const ODDS: Record<Temper, number> = { timid: 0.3, wary: 0.42, bold: 0.38 };
const GRIP: Record<Temper, readonly [number, number]> = { timid: [0, 0], wary: [0.55, 0.85], bold: [1.1, 1.4] };
const TEMPERS: readonly Temper[] = ['timid', 'wary', 'bold'];

function memory(ctx: Ctx) {
  let m = memories.get(ctx);
  if (!m) memories.set(ctx, (m = { rng: ctx.rng?.('carin-temper') ?? makeRng(1, 'carin-temper'), last: null, fled: null, fought: 0 }));
  return m;
}

function pick(m: Memory, v: Car, angry: boolean): Temper {
  if (!m.last) return angry ? 'bold' : 'wary';
  const nerve = v.kind === 'sports' || v.kind === 'pickup' ? 1.5 : 1;
  const odds = TEMPERS.map((t) => {
    if (t === m.last) return 0;
    if (t === 'timid') return ODDS.timid * (m.fought >= 3 ? 3 : 1) * (angry ? 0.8 : 1.3);
    if (t === 'bold') return ODDS.bold * nerve * (angry ? 1.3 : 0.8);
    return ODDS.wary;
  });
  let r = m.rng() * (odds[0] + odds[1] + odds[2]);
  for (let i = 0; i < 3; i++) if (odds[i] > 0 && (r -= odds[i]) < 0) return TEMPERS[i];
  return m.last === 'wary' ? 'bold' : 'wary';
}

function farDoor(v: Car) {
  const seats = v.cabin?.seats, home = seats?.[0];
  if (!seats || !home) return false;
  const q = seats.find((s, i) => i > 0 && !s.rear && !s.yaw && s.at.x * home.at.x < 0 && Math.abs(s.at.x) > 0.2);
  const l = q && v.doors?.of(q.at);
  return !!l && !l.plan.slide;
}

function flight(m: Memory, v: Car): Style {
  const r = m.rng();
  let s: Style = r < 0.5 ? 'yield' : r < 0.88 ? 'scramble' : 'haul';
  if (s === m.fled) s = s === 'yield' ? 'scramble' : 'yield';
  if (s === 'scramble' && !farDoor(v)) s = 'yield';
  return (m.fled = s);
}

export function planFor(ctx: Ctx, v: Car, angry: boolean, across: boolean, known?: Temper): Plan {
  const m = memory(ctx), first = !m.last, temper = (m.last = known ?? pick(m, v, angry));
  const [lo, hi] = GRIP[temper];
  const style: Style = across ? 'pushed' : temper === 'timid' ? flight(m, v) : 'haul';
  const struggle = hi > 0 && !pressed(ctx, v, true) ? Math.round((lo + (hi - lo) * m.rng()) * 100) / 100 : 0;
  if (!known) m.fought = temper === 'timid' ? 0 : m.fought + 1;
  return { temper, style, struggle, angry: temper === 'bold' || (temper === 'wary' && (first ? angry : m.rng() < 0.5)) };
}
