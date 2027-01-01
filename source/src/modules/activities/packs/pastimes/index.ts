import type { XZ } from '../../../../core/data.ts';
import { inPolygon } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import { fillPronouns } from '../../../characters/api.ts';
import { dist } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import { definePack, type PackActivity, type PackHost, type Session } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { prepareGear } from '../../seamless/tripcalm-gear.ts';
import { tend, type Crew } from './cast.ts';
import { questWorld } from '../../play-world/index.ts';
import { fixture, furnish, venueOpts } from '../../play-world/pastimes/venue.ts';
import { nameCrew, openRound, settling } from '../../play-real/sweep/pastimes.ts';
import { Catch, discCrew } from './disc.ts';
import { Hoops, hoopsCrew } from './hoops.ts';
import { Kicks, kicksCrew } from './kicks.ts';
import { DISC, GOAL, HOOPS, medal, VOLLEY, type Ladder } from './rules.ts';
import { recordKey, type Stage } from './stage.ts';
import { findVenues, type Obstacle, type Surroundings } from './venues.ts';
import { Rally, volleyCrew } from './volley.ts';
import { hostAt, HOSTS } from './hosts.ts';

function surroundings(ctx: Ctx): Surroundings {
  const { nature, world, landmarks } = ctx.services;
  const halls = (landmarks?.list ?? []).map((l) => (l.buildingId ? ctx.geo.buildings.get(l.buildingId) : undefined)).filter((b) => b && /stadium|arena/.test(b.kind));
  const grounds = (landmarks?.list ?? []).filter((l) => !l.buildingId);
  return {
    obstacles(p, r) {
      const out: Obstacle[] = (nature?.treesNear(p[0], p[1], r) ?? []).map((t) => ({ x: t.x, z: t.z, r: 1.5 + (t.trunk || 0.3), crown: t.radius }));
      for (const q of world?.propsNear?.(p[0], p[1], r) ?? []) if (q.kind !== 'crossing') out.push({ x: q.x, z: q.z, r: q.radius || (/statue|fountain|sculpt/.test(q.kind) ? 3 : 1) });
      return out;
    },
    furnished(p) {
      return grounds.some((l) => dist(l.at, p) < l.radius * 0.6) || halls.some((b) => inPolygon(b!.polygon, p[0], p[1]));
    },
  };
}

interface Game {
  id: string; kind: string; color: string; name: string; about: string;
  ladder: Ladder & { pass: number }; seconds: number; marker: XZ; start: XZ; look: XZ; reach: number;
  who: string; hello: string; again: string; walk: string; text: string; far?: boolean;
  crew: Crew; honors?: string; net?: { span: number; hw: number; own: boolean };
  make(s: Session, crew: Crew): Stage;
}

const where = (place: string) => (!place ? '' : /^(near|off) /.test(place) ? ` Played ${place}.` : ` Played at ${place}.`);
const games = new Map<string, Game>();
let crews: Crew[] = [];
const fixtures: (() => void)[] = [];
let seen: ((p: XZ, r?: number) => boolean) | undefined;

function describe(host: PackHost) {
  for (const a of host.activities) {
    const g = games.get(a.id);
    if (!g) continue;
    const best = host.eco.num(recordKey(a.id)), m = medal(best, g.ladder);
    if (g.honors) { const n = host.completions(a.id); a.description = `${g.about} ${g.honors}${n ? ` Wins: ${n}.` : ''}`; continue; }
    a.description = `${g.about} Bronze ${g.ladder.bronze}, silver ${g.ladder.silver}, gold ${g.ladder.gold}.${best ? ` Your best: ${best}${m.rank ? ` (${m.name})` : ''}.` : ''}`;
  }
}

