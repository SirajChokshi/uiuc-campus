import type { XZ } from '../../../../core/data.ts';
import type { Icon } from '../../icons.ts';
import { dist } from '../../graph.ts';
import { definePack, leanings, type PackActivity } from '../../packs.ts';
import type { Plan } from '../../plan.ts';
import { canOrient, describe, ORIENT_REWARD, orientHome, orientPlan } from '../../play-remix/orient/index.ts';
import { Gazetteer } from './gazetteer.ts';
import { canGuide, GUIDE_REWARD, guideHome, guidePlan } from './guide.ts';
import { canDig, TREASURE_REWARD, treasureHome, treasurePlan } from '../../play-remix/treasure/index.ts';
import { canWalk, isDark, LANTERN_REWARD, lanternHome, lanternPlan } from '../../play-remix/lantern/index.ts';
import { canHunt, HUNT_REWARD, huntHome, huntPlan } from './hunt.ts';
import { clearLingering, lingering, sample } from './outing.ts';

interface Entry {
  id: string; kind: string; color: string; icon: Icon; name: string; about: string; reward: number; timed?: boolean; suggest?: number;
  home(G: Gazetteer): XZ; can(G: Gazetteer, at: XZ): boolean; plan(G: Gazetteer, at: XZ, n: number, rng: () => number): Plan | null;
}
const ENTRIES: Entry[] = [
  { id: 'explore-hunt', kind: 'riddle_quest', color: '#e0a93b', icon: 'book', name: 'Campus riddle trail', reward: HUNT_REWARD, timed: true, suggest: 6,
    about: 'Work out which campus place each riddle describes, by wordplay or from your sketch map. Odette offers hints for a price.', home: huntHome, can: canHunt, plan: huntPlan },
  { id: 'explore-guide', kind: 'tour_guide', color: '#6fd3a8', icon: 'tour', name: 'Guest tour guide', reward: GUIDE_REWARD, suggest: 6,
    about: 'Lead a group of visitors around campus yourself. Keep them together and answer their questions from your notes.', home: guideHome, can: canGuide, plan: guidePlan },
  { id: 'explore-compass', kind: 'orienteering_challenge', color: '#ff7a2a', icon: 'street_race', name: 'Orienteering course', reward: ORIENT_REWARD, timed: true,
    about: 'Follow your compass to each circle on the course map, find the right flag among the decoys and beat Mikko’s pace.', home: orientHome, can: canOrient, plan: orientPlan },
  { id: 'explore-treasure', kind: 'treasure_quest', color: '#58b4e6', icon: 'collectibles', name: 'Treasure triangulation', reward: TREASURE_REWARD,
    about: 'Take radio bearings from two survey posts and dig where the lines cross on your map.', home: treasureHome, can: canDig, plan: treasurePlan },
  { id: 'explore-lantern', kind: 'lantern_event', color: '#ffc46b', icon: 'bolt', name: 'Lantern walk', reward: LANTERN_REWARD,
    about: 'Follow fireflies on a different night each time. Spend your flame helping strangers and lighting gatherings, or save it, and choose between a scenic way and a dark shortcut. Begin by day to wait for dusk.', home: lanternHome, can: canWalk, plan: lanternPlan },
];
let poll = 0;

export default definePack({
  kinds: Object.fromEntries(ENTRIES.map((e) => [e.kind, { color: e.color, icon: e.icon, fits: () => false }])),
  build({ sites, pc, existing, big }) {
    const G = new Gazetteer(sites, big, pc.lore, existing), out: PackActivity[] = [];
    for (const e of ENTRIES) {
      const home = G.marker(e.home(G));
      if (!e.can(G, home)) { G.taken.pop(); continue; }
      out.push({ id: e.id, kind: e.kind, name: e.name, description: describe(e.id, e.about), at: home, reward: e.reward, meet: true, suggest: e.suggest,
        plan: (from, n, rng) => (n < 0 ? sample(home, e.reward, e.timed) : e.plan(G, from, n, rng)) });
    }
    return out;
  },
  setup(h) { clearLingering(); h.ctx.events.on('activity:start', clearLingering); h.ctx.events.on('player:died', clearLingering); },
  update(dt, h) {
    if ((poll -= dt) <= 0) { poll = 5; leanings.set('explore-lantern', isDark(h.hour) ? 14 : -8); }
    const l = lingering[0];
    if (!l) return;
    for (const p of l.people) p.update(dt);
    l.t += dt;
    if (l.t > 30 || (l.t > 6 && l.people.every((p) => dist(p.at, h.here) > 70))) clearLingering();
  },
});
