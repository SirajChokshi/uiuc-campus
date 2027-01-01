import { ridersMayBeHurt } from '../../peaceful-cabby/index.ts';
import { shield, shieldPerson } from '../../peaceful-cabby/safe.ts';
import { calmRider, isRide } from '../../peaceful-cabby/taxi.ts';
import type { XZ } from '../../../../core/data.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Character } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { rideFrom } from '../../bugseat/fare.ts';
import type { Contract } from '../../missions/gigs.ts';
import type { Contact, Job } from '../../missions/jobs.ts';
import { Approach } from '../../njobs/handover.ts';
import type { Plan, Step } from '../../plan.ts';
import type { Director } from '../../session.ts';
import type { Person, Role } from '../api.ts';
import { ahead } from '../cast/gender.ts';
import { enrolled, enrol, forget, goHome, held, letGo, roster, safe } from './enrol.ts';

export interface StandIn { ch: Character; handBack(at: V3, yaw: number): void }
interface Guest { a: Actor; home: XZ; mood: string; route?: XZ[]; pause: number; go?: Approach; jog?: { next?: number } }
interface Gone { a: Actor; t: number; gone: boolean; hold: number; done?: boolean }
interface Crowd { job?: Job; plan?: Plan; step?: Step; who?: Guest; deal?: Contract; leaving: Gone[] }

export function gigPerson(owner: object, d: Director, a: Actor, c: Contact, stand?: StandIn): Actor {
  const r = roster(d.ctx);
  if ((owner as Crowd).job?.cab) { shield(a); calmRider(a); }
  if (!r) return a;
  safe(() => {
    const o = owner as Crowd, job = o.job, s = o.step;
    if (!job || !s || job.people.get(s) !== c) { if (job?.cab) shieldPerson(r.real.find(stand ? stand.ch : a) as Person | null); return; }
    const deal = (job.cab ? rideFrom(job, o.plan, s) : o.deal ?? job.deals.get(s));
    const mine = () => (o.who?.a === a ? o.who : undefined);
    const p = enrol(d.ctx, stand ? stand.ch : a, {
      role: !job.cab && !deal ? 'host' : 'client',
      name: deal?.who ?? (job.cab ? s.done?.[0] : undefined),
      look: ahead(stand?.ch.appearance ?? c.appearance, deal?.who ?? (job.cab ? s.done?.[0] : undefined), !job.cab && !deal ? 'host' : 'client'),
      touchable: () => { if (job.cab && !ridersMayBeHurt()) return false; const m = mine()?.mood; return m !== 'board' && m !== 'ride' && !a.vehicle; },
      resume: (at, yaw) => {
        stand?.handBack(at, yaw);
        const w = mine();
        if (w) {
          w.pause = 0.5;
          if (w.jog) w.jog.next = 0;
          if (w.mood === 'meet') w.go = new Approach(a);
          else if (!w.route && !job?.cab) goHome(a, w.home, c.anim);
          else if (!w.route) a.play(c.anim);
          return;
        }
        const l = o.leaving.find((q) => q.a === a);
        if (l?.gone && !l.done && a.state !== 'walk') { l.done = true; l.hold = l.t + 1; }
      },
    });
    if (job.cab) shieldPerson(p);
    if (stand) { standIns.set(a, stand); if (p) r.real.link?.(p, a); }
    owners.set(a, d);
  });
  return a;
}
const standIns = new WeakMap<Actor, StandIn>(), owners = new WeakMap<Actor, Director>();
const key = (a: Actor) => standIns.get(a)?.ch ?? a;

export function gigHeld(a: Actor, mood?: string) {
  if (!held(key(a))) return false;
  if (mood === 'board' || mood === 'ride') { letGo(owners.get(a)?.ctx, key(a)); return false; }
  return true;
}
export const dropStandIn = (ch: Character) => forget(ch);

export function walkOnPerson(d: Director, a: Actor | null, look: Contact['appearance'], waits = true): Actor | null {
  if (!a) return a;
  const buddy = waits && roster(d.ctx)?.real.activity()?.kind === 'dash';
  const p = enrol(d.ctx, a, { role: buddy ? 'ally' : 'extra', name: buddy ? 'Study buddy' : undefined, look: ahead(look, buddy ? 'Study buddy' : undefined, buddy ? 'ally' : 'extra') });
  if (p) owners.set(a, d);
  const now = roster(d.ctx)?.real.activity();
  if (now && isRide(now)) { shield(a); shieldPerson(p); calmRider(a); }
  return a;
}
export function recast(a: Actor | null | undefined, role: Role, name?: string) {
  const d = a && owners.get(a);
  if (d && enrolled(a)?.alive) d.ctx.services.real?.person(a!, { role, ...(name ? { name } : {}) });
}

interface Rival { a: Actor; next: number; still: number; tries: number; ended: boolean }
export function rivalPerson(r: Rival, name: string) {
  recast(r.a, 'foe', name);
}
export function rivalHeld(r: Rival) {
  if (!held(r.a)) return false;
  r.tries = 0; r.still = 0; r.next = -1;
  return true;
}
