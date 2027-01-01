import { allows } from '../../../../core/peaceful.ts';
import { named } from '../../keys-offers/words.ts';
import { fillPronouns, GENDERS, roleGender, type Anim } from '../../../characters/api.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import type { Activity, Plan, Step } from '../../plan.ts';
import { delicateOrder, orderFormat, type Contract, type OrderKind } from '../gigs.ts';
import { dashOf, jobOf, type Job } from '../jobs.ts';
import { turn } from './deck.ts';
import { hostLook } from '../regulars.ts';
import { dressedAs, personLook } from '../../persona.ts';
import { isTeam, RIDER, roleAt as placeRole } from '../../cabby-core/gender.ts';
import { rewordShift } from '../../cabby-words/words.ts';
import { calmMood, calmPool } from '../../peaceful-cabby/index.ts';
import { CATERERS, HOSTS, JOGGERS, PICKY, REGULARS, RUSHED, STROLLERS, FRAGILE_WHAT, type DinerType } from './diners.ts';
import * as L from './lines.ts';
import { CRAWLS, TRIOS, type Ensemble } from './stories.ts';
import { STORIES, TEMPERS, type RiderStory } from './riders.ts';

export interface Dressing {
  n: number;
  kind: string;
  order?: OrderKind;
  stunts: Map<Step, L.StuntKind>;
  told?: Set<Step>;
  linked?: boolean;
  dash?: L.DashStory;
  buddy?: Step['npc'];
}
const DRESSED = new WeakMap<Plan, Dressing>();
export const dressingOf = (p: Plan) => DRESSED.get(p);

const HUSHED = /church|chapel|catholic|jewish|hillel|christian|newman|lutheran|methodist|presbyterian|baptist|wesley|mosque|islam|muslim|temple|hindu|buddhis|ministry|ministries|parish|religio|channing|mckinley|counsel|health|hospital/i;
const hushed = (s?: Step) => !!s?.site && (HUSHED.test(s.site.name) || SOLEMN.test(s.site.name) || UNSUITABLE.test(s.site.name));

const BASIC = new Set<Anim>(['idle', 'wave', 'talk', 'phone', 'cheer', 'drink', 'interact']);
const pose = (a: Anim | undefined, ready: (a: Anim) => boolean): Anim | undefined => (a && (BASIC.has(a) || ready(a)) ? a : undefined);

function stuntFor(order: OrderKind, n: number, leg: number, legs: number): L.StuntKind | undefined {
  switch (order) {
    case 'rush': return turn(['race', 'race', 'trail', 'race', 'trail'] as const, n, 0, 1, 4);
    case 'meetup': return 'jog';
    case 'rounds': return leg === legs - 1 ? (n % 2 ? 'trail' : 'race') : undefined;
    case 'classic': case 'crawl': case 'catering': return leg === legs - 1 ? 'trail' : undefined;
    case 'detour': case 'delicate': return undefined;
    default: { const never: never = order; return never; }
  }
}

const FLIPPANT = new Set(['Date-night host', 'Fake chef', 'Sneaky roommate', 'Bus catcher', 'Betting roommate', 'Apology sender', 'Gamer', 'Hangry roommate', 'Theater kid']);
const COIN = [true, false];
const POOLS: Record<OrderKind, DinerType[]> = { classic: REGULARS, rounds: REGULARS, crawl: REGULARS, rush: RUSHED, meetup: STROLLERS, delicate: HOSTS, detour: PICKY, catering: CATERERS };

function cast(c: Contract, d: DinerType) {
  Object.assign(c, { who: d.who, praise: d.bye[0], okay: d.bye[1], grumble: d.bye[2] });
  c.soul = { ...c.soul, diner: d, tricks: true };
}

const CLASSES = /^(Get to your lecture in )(.*)$/;

export type Draw = <T>(list: readonly T[]) => T;
export interface DressOpts { level: number; draw?: Draw; ready?: (a: Anim) => boolean; extras?: boolean }

export function dress(a: Activity, p: Plan, n: number, o: DressOpts): Dressing | undefined {
  if (n < 0 || a.pack || p.script || !p.steps.length) return undefined;
  let k = 0;
  const draw: Draw = o.draw ?? ((list) => turn(list, n, k++, a.kind === 'delivery' ? 4 : 1)), extras = o.extras ?? true, ready = o.ready ?? (() => false);
  const out: Dressing = { n, kind: a.kind, stunts: new Map() };
  const job = jobOf(p);
  if (job) { if (job.cab) dressShift(p, job, n, draw, out); else dressOrders(p, job, n, draw, o.level, extras, ready, out); }
  else if (dashOf(p)) dressDash(p, n, draw, extras, out);
  else return undefined;
  if (job?.cab) rewordShift(p, job);
  DRESSED.set(p, out);
  return out;
}

