import type { V3 } from '../../../../core/physics.ts';
import type { ThingOpts } from '../api.ts';
import { after, before, roster, rosterOf, unless, type Hold, type Loose } from './enrol.ts';

const gear = (what: string, name: string): ThingOpts => ({ kind: 'gear', what, name, restore: 6 });
const PROPS: Record<string, ThingOpts> = {
  lectern: gear('sign', 'lectern'), control: gear('sign', 'control flag'), tripod: gear('sign', 'survey tripod'),
  post: gear('sign', 'lantern post'), pennant: { kind: 'scenery', what: 'sign', name: 'pennant', restore: 8 },
};
export const exploreProp = (kind: string): ThingOpts => PROPS[kind] ?? { kind: 'exempt', what: kind };

const holds = new WeakMap<object, Hold>();
const held = (p: object) => holds.get(p)?.held === true;

function enrol(o: Loose, p: Loose, look: Loose) {
  const r = roster(o.ctx);
  if (!r || !p) return;
  const put = (at: V3, yaw: number) => { p.at[0] = at.x; p.at[1] = at.z; p.y = at.y; p.yaw = yaw; };
  const h = r.enrol(p.actor ?? p.body, {
    source: 'explore', role: o.people.length > 1 ? 'client' : 'host', name: p.name, look, activity: o.s.activity,
    follow: put,
    back: (at, yaw) => {
      put(at, yaw);
      if (p.mode === 'follow' && p.target) p.follow(p.target, p.gap, p.pace);
      else if (p.mode === 'walk') p.walk(p.dest, p.pace, p.then);
    },
  });
  if (h) holds.set(p, h);
}

export function watchOutings(outing: Loose, person: Loose, props: Loose) {
  after(outing, 'person', (o, p, a) => enrol(o, p, a[2]));
  unless(person, 'update', (p) => held(p) && !p.actor);
  unless(person, 'sync', held);
  before(person, 'remove', (p) => holds.get(p)?.drop());
  after(props, 'make', (set, q, a) => {
    const r = rosterOf(set.root);
    if (!r || !q?.o) return;
    const k = a[0] as string, opts = { ...exploreProp(k), source: 'explore' };
    if (q.o.scale.x < 0.99) r.when(() => q.o.scale.x >= 0.99 || !q.o.visible || !rosterOf(q.o), () => { if (q.o.scale.x >= 0.99 && rosterOf(q.o)) r.thing(q.o, opts); });
    else r.thing(q.o, opts);
  });
}
