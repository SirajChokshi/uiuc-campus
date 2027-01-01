import { peaceful } from '../../../core/peaceful.ts';
import type { Gender } from '../../characters/api.ts';
import { aboutRider } from '../cabby-core/gender.ts';
import type { Contract } from '../missions/gigs.ts';
import type { Plan } from '../plan.ts';
import { allowed, calm, calmMood, friendly, knowPlaces, missionAllowed, sayable } from './index.ts';

interface Job { id: string; kind: string; name: string; description?: string; pack?: boolean; themed?: boolean }

export const isRide = (a: { id: string; kind: string }) => a.kind === 'taxi' || /(^|[-_:])(taxi|cabby|cabs?)([-_:]|$)/i.test(a.id);

const hosts = new WeakSet<object>();
export const taxiAllowed = (a: Job) => !peaceful() || hosts.has(a) || !isRide(a) || (sayable(a.id.replace(/[-_:.]/g, ' ')) && sayable(a.name) && sayable(a.description));

export function cabbyJobs<T extends Job>(ctx: Parameters<typeof missionAllowed>[0], all: T[]): T[] {
  if (!peaceful() || !all.length) return all;
  const ok = all.filter((a) => taxiAllowed(a) && missionAllowed(ctx, a));
  if (ok.length) return ok;
  const host = all.find((a) => missionAllowed(ctx, { id: a.id, kind: a.kind, name: 'Cabby', description: '' })) ?? all[0];
  hosts.add(host);
  return [host];
}

const line = (l: [string, string] | undefined): [string, string] | undefined => (l && !allowed(l[1]) ? [l[0], friendly(l[1])] : l);

export function calmTaxi<T extends Plan | null>(p: T, scripted = false): T {
  if (!p || !peaceful()) return p;
  knowPlaces(...p.steps.map((s) => s.site?.name));
  if (scripted) { if (p.script) p.script.police = false; return p; }
  if (p.finale) p.finale = line(p.finale);
  for (const s of p.steps) {
    s.text = calm(s.text, s.site ? `Drive to ${s.site.name}` : 'Drive to the stop');
    if (s.intro) s.intro = line(s.intro);
    if (s.done) s.done = line(s.done);
    if (s.act) s.act = calm(s.act, 'Continue');
  }
  return p;
}

const genders = new WeakMap<Contract, Gender>();
export const knowRider = (c: Contract, g: Gender) => { genders.set(c, g); };

export function calmDeals(deals: Iterable<Contract>) {
  if (!peaceful()) return;
  for (const c of deals) {
    c.tag = calm(c.tag, 'Easygoing');
    c.praise = calm(c.praise, 'That was great. Thank you!');
    c.okay = calm(c.okay, 'Thanks for the ride!');
    c.grumble = calm(c.grumble, 'Made it. Have a good one.');
    if (c.ouch) c.ouch = calm(c.ouch, 'Whoa! Everything okay up there?');
    if (c.late) c.late = calm(c.late, 'Are we taking the scenic route?');
    if (c.slow) c.slow = calm(c.slow, 'You can go a bit faster. I trust you.');
    if (c.hint) c.hint = calm(c.hint, aboutRider('Easygoing rider. Just get {him} there', { name: c.who, gender: genders.get(c), seed: 0 }));
    if (c.chat) c.chat = friendly(c.chat);
    if (c.favor) { c.favor.text = calm(c.favor.text, 'Could we stop for a coffee on the way?'); c.favor.thanks = calm(c.favor.thanks, 'Perfect. Thank you!'); }
    if (c.soul?.rider) c.soul.rider = calmMood(c.soul.rider);
    if (c.soul) delete c.soul.jog;
    const t = c.soul?.tale;
    if (!t || !c.soul) continue;
    c.soul.tale = {
      ...t, hello: friendly(t.hello), chat: [friendly(t.chat[0]), friendly(t.chat[1])],
      bye: t.bye.map((b) => calm(b, 'Thanks for the ride!')) as typeof t.bye,
      ...(t.ouch ? { ouch: calm(t.ouch, 'Whoa! Everything okay up there?') } : {}),
      ...(t.slow ? { slow: calm(t.slow, 'You can go a bit faster. I trust you.') } : {}),
      ...(t.favor ? { favor: [calm(t.favor[0], 'Could we stop for a coffee on the way?'), calm(t.favor[1], 'Perfect. Thank you!')] as [string, string] } : {}),
    };
  }
}

export const taxiLine = (text: string) => friendly(text);

const spoken = new WeakSet<object>();
export function calmRider(a: { say?(text: string, ...rest: never[]): unknown } | null | undefined) {
  if (!a?.say || !peaceful() || spoken.has(a)) return;
  spoken.add(a);
  const say = a.say;
  a.say = (text, ...rest) => say.call(a, friendly(text), ...rest);
}