function dressOrders(p: Plan, job: Job, n: number, draw: Draw, level: number, extras: boolean, ready: (a: Anim) => boolean, out: Dressing) {
  const deals = p.steps.filter((s) => job.deals.has(s)), [start, next] = p.steps;
  const first = job.deals.get(deals[0]);
  if (!first) return;
  const order = (out.order = kindOf(job, level, n));
  const courier = next?.intro?.[0] === L.DISPATCH ? next.intro : start.done?.[0] === L.DISPATCH ? start.done : undefined;
  let brief = courier?.[1];

  if (order === 'delicate') {
    const o = delicateOrder(job.shop), what = n <= 4 ? o.what : draw(FRAGILE_WHAT[o.gauge] ?? [o.what]);
    start.text = start.text.replace(o.what, what);
    brief = L.fragileBrief(what);
  } else if (!job.via && L.BRIEFS[order]) brief = draw(L.BRIEFS[order]!);

  const shows: Ensemble[] | undefined = order === 'rounds' ? TRIOS : order === 'crawl' ? CRAWLS : undefined;
  const linked = shows && deals.length === shows[0].cast.length && !deals.some(hushed) && (n <= 6 || draw(COIN)) ? draw(shows) : undefined;
  if (linked) { brief = linked.brief; job.title = linked.title; out.linked = true; }
  if (job.via?.deal) job.via.deal.hint = 'The food cools on the way to the stop too';

  deals.forEach((s, i) => {
    const c = job.deals.get(s)!;
    if (job.keeps.has(s)) return;
    let stunt = hushed(s) ? undefined : stuntFor(order, n, i, deals.length);
    if (!extras && (stunt === 'race' || stunt === 'jog')) stunt = stunt === 'jog' ? undefined : 'trail';
    const all = stunt === 'jog' ? JOGGERS : POOLS[order], home = roleGender(job.people.get(s)?.appearance.role);
    const fits = home ? all.filter((q) => (roleGender(q.who) ?? home) === home) : all, pool = fits.length ? fits : all;
    let d = linked ? linked.cast[i] : draw(pool);
    for (let k = 0; k < 8 && hushed(s) && FLIPPANT.has(d.who); k++) d = draw(pool);
    cast(c, d);
    if (d.also && draw(COIN)) c.praise = d.also;
    if (i > 0) c.hint = undefined;
    if (pool === REGULARS) { c.tag = d.tag; if (order !== 'crawl') c.hurry = d.hurry ?? c.hurry; }
    if (c.tender > 1.3) c.soul!.tricks = false;
    s.done = [c.who, c.okay];
    const who = job.people.get(s);
    if (who) job.people.set(s, { ...who, appearance: dressedAs(who.appearance, stunt === 'jog' ? { outfit: 'athlete', backpack: false } : d.look ?? {}, { role: roleGender(who.appearance.role) ? who.appearance.role : d.who }), anim: pose(d.waits, ready) ?? who.anim });
    if (!stunt) return;
    out.stunts.set(s, stunt);
    if (stunt === 'jog') { c.soul!.jog = true; c.tag = d.tag; c.soul!.tricks = false; if (allows('mission')) s.text = s.text.replace('Catch up with your customer', 'Chase down your customer'); }
    if (i === 0 && (order === 'rush' || order === 'meetup')) {
      out.told = new Set([s]);
      brief = L.STUNTS[stunt].brief;
      if (stunt === 'race') job.title = L.STUNTS.race.title;
    }
  });
  if (linked) aboutLinked(job);
  if (job.via?.deal) { const ask: [string, string] = [`${job.via.deal.who} (text)`, job.via.ask]; if (start.done && start.lore?.length) next.intro = ask; else start.done = ask; return; }
  if (!brief) return;
  if (courier) courier[1] = brief;
  else if (!start.done) start.done = [L.DISPATCH, brief];
  else if (next && !next.intro) next.intro = [L.DISPATCH, brief];
}

export function aboutLinked(job: Job) {
  const e = [...TRIOS, ...CRAWLS].find((q) => q.title === job.title);
  if (!e?.about) return;
  const all = [...job.deals], at = all.find(([s, c]) => c.who === e.about && job.people.has(s)), gender = at && job.people.get(at[0])?.appearance.gender;
  if (!gender) return;
  for (const [s, c] of all) {
    const d = e.cast.find((q) => q.who === c.who);
    if (!d) continue;
    for (const line of d.bye) {
      if (!line.includes('{')) continue;
      const was = [line, ...GENDERS.map((g) => fillPronouns(line, g))], now = fillPronouns(line, gender);
      for (const k of ['praise', 'okay', 'grumble'] as const) if (was.includes(c[k])) c[k] = now;
      if (s.done && was.includes(s.done[1])) s.done = [s.done[0], now];
    }
  }
}

const BY_TAG: Record<string, OrderKind> = { 'Rush order': 'rush', 'Handle with care': 'delicate', Catering: 'catering', 'Special request': 'detour', 'On the move': 'meetup' };
function kindOf(job: Job, level: number, n: number): OrderKind {
  const tag = [...job.deals.values()][0]?.tag ?? '';
  if (BY_TAG[tag]) return BY_TAG[tag];
  const k = orderFormat(n, level);
  return k.kind !== 'classic' && k.title === job.title ? k.kind : 'classic';
}