function plan(g: Game, attempt: number): Plan {
  const reward = kit.wage(g.seconds, 0.9);
  if (attempt < 0) return { reward, steps: [{ type: 'custom', text: g.text, at: g.start, radius: g.reach }] };
  let st: Stage | null = null, moving = false, away = 0;
  const play = { type: 'custom' as const, text: g.text, at: g.start, radius: 3, quiet: true,
    script: { enter: () => st?.start(), tick: (_s: Session, dt: number) => st?.tick(dt) ?? true, draw() {}, hide: () => true } };
  return {
    reward,
    steps: [{ type: 'custom', text: g.walk, at: g.start, radius: g.reach,
      script: { draw() {}, tick: (s, dt) => {
          const P = s.ctx.services.player;
          if ((away = P.vehicle || s.indoors ? away + dt : 0) > 20) s.fail(P.vehicle ? 'This one is played on foot' : 'You went inside');
          return !moving && !settling(g.crew) && P.mode === 'foot' && P.grounded !== false && dist(s.here, g.start) < g.reach;
        } } }, play],
    script: {
      police: false, fastTravel: false,
      stage(w, h, ahead) {
        if (!ahead) return;
        const set = w.take(venueOpts(g.id, g.crew.centre));
        furnish(set, h, g.id, g.color, (s) => g.make(s, g.crew));
        g.crew.guard(set);
      },
      begin(s) {
        const P = s.ctx.services.player;
        if (s.car) s.ctx.services.vehicles?.exit();
        st = s.data.game = g.make(s, g.crew);
        st.startAt = g.start; st.sealGear(); openRound(st);
        if (!s.retried) s.say(g.who, attempt === 0 ? g.hello : g.again);
        const d = dist(s.here, g.start);
        const yaw = kit.yawTo(g.start, g.look);
        if (!P.vehicle && g.far && d > 30) { moving = true; void st.relocate(g.start, yaw).finally(() => { moving = false; }); }
        else if (!P.vehicle && P.focusCamera) { if (d < 25) P.focusCamera(s.ground(g.look, 1.5), { seconds: 2 }); }
        else if (!P.vehicle && d < g.reach) {
          moving = true;
          const back: XZ = [g.start[0] + Math.sin(yaw) * 3, g.start[1] + Math.cos(yaw) * 3];
          void st.relocate(back, yaw).finally(() => { moving = false; });
        }
      },
      draw: (_s, fx) => st?.draw(fx),
    },
  };
}

const KINDS = {
  hoops: { kind: 'basketball', color: '#ff6a1a', icon: 'intro' as Icon },
  kicks: { kind: 'field_goals', color: '#f5b800', icon: 'cross' as Icon },
  disc: { kind: 'disc_catch', color: '#27c4f5', icon: 'bolt' as Icon },
  volley: { kind: 'volleyball', color: '#12b5a6', icon: 'dash' as Icon },
};

