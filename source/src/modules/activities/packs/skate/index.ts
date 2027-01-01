import type { XZ } from '../../../../core/data.ts';
import { definePack, type PackActivity, type PackHost, type Session } from '../../packs.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import { HOSTS } from './hosts.ts';
import { ahead, install, onCourse } from '../../play-world/skate/course.ts';
import { recordKey, Round, rulesOf, type Game } from './round.ts';
import { fmt } from './rules.ts';
import { findVenues, local } from './venues.ts';

const games = new Map<string, Game & { id: string; name: string; about: string }>();
let after = -1;
const pay = (g: Game) => kit.wage(rulesOf(g.kind).seconds, g.kind === 'jam' ? 1 : 0.8);

function about(g: Game & { about: string }, best = 0) {
  const [b, s, o] = rulesOf(g.kind).ladder;
  const more = best && g.kind === 'school' ? ` ${g.who} now mixes up the calls.` : '';
  return `${g.about}${g.venue.place ? ` Held ${g.venue.place}.` : ''} Bronze ${fmt(b)}, silver ${fmt(s)}, gold ${fmt(o)}.${best ? ` Your best: ${fmt(best)}.` : ''}${more}`;
}

function describe(h: PackHost) {
  for (const a of h.activities) { const g = games.get(a.id); if (g) a.description = about(g, h.eco.num(recordKey(a.id))); }
}

function plan(g: Game & { id: string }, from: XZ): Plan {
  let round: Round | null = null;
  const reward = pay(g);
  const step: Step = { type: 'custom', text: g.text, at: g.venue.at, radius: 10, script: {
    tick: (_s, dt) => round?.tick(dt) ?? false,
    draw: (_s, fx) => round?.draw(fx),
    hide: () => !round?.marked,
  } };
  const open = (s: Session) => {
    if (!s.ctx.services.skate?.mount) { s.fail('No skateboard available'); return; }
    round = s.data.round = new Round(s, g, step);
    if (!s.retried) round.greet();
  };
  const gate = local(g.venue.at, g.venue.yaw, -g.venue.len / 2 - 2, 0);
  const walk: Step[] = onCourse(g.venue, from) ? [] : [{ type: 'custom', text: `Head over to ${g.who}`, at: gate, radius: 10, script: {
    tick: (s) => { if (!onCourse(g.venue, s.here)) return false; open(s); return true; },
    draw: (s, fx) => fx.beacon(gate[0], gate[1], 3, s.color, s.icon),
  } }];
  return { reward, steps: [...walk, step], finale: [g.who, g.voice.bye.bronze[0]],
    script: { skate: true, police: false, fastTravel: false,
      stage: (w, h, coming) => ahead(w, h, g, coming),
      begin(s) { if (!walk.length) open(s); } } };
}

export default definePack({
  kinds: { skate_session: { color: '#45d68e', icon: 'bolt', fits: () => false } },
  build({ sites, big, ctx }) {
    games.clear();
    const { nature, world } = ctx?.services ?? {};
    const v = findVenues(sites, big, ctx ? (p: XZ, r: number) => [
      ...(nature?.treesNear(p[0], p[1], r) ?? []).map((t) => ({ x: t.x, z: t.z, r: 1.5 + (t.trunk || 0.3) })),
      ...(world?.propsNear?.(p[0], p[1], r) ?? []).filter((q) => q.kind !== 'crossing').map((q) => ({ x: q.x, z: q.z, r: Math.max(1.2, q.radius || 1) })),
    ] : undefined);
    const add = (g: Game & { id: string; name: string; about: string }) => games.set(g.id, g);
    add({ id: 'skate-calls', kind: 'school', name: 'Skate callouts', who: HOSTS.school.name, venue: v.school, text: `Land the tricks ${HOSTS.school.name} calls`, voice: HOSTS.school.voice,
      about: `${HOSTS.school.name} yells tricks, you land them. Ninety seconds, from ollies to linked combos.` });
    add({ id: 'skate-jam', kind: 'jam', name: 'Pop-up skate jam', who: HOSTS.jam.name, venue: v.jam, text: 'Score as many points as you can', voice: HOSTS.jam.voice,
      about: 'A temporary skate spot and ninety seconds to bank the biggest combos. Mixing up tricks pays more.' });
    return [...games.values()].map((g): PackActivity => ({ id: g.id, kind: 'skate_session', name: g.name, description: about(g), reward: pay(g), meet: true, suggest: 4,
      at: local(g.venue.at, g.venue.yaw, -g.venue.len / 2 - 2, 0), available: (h) => !!h.ctx.services.skate?.mount, plan: (from) => plan(g, from) }));
  },
  setup(h) {
    describe(h);
    install(h, [...games.values()]);
    let told = false;
    h.ctx.events.on('activity:end', (e) => { if (games.has(e.activity.id)) describe(h); });
    h.ctx.events.on('skate:combo', (e) => {
      if (told || e.count < 3 || h.active || h.completions('skate-calls') + h.completions('skate-jam') > 0) return;
      told = true;
      const f = h.ctx.state.flags;
      if (f['skate.invited']) return;
      f['skate.invited'] = true; after = 2.5;
    });
  },
  update(dt, h) {
    if (after > 0 && (after -= dt) <= 0 && !h.active) h.hud.toast('Nice lines! Win medals at Skate callouts, marked on the map.', 6);
  },
});