function ridersOf(p: Plan, job: Job) {
  return [...job.deals].flatMap(([down, c]) => {
    for (let i = p.steps.indexOf(down) - 1; i >= 0; i--) {
      const up = p.steps[i], npc = job.people.get(up) ?? up.npc;
      if (job.deals.has(up)) break;
      if (npc) return [{ up, down, c, npc }];
    }
    return [];
  });
}

function placeRiders(p: Plan, job: Job) {
  for (const { up, down, npc } of ridersOf(p, job)) {
    const a = npc.appearance;
    if (a.role !== RIDER) continue;
    const waits = up.site?.name ?? /^Pick up .+? near (.+)$/.exec(up.text)?.[1];
    const role = [placeRole(waits), placeRole(down.site?.name)].find((k) => roleGender(k) && (!isTeam(k) || a.outfit === 'athlete'));
    if (!role) continue;
    const next = { ...npc, appearance: personLook({ ...a, role }, { role, gender: a.gender }) };
    if (job.people.has(up)) job.people.set(up, next);
    if (up.npc) up.npc = next;
  }
}

function nameRiders(p: Plan, job: Job) {
  for (const { up, c, npc } of ridersOf(p, job)) {
    const next = { ...npc, name: c.who };
    if (job.people.has(up)) job.people.set(up, next);
    if (up.npc) up.npc = next;
  }
}

function dressShift(p: Plan, job: Job, n: number, draw: Draw, out: Dressing) {
  for (let i = 1; i < p.steps.length; i += 2) {
    const up = p.steps[i - 1], down = p.steps[i], c = job.deals.get(down), kind = c?.soul?.rider;
    if (!c || !kind || !down.site) continue;
    const to = down.site.name;
    const own = calmPool(STORIES[calmMood(kind)]), pool = own.length ? own : calmPool(STORIES.regular), fits = (q: RiderStory) => !q.fits || q.fits.test(to), drawn = draw(pool);
    const tale = n === 0 && kind === 'hurry' ? pool[0] : fits(drawn) ? drawn : pool.find(fits) ?? pool[0], t = TEMPERS[calmMood(kind)];
    const hello = tale.hello.replace('{to}', to);
    Object.assign(c, { praise: tale.bye[0], okay: tale.bye[1], grumble: tale.bye[2], chat: tale.chat[0] });
    if (tale.ouch) c.ouch = tale.ouch; else c.ouch = draw(t.ouch);
    c.slow = tale.slow ?? (t.slow && draw(t.slow));
    c.soul = { ...c.soul, tale };
    if (c.favor && tale.favor) Object.assign(c.favor, { text: tale.favor[0], thanks: tale.favor[1] });
    if (up.done) up.done = [c.who, hello];
    down.done = [c.who, c.okay];
  }
  placeRiders(p, job);
}

function dressDash(p: Plan, n: number, draw: Draw, extras: boolean, out: Dressing) {
  const s = p.steps[0];
  if (!s.intro || !s.site) return;
  const where = CLASSES.exec(s.text)?.[2] ?? s.site.name, nick = /\(([^)]+)\)$/.exec(where)?.[1];
  const was = /^Lecture’s about to start in .*?\.( This campus gives you just [^.]* between classes\.)? Hold Shift and run!$/.exec(s.intro[1]);
  if (!was) return;
  const tale = (out.dash = draw(L.DASHES)), ride = !!dashOf(p)?.ride;
  const place = nick ?? s.site.name;
  s.intro = [L.BUDDY, `${tale.start.replace('{to}', place)}${ride ? (n === 0 ? ` Take my bike! Hold ${named('sprint', 'Shift', 'drive')} to pedal hard.` : ' Take my bike!') : n === 0 ? ` Hold ${named('sprint', 'Shift', 'foot')} to sprint!` : ''}${was[1] ?? ''}`];
  if (!extras) return;
  out.stunts.set(s, n % 3 === 2 && !ride ? 'race' : 'trail');
  if (!hushed(s)) out.buddy = { at: s.at, yaw: s.yaw ?? 0, appearance: hostLook({ seed: 5150, outfit: 'student', backpack: true, shirt: '#7b4fd6' }), anim: 'wave' };
}

export function dressAll(list: Activity[], opts: () => DressOpts, within: (draws: () => void) => void = (draws) => draws()) {
  for (const a of list) {
    if (a.pack || (a.themed && a.kind !== 'dash') || !['delivery', 'taxi', 'dash'].includes(a.kind)) continue;
    const plain = a.plan;
    if (a.kind === 'dash') a.description = 'You overslept. Again. Sprint to class while your study buddy stalls.';
    if (a.kind === 'delivery') a.description = 'Rush orders, rival couriers and customers who won’t stand still. Every customer tips on how you did.';
    if (a.kind === 'taxi') a.description = 'Borrow a car for three passengers. Each has a story, a wish and a tip for drivers who play along.';
    a.plan = (from, n, rng) => {
      const plan = plain.call(a, from, n, rng);
      if (!plan || n < 0 || plan.script) return plan;
      try { within(() => dress(a, plan, n, opts())); } catch (e) { console.warn('[activities] dress', e); }
      const job = jobOf(plan);
      if (job?.cab) nameRiders(plan, job);
      return plan;
    };
  }
}
