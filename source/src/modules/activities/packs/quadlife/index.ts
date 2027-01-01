import { openArena, settling } from '../../play-real/sweep/quadlife.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { dist } from '../../graph.ts';
import { bringHome } from '../../nplay/fairmarker.ts';
import { definePack, type PackActivity, type PackHost, type Session } from '../../packs.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import { bestKey, type Arena } from './arena.ts';
import { Drumline } from './drums.ts';
import { nextFair, openFair } from '../../play-remix/fair/index.ts';
import { fixVenue, openVenue } from '../../play-world/quad/venue.ts';
import { keepLawOut, watchArrests } from '../../play-world/quad/law.ts';
import { HOST, hostName } from './people.ts';
import { FAIR } from './recruit.ts';
import { CAPTAIN, DRUMS, VERDICTS } from './rhythm.ts';
import { fmt, MEDAL_NAMES, rankOf, type Ladder } from './score.ts';
import { findDrumGround, Finder, findFairground, type Thing, type Venue } from './venues.ts';

interface Game {
  id: string; kind: string; name: string; about: string;
  venue: Venue; ladder: Ladder; seconds: number; who: string; hello: string; again: string;   retry?: string; walk: string; text: string; bye: string;
  suggest?: number;
  make(s: Session, rng: () => number, attempt: number): Arena;
}
const games = new Map<string, Game>();
let lastWins = -1;

const setting = (p: string) => (!p ? '' : /^beside /.test(p) ? `Outside ${p.slice(7)}. ` : `${p[0].toUpperCase()}${p.slice(1)}. `);

function things(ctx: Ctx) {
  return (p: XZ, r: number): Thing[] => {
    const { nature, world } = ctx.services;
    const out: Thing[] = (nature?.treesNear(p[0], p[1], r) ?? []).map((t) => ({ x: t.x, z: t.z, r: 0.5 + (t.trunk || 0.3) }));
    for (const q of world?.propsNear?.(p[0], p[1], r) ?? []) if (q.kind !== 'crossing') out.push({ x: q.x, z: q.z, r: q.radius || (/statue|fountain|sculpt/.test(q.kind) ? 2.5 : 0.6) });
    for (const q of ctx.services.streetlife?.near(p[0], p[1], r) ?? []) out.push({ x: q.x, z: q.z, r: q.radius || 0.6 });
    return out;
  };
}

function describe(h: PackHost) {
  for (const a of h.activities) {
    const g = games.get(a.id);
    if (!g) continue;
    const b = h.eco.num(bestKey(a.id)), r = rankOf(b, g.ladder), l = g.ladder;
    a.description = `${g.about} Bronze ${fmt(l.bronze)}, silver ${fmt(l.silver)}, gold ${fmt(l.gold)}.${b ? ` Your best: ${fmt(b)}${r ? ` (${MEDAL_NAMES[r]})` : ''}.` : ''}`;
  }
}

function plan(g: Game, attempt: number, rng: () => number): Plan {
  const v = g.venue, reward = kit.wage(g.seconds, 0.95);
  const walk: Step = { type: 'custom', text: g.walk, at: v.start, radius: 1.8 };
  if (attempt < 0) return { reward, steps: [walk] };
  let a: Arena | null = null, moving = false, caught = () => false;
  const yaw = kit.yawTo(v.start, v.frame.at);
  const back = (d: number): XZ => [v.start[0] + Math.sin(yaw) * d, v.start[1] + Math.cos(yaw) * d];
  const arrive = attempt === 0 ? g.hello : g.again;
  return {
    reward,
    finale: [g.who, g.bye],
    steps: [
      { ...walk, intro: [g.who, arrive], script: { draw() {}, tick: (s) => !caught() && !moving && !settling(a) && s.ctx.services.player.mode === 'foot' && dist(s.here, v.start) < 2 } },
      { type: 'custom', text: g.text, at: v.start, radius: 2, quiet: true, lore: v.lore ? [v.lore.id] : undefined,
        script: { draw() {}, hide: () => true, enter: () => { if (!caught()) a?.start(); }, tick: (_s, dt) => !caught() && (a ? a.tick(dt) : true) } },
    ],
    script: {
      police: false, fastTravel: false,
      begin(s) {
        caught = keepLawOut(s);
        if (caught()) return;
        const P = s.ctx.services.player;
        if (s.car) s.ctx.services.vehicles?.exit();
        if (g.retry) {
          const wins = s.completions(g.id);
          s.plan.steps[0].intro = [g.who, s.retried || wins === lastWins ? g.retry : wins ? g.again : g.hello];
          lastWins = wins;
        }
        a = s.data.game = openVenue(s, g.id, v, g.make, rng, attempt, (q, n) => (g.kind === 'club_fair' ? nextFair(q, n) : 'drums')); const fair = a as Arena & { club?: Parameters<typeof hostName>[0]; hostName?: string }, who = fair.hostName ?? (fair.club ? hostName(fair.club) : g.who);
        if (who !== g.who) for (const l of [s.plan.finale, ...s.plan.steps.map((q) => q.intro)]) if (l?.[0] === g.who) l[0] = who;
        openArena(a, who);
        const d = dist(s.here, v.start);
        if (P.vehicle) return;
        if (d < 2.5) return;
        if (d > 70 || s.sites.fenced(s.here, v.start) || !s.sites.clearLine(s.here, v.start)) {
          moving = true;
          const to = s.sites.fenced(back(4), v.start) || s.sites.blocked(back(4), 0.5) ? back(2.6) : back(4);
          void a.bring(to, yaw).finally(() => { moving = false; });
        }
      },
      draw: (_s, fx) => a?.draw(fx),
    },
  };
}

