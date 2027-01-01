import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Person, Stage } from '../packs/encounters/stage.ts';
import { after, before } from './hook.ts';
import { actorGone, actorHidden, HEAD, join, joined, part } from './roster.ts';

const stages = new WeakMap<Person, Stage>();
const ctxOf = (p: Person) => (p as unknown as { ctx: Ctx }).ctx;

export function encounterRole(id: string) {
  if (id.includes('stranded')) return 'stranded driver';
  if (id.includes('lift')) return 'hitchhiker';
  return 'passenger';
}

export function joinEncounter(p: Person, here: () => boolean, role?: string, walks = true) {
  const ctx = ctxOf(p), id = ctx.services.activities?.active?.id ?? '';
  if (!id) return;
  const feet: V3 = { x: 0, y: 0, z: 0 }, st = stages.get(p);
  join(ctx, p, {
    name: p.name || 'Neighbor', role: role ?? encounterRole(id),
    here: () => here() && !actorGone(p.actor) && (!!p.actor || !!p.ch) && (!st || st.people.includes(p)),
    at: () => {
      const car = p.actor?.vehicle;
      if (p.hidden || actorHidden(p.actor) || (car && car === ctx.services.player.vehicle)) return null;
      feet.x = p.position.x; feet.y = p.position.y; feet.z = p.position.z;
      return feet;
    },
    lift: () => (p.actor?.vehicle ? (p.actor.vehicle.size?.y ?? 1.5) + 0.3 : HEAD),
    with: () => walks,
    body: () => p.actor ?? p.ch,
  });
}

export const partEncounter = (p: Person | null | undefined) => part(p);

export function watchEncounters(stage: object, person: object) {
  after(stage, 'person', (st: Stage, p: Person) => { stages.set(p, st); });
  after(person, 'board', (p: Person, _o: unknown, a: any[]) => {
    const ctx = ctxOf(p);
    if (joined(p) || !a[0] || a[0] !== ctx.services.player.vehicle) return;
    joinEncounter(p, () => true);
  });
  before(person, 'alight', part);
  before(person, 'remove', part);
  before(stage, 'clear', (st: Stage) => { for (const p of st.people) part(p); });
}

interface Stranded { who: string; phase: string; person: Person | null; bike: { position: V3 } | null; there: boolean; rolling: boolean }
interface Rescue { s: { ctx: Ctx; live: boolean }; now: Stranded | null }

export function watchVeoRescue(run: object) {
  after(run, 'tick', (r: Rescue) => {
    const q = r.now;
    if (!q || q.phase !== 'wait' || joined(q) || !q.there) return;
    join(r.s.ctx, q, {
      name: q.who, role: 'stranded rider',
      here: () => r.s.live && r.now === q && q.phase === 'wait' && q.there,
      at: () => q.person?.position ?? q.bike?.position ?? null,
      with: () => false,
      body: () => q.person?.ch ?? q.person?.actor,
    });
  });
}
