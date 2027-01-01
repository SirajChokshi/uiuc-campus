import type { V3 } from '../../../core/physics.ts';
import type { Outing, Person } from '../packs/explore/outing.ts';
import { after, before } from './hook.ts';
import { actorGone, actorHidden, claim, join, joined, notCompanion, part } from './roster.ts';

const LOST: Record<string, string> = { Barnaby: 'lost visitor', Tess: 'lost student', Rocco: 'lost athlete', Mabel: 'lost student', Walt: 'lost night guide' };
const outings = new WeakMap<Person, Outing>();

export function exploreRole(id: string, name: string) {
  if (id === 'explore-guide') return 'tour guest';
  if (id.includes('lantern')) return LOST[name] ?? 'lost walker';
  return 'walking partner';
}

export function joinExplore(o: Outing, p: Person) {
  const id = o.s.activity?.id ?? '';
  if (id.includes('compass') || id.includes('orient')) { notCompanion(p, p.actor); return; }
  if (joined(p)) return;
  const feet: V3 = { x: 0, y: 0, z: 0 }, me = o.ctx.services.player.position, inner = p as unknown as { mode: string };
  const group = id === 'explore-guide';
  join(o.ctx, p, {
    name: p.name, role: exploreRole(id, p.name),
    here: () => o.s.live && !o.kept && !p.gone && !actorGone(p.actor) && o.people.includes(p) && (group || inner.mode === 'follow'),
    at: () => {
      if (actorHidden(p.actor)) return null;
      feet.x = p.at[0]; feet.y = p.y; feet.z = p.at[1];
      return feet;
    },
    with: () => inner.mode === 'follow' || (group && (o as unknown as { phase?: string }).phase !== 'meet' && (o as unknown as { stray?: Person }).stray !== p && Math.hypot(me.x - p.at[0], me.z - p.at[1]) < 12),
    body: () => p.actor ?? p.body,
  });
}

export function watchExplore(outing: object, person: object) {
  after(outing, 'person', (o: Outing, p: Person) => { outings.set(p, o); claim(p.actor); });
  after(outing, 'frameTick', (o: Outing) => {
    const group = (o as unknown as { group?: Person[] }).group;
    if (!group) return;
    for (const p of group) if (!joined(p)) { outings.set(p, o); joinExplore(o, p); }
  });
  after(person, 'follow', (p: Person) => { const o = outings.get(p); if (o) joinExplore(o, p); });
  before(outing, 'linger', (o: Outing) => { for (const p of o.people) part(p); });
  before(person, 'remove', part);
}
