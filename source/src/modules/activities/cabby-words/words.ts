import { fillPronouns, genderOf, restorePersona, roleGender, savedGender } from '../../characters/api.ts';
import { isTeam, RIDER, roleAt } from '../cabby-core/gender.ts';
import type { Contract } from '../missions/gigs.ts';
import { DISPATCH } from '../missions/gigs/lines.ts';
import type { Job } from '../missions/jobs.ts';
import { calmTaxi, calmDeals, knowRider, taxiLine } from '../peaceful-cabby/taxi.ts';
import type { Plan, Step } from '../plan.ts';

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

const outsider = (a: { outfit?: string; occupation?: string }) => a.outfit === 'staff' || a.occupation === 'visitor' || a.occupation === 'fan';

function matchRiders(p: Plan, job: Job) {
  const said = (l: Line | undefined, was: string, now: string): Line | undefined => (l && l[0] === was ? [now, l[1]] : l);
  for (const [down, c] of job.deals) {
    if (!c.who) continue;
    let up: Step | undefined;
    for (let i = p.steps.indexOf(down); i >= 0 && !up; i--) {
      const s = p.steps[i];
      if (s !== down && job.deals.has(s)) break;
      if (job.people?.get(s) || s.npc) up = s;
    }
    const npc = up && (job.people?.get(up) ?? up.npc), a = npc?.appearance ?? {};
    const ends = [roleAt(up?.site?.name), roleAt(down.site?.name)].filter((k) => roleGender(k) && (isTeam(k) ? a.outfit === 'athlete' : !outsider(a)));
    const role = a.role || ends[0] || a.occupation || RIDER;
    const was = c.who, who = restorePersona({ gender: a.gender, role, name: was, seed: a.seed }, genderOf(a) ?? savedGender(a.identity));
    c.who = who.name;
    knowRider(c, who.gender);
    if (c.hint) c.hint = fillPronouns(c.hint, who.gender);
    if (up && npc) {
      const next = { ...npc, appearance: { ...a, gender: who.gender, role } };
      if (job.people?.has(up)) job.people.set(up, next);
      if (up.npc) up.npc = next;
    }
    for (const s of up && up !== down ? [up, down] : [down]) {
      if (s.intro) s.intro = said(s.intro, was, who.name);
      if (s.done) s.done = said(s.done, was, who.name);
      if (was !== who.name) s.text = s.text.split(was).join(who.name);
    }
  }
  for (const s of p.steps) {
    const a = s.npc?.appearance;
    if (s.npc && a && (!a.gender || !a.role)) {
      const role = a.role || a.occupation || RIDER;
      s.npc = { ...s.npc, appearance: { ...a, gender: restorePersona({ gender: a.gender, role, seed: a.seed ?? 0 }, genderOf(a) ?? savedGender(a.identity)).gender, role } };
    }
  }
}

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
  matchRiders(p, job);
  calmTaxi(p);
  calmDeals(job.deals.values());
}
