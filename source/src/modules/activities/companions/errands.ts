import type { Person, Stage } from '../packs/errands/stage.ts';
import { after, before } from './hook.ts';
import { actorGone, actorHidden, claim, join, joined, part } from './roster.ts';

const HOSTS: Record<string, string> = { Odalys: 'mail clerk', Pip: 'party host', Ines: 'rover builder', Hollis: 'librarian' };

export function errandRole(id: string, name: string) {
  if (Object.hasOwn(HOSTS, name)) return HOSTS[name];
  if (id.includes('mail')) return 'parcel recipient';
  if (id.includes('party')) return 'party guest';
  return 'errand helper';
}

interface Rover { caught?: boolean; bot?: { g: { position: { x: number; y: number; z: number }; visible: boolean } }; phase: string }
const home = (r: Rover) => !!r.caught && !!r.bot && r.phase !== 'handed' && r.phase !== 'done';

export function watchErrands(stage: object, person: object) {
  after(person, 'follow', (p: Person) => {
    if (joined(p)) return;
    const st = (p as unknown as { st: Stage }).st;
    join(st.s.ctx, p, {
      name: p.name, role: errandRole(st.s.activity?.id ?? '', p.name),
      here: () => st.s.live && !p.gone && p.hold === 'follow' && !actorGone(p.actor),
      at: () => (actorHidden(p.actor) ? null : p.live),
      with: () => true,
      body: () => p.actor,
    });
  });
  after(stage, 'person', (_s: Stage, p: Person) => claim(p.actor));
  before(person, 'leave', part);
  before(person, 'stop', part);
  before(person, 'walk', part);
  after(stage, 'tick', (st: Stage) => {
    const r = st as unknown as Rover;
    if (!home(r) || joined(st)) return;
    const g = r.bot!.g;
    join(st.s.ctx, st, { name: 'Biscuit', role: 'library rover', here: () => st.s.live && home(r), at: () => (g.visible ? g.position : null), with: () => true, lift: () => 1.3 });
  });
  before(stage, 'end', (st: Stage) => { part(st); for (const p of st.people) part(p); });
}