export default definePack({
  kinds: {
    drumline: { color: '#ff5d8f', icon: 'bolt', fits: () => false },
    club_fair: { color: '#3fbf8a', icon: 'book', fits: () => false },
  },
  build({ sites, ctx, existing, pc }) {
    games.clear(); lastWins = -1;
    const others = existing.filter((a) => !a.dynamic && a.kind !== 'intro');
    const f = new Finder(sites, ctx ? things(ctx) : undefined, others.map((a) => a.at));
    for (const o of others) if (o.pack) for (const q of o.plan(o.at, -1, () => 0.5)?.steps ?? []) f.keepOff.push(q.at);
    const add = (g: Game) => games.set(g.id, { ...g, about: `${setting(g.venue.place)}${g.about}` });
    const drums = findDrumGround(f, pc.lore?.find(/^marching-illini$/));
    if (drums) add({ id: 'quadlife-drums', kind: 'drumline', name: 'Drumline tryout', venue: drums, ladder: DRUMS, seconds: 60, suggest: 4,
      about: 'Sit in with a student percussion crew and play a cadence on snare and bass. Echo the calls and keep your combo alive.',
      who: CAPTAIN, hello: 'Sit down, rookie! Snare on the left, bass on the right. Hit each note as it reaches the ring.', again: 'New cadence today. Sticks up, butterfingers!', retry: 'Same cadence. This time, together.',
      walk: 'Take your seat at the drums', text: 'Keep the beat with the drumline', bye: VERDICTS[2],
      make: (s, rng) => new Drumline(s, drums, rng) });
    const fair = findFairground(f, pc.lore?.find(/^quad-day$/));
    if (fair) add({ id: 'quadlife-fair', kind: 'club_fair', name: 'Club fair recruiting', venue: fair, ladder: FAIR, seconds: 75, suggest: 3,
      about: 'Recruit for a very niche club. Start with the classic sign-up list, then take on booth wars, orientation crowds, gusty days and council judges. Court a crowd, weigh up booth upgrades and ring the bell for anyone in headphones.',
      who: HOST, hello: 'I need a hand at the booth! Sign up people in the order on our list. Ring the bell for anyone in headphones.', again: 'A fresh crowd just showed up. You in?',
      walk: 'Head into the club fair', text: 'Sign up new club members', bye: 'We might actually have a quorum now. Thanks!',
      make: (s, rng, n) => openFair(s, fair, rng, n) });
    return [...games.values()].map((g): PackActivity => ({ id: g.id, kind: g.kind, name: g.name, description: g.about, at: g.venue.marker, reward: kit.wage(g.seconds, 0.95), meet: true, suggest: g.suggest, plan: (_from, n, rng) => plan(g, n, rng) }));
  },
  setup(h) {
    const fair = games.get('quadlife-fair');
    if (fair) bringHome(h.sites, h.activities.find((a) => a.id === fair.id), fair.venue.marker);
    describe(h);
    watchArrests(h.ctx);
    for (const g of games.values()) fixVenue(h, g.id, g.venue, g.make);
    h.ctx.events.on('activity:end', (e) => { if (games.has(e.activity.id)) describe(h); });
  },
});
