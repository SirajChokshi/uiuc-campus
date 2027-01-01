import type { Contract } from '../missions/gigs.ts';
import { DISPATCH } from '../missions/gigs/lines.ts';
import type { Job } from '../missions/jobs.ts';
import { calmTaxi, calmDeals, taxiLine } from '../peaceful-cabby/taxi.ts';
import type { Plan } from '../plan.ts';

type Line = [string, string];

export const CABBY = 'Cabby';

const OLD = /\b(cabs?|taxis?|dispatch)\b/i;
const NEW: Record<string, string> = { cab: 'car', cabs: 'cars', taxi: 'ride', taxis: 'rides', dispatch: CABBY };

export function reword(text: string): string {
  if (!text || !OLD.test(text)) return text;
  return text.replace(/\b(take|book|booked|need|needs|call|called) a (cab|taxi)\b/gi, '$1 a ride')
    .replace(/\b(cabs?|taxis?|dispatch)\b/gi, (w) => {
      const to = NEW[w.toLowerCase()];
      return w === w.toUpperCase() ? to.toUpperCase() : w[0] === w[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to;
    });
}

export const spoken = (kind: string | undefined, who: string, text: string): Line =>
  (kind === 'taxi' ? [who === DISPATCH ? CABBY : who, taxiLine(reword(text))] : [who, text]);

const line = (l: Line | undefined): Line | undefined => (l && spoken('taxi', l[0], l[1]));

function rewordAll<T extends object>(o: T, keys: readonly (keyof T)[]) {
  for (const k of keys) { const v = o[k]; if (typeof v === 'string') (o as Record<keyof T, unknown>)[k] = reword(v); }
}

const SAID = ['praise', 'okay', 'grumble', 'ouch', 'late', 'slow', 'hint', 'chat'] as const satisfies readonly (keyof Contract)[];

const GOLD_PAINT = '#c9a227';

export function rewordShift(p: Plan, job: Job) {
  if (p.vehicle?.color === GOLD_PAINT) { p.vehicle = { ...p.vehicle }; delete p.vehicle.color; }
  if (p.finale) p.finale = line(p.finale);
  for (const s of p.steps) {
    if (s.intro) s.intro = line(s.intro);
    if (s.done) s.done = line(s.done);
  }
  for (const c of job.deals.values()) {
    rewordAll(c, SAID);
    if (c.favor) rewordAll(c.favor, ['text', 'thanks']);
    const t = c.soul?.tale;
    if (!t) continue;
    rewordAll(t, ['hello', 'ouch', 'slow']);
    for (const l of [t.chat, t.bye, t.favor] as (string[] | undefined)[]) l?.forEach((v, i) => { l[i] = reword(v); });
  }
  calmTaxi(p);
  calmDeals(job.deals.values());
}