export default definePack({
  kinds: Object.fromEntries(Object.values(KINDS).map((k) => [k.kind, { color: k.color, icon: k.icon, fits: () => false }])),
  build({ sites, big, ctx }) {
    for (const g of games.values()) g.crew.empty();
    for (const off of fixtures.splice(0)) off();
    seen = undefined;
    games.clear();
    const { hoops, kicks, disc, volley } = findVenues(sites, big, ctx ? surroundings(ctx) : {});
    const add = (g: Game) => { nameCrew(g.crew, g.id, g.who); games.set(g.id, g); };
    const darius = hostAt(HOSTS.hoops, hoops?.place).name, imani = hostAt(HOSTS.disc, disc?.place).name, reyes = hostAt(HOSTS.kicks, kicks?.place).name, rival = hostAt(HOSTS.volley, volley?.place);
    if (hoops) add({ ...KINDS.hoops, id: 'pastimes-hoops', name: 'Basketball shootout', ladder: HOOPS, seconds: 70,
      about: 'Five racks around the arc, one minute on the clock. The gold ball on each rack counts double.' + where(hoops.place),
      marker: hoops.marker, start: hoops.start, look: hoops.frame.at, reach: 2.5, who: darius,
      hello: 'Step up to each rack. Nail the green and it’s nothing but net!', again: 'Back for more? Racks are full. Let’s see it.',
      walk: 'Step onto the first rack', text: 'Sink as many shots as you can', make: (s, crew) => new Hoops(s, hoops, crew), crew: hoopsCrew(sites, hoops) });
    if (disc) add({ ...KINDS.disc, id: 'pastimes-disc', name: 'Disc catch', ladder: DISC, seconds: 70, far: dist(sites.outsideVista(disc.marker), disc.start) > 30,
      about: 'Ten throws, each one farther. Sprint into the ring, and jump to catch for an extra point.' + where(disc.place),
      marker: disc.marker, start: disc.start, look: disc.thrower, reach: 4, who: imani,
      hello: 'Glad you came! Get under my throws before they land.', again: 'Warm up those legs. I’m throwing deep today.',
      walk: `Meet ${imani} on the lawn`, text: 'Run under the throws and catch them', make: (s, crew) => new Catch(s, disc, crew), crew: discCrew(disc) });
    if (kicks) add({ ...KINDS.kicks, id: 'pastimes-kicks', name: 'Field goal challenge', ladder: GOAL, seconds: 80,
      about: 'Five kicks that step back each time. Aim against the wind and time your power.' + where(kicks.place),
      marker: kicks.marker, start: kicks.start, look: kicks.frame.at, reach: 2.5, who: reyes,
      hello: 'Five kicks. The farther back you go, the more they’re worth.', again: 'Head down, plant foot firm. Go split those uprights.',
      walk: 'Walk up to the ball', text: 'Kick it through the uprights', make: (s, crew) => new Kicks(s, kicks, crew), crew: kicksCrew(kicks) });
    if (volley) add({ ...KINDS.volley, id: 'pastimes-volley', name: volley.sand ? 'Sand volleyball' : 'Volleyball', ladder: VOLLEY, seconds: 100,
      about: fillPronouns(`One-on-one against ${rival.name}, first to ${VOLLEY.win}. Time your hits and play away from {her}.`, rival.gender) + where(volley.place),
      honors: `Silver at ${VOLLEY.win}–${2 * VOLLEY.win - 1 - VOLLEY.silver} or better, gold at ${VOLLEY.win}–${2 * VOLLEY.win - 1 - VOLLEY.gold}.`,
      net: volley, marker: volley.marker, start: volley.start, look: volley.frame.at, reach: 2.2, who: rival.name,
      hello: `First to ${VOLLEY.win}. Hit it where I’m not!`, again: 'Rematch? I like your confidence.',
      walk: `Join ${rival.name} on the court`, text: `Beat ${rival.name} to ${VOLLEY.win} points`, make: (s, crew) => new Rally(s, volley, crew), crew: volleyCrew(volley) });
    return [...games.values()].map((g): PackActivity => ({ id: g.id, kind: g.kind, name: g.name, description: g.about, at: g.marker, reward: kit.wage(g.seconds, 0.9), meet: true, suggest: g.id === 'pastimes-volley' ? 6 : 3, plan: (_from, n) => plan(g, n) }));
  },
  setup(host) {
    const list = [...games.values()]; crews = list.map((g) => g.crew);
    for (const g of list) fixtures.push(fixture(questWorld(host.ctx), venueOpts(g.id, g.crew.centre), g.id, g.color, (s) => g.make(s, g.crew)));
    prepareGear(host.ctx, () => [...games.values()].map((g) => ({ kind: g.kind, at: g.crew.centre, net: g.net })));
    describe(host);
    host.ctx.events.on('activity:end', (e) => { if (games.has(e.activity.id)) describe(host); });
  },
  update(dt, host) {
    const w = questWorld(host.ctx);
    seen ??= (p, r) => w.seen(p, r);
    tend(dt, host.ctx, host.sites, host.here, crews, seen);
  },
});
