import type { Person, Trip } from '../packs/roadtrips/trip.ts';
import { after, before } from './hook.ts';
import { actorGone, actorHidden, HEAD, join, joined, part } from './roster.ts';

interface Cast { rider?: Person | null; riders?: { body?: Person | null; guest?: { name?: string } }[]; examiner?: Person | null; coach?: Person | null; guest?: { name?: string } }
const gone = new WeakSet<Person>();

function add(t: Trip, f: Person | null | undefined, name: string | undefined, role: string) {
  if (!f || joined(f) || gone.has(f)) return;
  const ctx = t.s.ctx, me = ctx.services.player;
  join(ctx, f, {
    name: name || 'Guest', role,
    here: () => t.s.live && !f.gone && !gone.has(f) && !actorGone(f.a) && t.people.includes(f),
    at: () => (actorHidden(f.a) || (f.seated && f.seated === me.vehicle) ? null : f.a.position),
    lift: () => (f.seated ? (f.seated.size?.y ?? 1.5) + 0.3 : HEAD),
    with: () => f.boarding >= 0 || !!f.seated || Math.hypot(me.position.x - f.a.position.x, me.position.z - f.a.position.z) < 6,
    body: () => f.a,
  });
}

export function watchTrips(trip: object, person: object) {
  after(trip, 'frame', (t: Trip) => {
    const c = t as unknown as Cast, who = (t.talk as unknown as { who?: string }).who;
    if (c.riders) for (const r of c.riders) add(t, r.body, r.guest?.name, 'sightseeing guest');
    else add(t, c.rider, c.guest?.name ?? who, 'sightseeing guest');
    add(t, c.examiner, who, 'driving examiner');
    add(t, c.coach, who, 'parking coach');
    for (const f of t.people) if (!joined(f) && (f.boarding >= 0 || f.seated === t.car)) add(t, f, f.a.ped?.name, 'passenger');
  });
  before(trip, 'seeOff', (_t: Trip, a: any[]) => { if (a[0]) { gone.add(a[0]); part(a[0]); } });
  before(trip, 'dispose', (t: Trip) => { for (const f of t.people) { gone.add(f); part(f); } });
  before(person, 'remove', part);
}
