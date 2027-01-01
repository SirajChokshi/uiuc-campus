import type { Appearance, CharactersService } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { driverOf, personOf, seatDriver, type Person } from '../../vehicles/occupant.ts';
import { jobOf } from '../drive-firecrew/duty.ts';

export function crewLook(C: CharactersService | undefined, v: Vehicle, i: number, look: Appearance): Person {
  const job = jobOf(v.kind === 'firetruck' ? 'firetruck' : 'ambulance');
  const lead = i ? null : driverOf(C, v);
  if (look.model || look.occupation || look.skin) {
    if (!lead) return personOf(C, look, job, look, true);
    if (lead.identity ? lead.identity === look.identity : lead.seed === look.seed && lead.model === look.model) return personOf(C, lead, job, lead, true);
    const { identity: _, ...rest } = look;
    return seatDriver(C, v, personOf(C, look.gender === lead.gender ? look : { ...rest, gender: lead.gender }, job, lead, true));
  }
  if (lead) return lead;
  return personOf(C, { ...look, outfit: 'staff', occupation: job }, job, look, true);
}
