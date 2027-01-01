import type { XZ } from '../../../../../core/data.ts';
import { personaOf } from '../../../../characters/api.ts';
import { dist } from '../../../graph.ts';
import { local, type Stop } from '../../../packs/jobs/roads.ts';
import { hardness, mix } from '../../../packs/jobs/rules.ts';
import { pick } from '../../../sites.ts';
import { REACH, type Call, type Facade, type Lines, type Place, type PlanCtx, type Recipe, type Setting, type SpotSpec, type StakesSpec, type VictimSpec } from '../api.ts';
import { find, makeCall } from '../kit.ts';
import { fireRole } from '../people.ts';
import { facadeOf, groundSpot, onFacade, sideOf, wallSpot } from '../scout/scout.ts';
import { grit } from '../sim/sim.ts';
import { across, ahead, aside, facing, fitting, inLot, joins, near, onward, Plot, porchOf, slide, tapFor, watchers } from './ground.ts';
import { margin, schedule, sized, type Note } from './order.ts';

type Job = StakesSpec | VictimSpec;

const decoyCost = (level: number) => mix(9, 8.4, hardness(level));
const work = (c: PlanCtx, s: number) => s * (1 + (grit(c.level) - 1) * 0.4);

export const PEOPLE = ['Theo', 'Dana', 'Marcus', 'Lena', 'Omar', 'Jess', 'Ravi', 'Bea', 'Kofi', 'Nina', 'Jordan'];
export const trapped = (seed: number, role: string, home = '') => personaOf({ role: fireRole(role, home), seed, names: PEOPLE });

function stake(at: number, n: Note, catches?: number): StakesSpec {
  return { at, fuse: 0, what: n.bar, ...(catches === undefined ? {} : { catches }), extra: { triage: n } };
}
function person({ name, gender }: ReturnType<typeof trapped>, role: string, at: XZ, blocker: number, how: VictimSpec['how'], n: Omit<Note, 'bar' | 'goal'> & { goal?: string }, out?: XZ, home = ''): VictimSpec {
  return { name, gender, role, at, safe: at, blockers: [blocker], fuse: 0, how, extra: { triage: { bar: `Free ${name}`, goal: `Free ${name} the ${role.toLowerCase()}`, ...n }, home, drawn: true, ...(out ? { out } : {}) } };
}

const fit = (long: string, short: string) => (long.length < 78 ? long : short);

interface Scene { place: Place; recipe: Recipe; order: Job[]; lines: Lines; plot: Plot; decoy: string }

function finish(c: PlanCtx, variant: string, s: Scene): Call {
  const { place, recipe, order, plot } = s, stop = place.stop;
  schedule(recipe, order, margin(c.level));
  recipe.spots[0].extra = { ...recipe.spots[0].extra, decoy: s.decoy };
  for (const v of recipe.victims ?? []) v.safe = plot.refuge(v.at, recipe.spots);
  const busy = [...recipe.spots.map((q) => q.at), ...(recipe.victims ?? []).flatMap((v) => [v.at, v.safe])];
  const hydrant = tapFor(c.roads, place, busy);
  return makeCall(c, 'triage', variant, place, recipe, s.lines, { hydrant, crowd: watchers(c.roads, stop, -sideOf(stop, place.center), [...busy, hydrant.at]) });
}

function scoutFor(c: PlanCtx, settings: readonly Setting[], more: { width?: number; bays?: number }, lay: (p: Place) => Scene | null): Scene | null {
  let got: Scene | null = null;
  const p = find(c, settings, { ...more, accept: (q) => !!(got = lay(q)) });
  const s = got as Scene | null;
  if (!p || !s) return null;
  s.place.stop = { ...s.place.stop, leg: Math.max(20, p.stop.leg + ahead(p.stop, s.place.stop.center)) };
  return s;
}

function stopNear(c: PlanCtx, s: Stop, spots: SpotSpec[], lead = 2): Stop | null {
  const u0 = ahead(s, spots[0].at);
  for (const back of [lead, lead + 3, 0, lead + 6, -3, -6, -9]) {
    const m = slide(c.roads, s, u0 - back);
    if (!m) continue;
    const d0 = dist(m.center, spots[0].at);
    if (spots.every((q, i) => dist(m.center, q.at) <= REACH && (!i || !q.lit || dist(m.center, q.at) > d0 + 0.8))) return m;
  }
  return null;
}


const LOTS = [
  {
    decoy: ['Empty cargo van', 'That van was empty anyway'], prize: 'Dean’s roadster',
    guard: { bar: 'Dean’s roadster', goal: 'Keep the fire off the dean’s roadster', why: 'The dean’s roadster is parked right beside it', icon: 'shield', won: 'Roadster saved!', lost: 'Roadster’s toast!', cheer: 'The dean will never know. Probably.', groan: 'Well, the dean’s taking the bus now.' },
    load: { label: 'Catering SUV', bar: 'Wedding cake', goal: 'Save the wedding cake in the SUV', why: 'A five-tier wedding cake is riding in that SUV', icon: 'food', won: 'Cake saved!', lost: 'Cake flambéed!', cheer: 'The cake lives! Slightly toasted.', groan: 'I hope the bride likes crème brûlée.' },
    role: 'Commuter', cheer: 'My parking permit survived! So did I!', groan: 'I climbed out myself. Very athletic.',
    here: 'I only left the engine running for one semester!', bye: 'I’m walking from now on. Forever.',
  },
  {
    decoy: ['Junked minivan', 'That minivan was headed for the scrapyard'], prize: 'Professor’s coupe',
    guard: { bar: 'Prof’s coupe', goal: 'Keep the fire off the professor’s coupe', why: 'A professor’s shiny coupe sits next to it', icon: 'shield', won: 'Coupe saved!', lost: 'Coupe cooked!', cheer: 'Extra credit for everybody!', groan: 'Guess we’re all failing that class.' },
    load: { label: 'Band’s SUV', bar: 'Band gear', goal: 'Save the band gear in the SUV', why: 'The marching band’s tubas are in that SUV', icon: 'music', won: 'Tubas saved!', lost: 'Tubas melted!', cheer: 'The tubas will oompah again!', groan: 'Tonight’s concert is just kazoo.' },
    role: 'Tailgater', cheer: 'You saved me AND my foam finger!', groan: 'I got out. My foam finger needs a minute.',
    here: 'Somebody said “warm up the car.” Not like this!', bye: 'Best parking job I’ve seen all year.',
  },
] as const;

function lotScene(c: PlanCtx, p: Place, t: (typeof LOTS)[number], seed: number): Scene | null {
  if (!p.bays || p.bays.length < 4) return null;
  const kerb = p.setting === 'kerb', from = local(p.stop.center, p.stop.yaw, -30);
  const bays = [...p.bays];
  if (dist(from, bays[0].at) > dist(from, bays[bays.length - 1].at)) bays.reverse();
  if (kerb && p.stop.width < 8) return null;
  const plot = new Plot(c.roads, p.stop), inside = inLot(c.roads, p);
  if (!kerb && p.lot) plot.lot = inside;
  const car = (k: number, label: string, kind: NonNullable<SpotSpec['car']>['kind'], color?: string, model?: string) =>
    groundSpot('car', bays[k].at, bays[k].yaw, label, 4, { car: { kind, ...(color ? { color } : {}), ...(model ? { model } : {}) } });
  const n = bays.length, last = n - 1;
  const iLoad = last - 3, iTrap = last - 2, iGuard = last - 1;
  const spots: SpotSpec[] = [sized(car(0, t.decoy[0], 'van', '#8d8a80', 'veh_car_van_cargo'), decoyCost(c.level), 1)];
  for (const b of bays) plot.take(b.at, kerb ? 2.2 : 1.5);
  const prize = car(last, t.prize, 'sports', '#e8590c');
  const order: Job[] = [], full = n >= 6, k = full ? iTrap : 1;
  if (full) spots.push(sized(car(iLoad, t.load.label, 'suv'), work(c, 2.6), 0.8));
  const guard = spots.length;
  spots.push(sized(car(iGuard, 'Smoking sedan', 'sedan'), work(c, full ? 2.4 : 2.6), 0.8));
  const trap = sized(car(k, 'Hatchback', 'hatchback'), work(c, 1.8), 1, true);
  spots.push(trap, prize);
  const b = bays[k], side = sideOf(p.stop, b.at), u = ahead(p.stop, b.at), edge = p.stop.width / 2;
  const stand = kerb
    ? plot.claim([[0, 2.4], [1.5, 2.4], [-1.5, 2.4], [0, 3.4], [3, 3], [-3, 3], [1, 4.5]].map(([f, r]) => local(p.stop.center, p.stop.yaw, u + f, side * (edge + r))), 0.4, 0.4)
    : plot.claim([[-3.4, 1.2], [-3.4, -1.2], [-3.6, 0], [-4.2, 1], [3.4, 1.2], [3.4, -1.2], [3.6, 0]].map(([f, r]) => local(b.at, b.yaw, f, r)).sort((x, y) => dist(x, p.stop.center) - dist(y, p.stop.center)), 0.4, 0.3);
  order.push(stake(guard, { ...t.guard, over: guard + 2 }, guard + 2));
  if (full) order.push(stake(1, t.load));
  if (!stand) return null;
  const v = trapped(seed, t.role), who = v.name;
  order.unshift(person(v, t.role, stand, spots.indexOf(trap), 'cornered', { why: `${who} is pinned behind that fire`, cheer: t.cheer, groan: t.groan }));
  const stop = kerb && spots.every((q) => dist(p.stop.center, q.at) <= REACH) ? p.stop : stopNear(c, p.stop, spots, 1);
  if (!stop) return null;
  plot.stop = stop;
  const mid = bays[n >> 1].at;
  return {
    place: { ...p, stop, center: mid }, recipe: { spots }, order, plot, decoy: t.decoy[1],
    lines: {
      title: kerb ? 'Curbside chaos' : 'Parking lot panic',
      call: fit(`Cars ablaze ${kerb ? 'on' : 'at'} ${p.name}! Pick your battles.`, 'Several cars ablaze! Pick your battles.'),
      go: fit(`Race to ${p.name}`, 'Race to the burning cars'), goal: 'Save what matters first',
      advice: 'The biggest fire can wait. Read the scene', who: 'Lot regular', here: t.here, bye: t.bye,
    },
  };
}

export function lot(c: PlanCtx): Call | null {
  const t = pick(LOTS, c.rng), seed = Math.floor(c.rng() * 1e6), lay = (p: Place) => lotScene(c, p, t, seed);
  const s = scoutFor(c, ['lot'], { bays: 6 }, lay) ?? scoutFor(c, ['lot'], { bays: 4 }, lay);
  return s && finish(c, 'lot', s);
}
export function kerbLot(c: PlanCtx): Call | null {
  const t = pick(LOTS, c.rng), seed = Math.floor(c.rng() * 1e6);
  const s = scoutFor(c, ['kerb'], { bays: 4 }, (p) => lotScene(c, p, t, seed));
  return s && finish(c, 'lot', s);
}


const EATS = /^(asian|burrito|restaurant|fast|noodles|bakery|pizza|sandwich|mediterranean|chicken|bbq|coffee|dessert|tea)$/;
const TREATS: Record<string, [string, string]> = {
  pizza: ['Pizza ovens', 'forty game-day pizzas'], bakery: ['Birthday cakes', 'a dozen birthday cakes'], dessert: ['Ice cream', 'the whole ice cream freezer'],
  coffee: ['Espresso bar', 'a very fancy espresso machine'], tea: ['Boba stash', 'a month of boba'], noodles: ['Secret broth', 'the secret broth'],
  asian: ['Lunch rush', 'the entire lunch rush'], burrito: ['Guacamole', 'a bathtub of guacamole'], bbq: ['Brisket', 'a brisket smoked since Tuesday'],
  chicken: ['Wing order', 'a 500-wing order'], sandwich: ['Party sub', 'a six-foot party sub'],
};

function neighbours(c: PlanCtx, p: Place, f: Facade) {
  const dir = onward(f, p.stop);
  return c.roads.sites.shops
    .filter((s) => EATS.test(s.kind) && s.building && s.business.id !== p.extra?.business && s.business.name !== p.name && dist(s.at, f.at) < 40 && fitting(s.business.name))
    .map((s) => ({ s, u: dir * ((s.at[0] - f.at[0]) * f.along[0] + (s.at[1] - f.at[1]) * f.along[1]), o: (s.at[0] - f.at[0]) * f.out[0] + (s.at[1] - f.at[1]) * f.out[1] }))
    .filter((q) => Math.abs(q.o) < 18)
    .sort((a, b) => Math.abs(a.u) - Math.abs(b.u));
}

const short = (n: string) => n.replace(/ (Restaurant|Kitchen|Grill|Cafe|Café)$/i, '').trim();
const named = (n: string | undefined, tail: string, plain: string) => (n && `${short(n)} ${tail}`.length <= 22 ? `${short(n)} ${tail}` : plain);

function rowScene(c: PlanCtx, p: Place, seed: number, strict: boolean): Scene | null {
  const f = p.facade;
  if (!f || dist(f.at, p.stop.center) > 20) return null;
  const nb = neighbours(c, p, f);
  if (strict && !nb.length) return null;
  const dir = onward(f, p.stop), h = f.width / 2 - 1.2, yaw = facing(f), plot = new Plot(c.roads, p.stop);
  const gap = dist(f.at, p.stop.center) - p.stop.width / 2;
  const porch = porchOf(f), out = Math.max(porch + 1.2, Math.min(3.2, Math.max(1.6, gap - 2)));
  const U = (x: number) => x * dir;

  const bin = plot.claim(near(f, U(-h - 1), out), 1.2, 0.5);
  const decoy = sized(bin ? groundSpot('dumpster', bin, yaw, 'Cardboard dumpster', 1) : wallSpot(f, 'window', U(-h), 1, 'Empty storeroom', 1), decoyCost(c.level), 1);

  let g = f, gu = U(h * 0.15), other = nb.find((q) => q.s.building!.id === f.building.id);
  const nextDoor = nb.find((q) => q.s.building!.id !== f.building.id && q.u > 4 && q.u < 26);
  if (nextDoor && joins(c.roads, nextDoor.s.building!)) {
    const hit = facadeOf(c.roads.sites, nextDoor.s.building!, onFacade(f, U(h + 6)), 6);
    if (hit && hit.f.out[0] * f.out[0] + hit.f.out[1] * f.out[1] > 0.85 && ahead(p.stop, hit.f.at) > 3 && ahead(p.stop, hit.f.at) < 18) {
      g = hit.f; gu = -onward(g, p.stop) * (g.width / 2 - 1.5); other = nextDoor;
    }
  }
  const own = c.roads.sites.shops.find((s) => s.business.id === p.extra?.business || s.business.name === p.name);
  const kind = (other?.s ?? own)?.kind ?? '';
  const [treat, full] = TREATS[kind] ?? ['Dinner rush', 'the whole dinner rush'];
  const shop = other?.s.business.name ?? p.name;

  const doorU = f.door !== undefined && f.door * dir > -h + 5 ? f.door : U(h - 1);
  if (g === f && Math.abs(gu - doorU) < 4) gu = doorU - dir * 4.5;
  if (g === f && gu * dir < -h + 3.5) return null;
  if (g === f && Math.abs(gu - U(-h * 0.3)) < 2.5 && Math.abs(gu + dir * 4) > g.width / 2 - 1) return null;
  const stand = plot.claim([onFacade(f, doorU, porch + 1), onFacade(f, doorU, porch + 1.4), onFacade(f, doorU + 0.8, porch + 1.2), onFacade(f, doorU - 0.8, porch + 1.2)], 0.35, 0.5);
  if (!stand) return null;
  const bo = Math.max(out + 0.4, porch + 3);
  const block = plot.claim([onFacade(f, doorU - dir * 1.3, bo), onFacade(f, doorU + dir * 1.3, bo), onFacade(f, doorU, bo + 0.2), onFacade(f, doorU - dir * 2.6, bo - 0.6), onFacade(f, doorU + dir * 2.6, bo - 0.6)], 0.5, 0.6);
  if (!block) return null;

  const gd = onward(g, p.stop);
  const grease = plot.claim(near(g, gu + gd * 2.5, out), 0.7, 1.2) ?? plot.claim(near(f, U(h + 3), out), 0.7, 1.2);
  if (!grease) return null;
  const dineU = Math.max(-g.width / 2 + 1, Math.min(g.width / 2 - 1, gu + gd * 4));
  const spots: SpotSpec[] = [
    decoy,
    sized(wallSpot(g, 'window', gu, 0, named(other?.s.business.name, 'kitchen', 'Kitchen window'), 1, other ? { extra: { proper: true } } : {}), work(c, 2.6), 0.8),
    sized(groundSpot('bin', block, yaw, 'Bins at the door', 1), work(c, 1.8), 1, true),
    sized(groundSpot('grease', grease, yaw, 'Fryer oil bin', 1), work(c, 1.6), 0.75),
    Math.abs(dineU - gu) > 2.5 ? wallSpot(g, 'window', dineU, g.floors > 1 ? 1 : 0, 'Dining room', 4) : wallSpot(f, 'window', U(-h * 0.3), 1, 'Dining room', 4),
  ];
  const v = trapped(seed, 'Line cook'), who = v.name;
  const order: Job[] = [
    stake(3, { bar: 'Dining room', goal: 'Douse the fryer oil before it spreads', why: 'That oil bin is about to light the dining room', icon: 'shield', over: 4, won: 'Dining room safe!', lost: 'Oil went up!', cheer: 'Table for two is still available!', groan: 'I told them to empty that oil in March.' }, 4),
    person(v, 'Line cook', stand, 2, doorU === f.door && !porch ? 'door' : 'cornered', { why: `${who} can’t get past the burning bins`, cheer: 'Thanks! Soup’s on the house. It’s mostly water now.', groan: 'I vaulted the counter. Don’t tell my manager.' }, f.out),
    stake(1, { bar: treat, goal: fit(`Save the ${treat.toLowerCase()} at ${shop}`, `Save the ${treat.toLowerCase()}`), why: `That kitchen holds ${full}`, icon: kind === 'coffee' || kind === 'tea' ? 'coffee' : 'food', won: `${treat} saved!`, lost: 'Well done. Too done.', cheer: 'Lunch is back on! Extra crispy today.', groan: 'New special: everything blackened.' }),
  ];
  const stop = stopNear(c, p.stop, spots, 0);
  if (!stop) return null;
  plot.stop = stop;
  return {
    place: { ...p, stop }, recipe: { spots }, order, plot, decoy: bin ? 'That dumpster is just cardboard' : 'That storeroom is empty',
    lines: {
      title: 'Restaurant row',
      call: fit(`Kitchen fires spreading by ${p.name}! Choose wisely.`, 'Kitchen fires all down the row! Choose wisely.'),
      go: fit(`Race to ${p.name}`, 'Race to restaurant row'), goal: 'Save what matters first',
      advice: 'Quick, urgent fires first. The big one can wait', who: 'Shift manager',
      here: 'The special was “flaming.” We overcommitted!', bye: 'Free appetizers for life. Cold ones.',
    },
  };
}

export function row(c: PlanCtx): Call | null {
  const seed = Math.floor(c.rng() * 1e6);
  const s = scoutFor(c, ['kitchen'], { width: 12 }, (p) => rowScene(c, p, seed, true)) ?? scoutFor(c, ['kitchen'], { width: 10 }, (p) => rowScene(c, p, seed, false));
  return s && finish(c, 'row', s);
}


const HOMES = [
  { treat: 'Thesis laptop', full: 'Six years of unbacked-up thesis sit', icon: 'book', won: 'Thesis saved!', lost: 'Thesis toasted!', cheer: 'My thesis! I’m backing it up tonight. Or Friday.', groan: 'Chapter one again. I remember the title.' },
  { treat: 'Comic stash', full: 'A mint comic collection sits', icon: 'book', won: 'Comics saved!', lost: 'Comics crisped!', cheer: 'Issue #1 lives! Slightly wavy now.', groan: 'My comics are now a very rare ash variant.' },
  { treat: 'Game consoles', full: '900 hours of game saves sit', icon: 'bolt', won: 'Saves saved!', lost: 'Game over!', cheer: 'My save files! You’re player one forever.', groan: '900 hours. Gone. I needed fresh air anyway.' },
] as const;

const bigWall = (f: Facade, u: number, label: string) => (f.floors <= 2 && f.height < 9 ? wallSpot(f, 'roof', u, 0, label, 1) : wallSpot(f, 'window', u, 1, label, 1));

function jumpScene(c: PlanCtx, p: Place, t: (typeof HOMES)[number], seed: number): Scene | null {
  const f = p.facade;
  if (!f || dist(f.at, p.stop.center) > 22) return null;
  const g = across(c.roads, f, p.stop, 7);
  if (!g) return null;
  const plot = new Plot(c.roads, p.stop), df = onward(f, p.stop), dg = onward(g, p.stop);
  const hf = f.width / 2 - 1.2, hg = g.width / 2 - 1.2;
  const decoy = sized(bigWall(f, -df * hf, f.floors <= 2 && f.height < 9 ? 'Vacant attic' : 'Vacant unit'), decoyCost(c.level), 1);
  const meet = local(p.stop.center, p.stop.yaw, -30);

  const behind = (u: number) => dist(meet, onFacade(g, u, 2)) > dist(meet, decoy.at) + 1;
  const doorU = g.door !== undefined && Math.abs(g.door) < hg && behind(g.door) ? g.door : dg * hg * 0.5;
  const away = doorU * dg > 0 ? -dg : dg;
  const winU = Math.max(-hg, Math.min(hg, doorU + away * 5));
  if (Math.abs(winU - doorU) < 3) return null;
  const gap = Math.abs(aside(p.stop, g.at)) - p.stop.width / 2, porch = porchOf(g), out = Math.max(porch + 3, Math.min(3, Math.max(2.2, gap - 2)));
  const stand = plot.claim([onFacade(g, doorU, porch + 1), onFacade(g, doorU, porch + 1.4), onFacade(g, doorU + 0.8, porch + 1.2), onFacade(g, doorU - 0.8, porch + 1.2)], 0.35, 0.5);
  const block = stand && plot.claim([onFacade(g, doorU - away * 1.2, out), onFacade(g, doorU + away * 1.2, out), onFacade(g, doorU, out + 0.4), onFacade(g, doorU - away * 2.6, out - 0.6), onFacade(g, doorU + away * 2.6, out - 0.6)], 0.5, 0.6);
  if (!stand || !block) return null;
  const spots: SpotSpec[] = [
    decoy,
    sized(wallSpot(g, 'window', winU, g.floors > 1 ? 1 : 0, 'Opposite window', 1), work(c, 2.6), 0.8),
    sized(groundSpot('bin', block, facing(g), 'Opposite bins', 1), work(c, 1.8), 1, true),
  ];
  const spreadU = [winU + away * 4, -away * hg, doorU - away * 4].find((u) => Math.abs(u) <= hg + 0.5 && Math.abs(u - winU) > 2.5);
  const table = spreadU === undefined ? plot.claim(near(g, winU + away * 2, out + 0.5), 0.9, 1) : null;
  const more = spreadU !== undefined || !!table;
  if (more) spots.push(table ? groundSpot('table', table, facing(g), 'Picnic table', 4) : wallSpot(g, 'window', spreadU!, 0, 'Next room', 4));
  const home = g.building.name ?? '', v = trapped(seed, 'Resident', home), a = v.name;
  const order: Job[] = [
    person(v, 'Resident', stand, 2, doorU === g.door && !porch ? 'door' : 'cornered', { goal: `Free ${a} across the street`, why: `The fire jumped the street and trapped ${a}`, cheer: 'I was napping! What a way to wake up.', groan: 'Took the window. Nailed the landing. Mostly.' }, g.out, home),
    stake(1, { bar: t.treat, goal: `Save the ${t.treat.toLowerCase()} across the street`, why: `${t.full} in that room`, icon: t.icon, won: t.won, lost: t.lost, cheer: t.cheer, groan: t.groan }, more ? 3 : undefined),
  ];
  if (c.level >= 4) {
    const yardU = -away * (hg + 2.5);
    const grill = plot.claim(near(g, yardU, out + 0.3).filter((q) => dist(meet, q) > dist(meet, decoy.at) + 1), 0.6, 2);
    if (grill) {
      spots.push(sized(groundSpot('grill', grill, facing(g), 'Runaway grill', 1), work(c, 2), 0.8));
      const spread = order[1] as StakesSpec, catches = spread.catches;
      delete spread.catches;
      order.splice(1, 0, stake(spots.length - 1, { bar: 'Cookout', goal: 'Save the cookout across the street', why: 'The whole block’s cookout is on that grill', icon: 'food', won: 'Cookout saved!', lost: 'Cookout charred!', cheer: 'Burgers are medium-well. Ish.', groan: 'Anyone want charcoal? We have plenty.' }, catches));
    }
  }
  let stop: Stop | null = null;
  const approach = (m: Stop) => local(m.center, m.yaw, -30);
  for (const u of [-4, -2, -6, 0, 2, -8, -10, 4]) {
    const m = slide(c.roads, p.stop, u) ?? (u === 0 ? p.stop : null);
    if (!m) continue;
    const d0 = dist(m.center, decoy.at);
    const a0 = approach(m);
    if (spots.every((q, i) => dist(m.center, q.at) <= REACH && (!i || !q.lit || (dist(m.center, q.at) > d0 + 0.5 && dist(a0, q.at) > dist(a0, decoy.at))))) { stop = m; break; }
  }
  if (!stop) return null;
  plot.stop = stop;
  return {
    place: { ...p, facade: g, stop, center: stop.center }, recipe: { spots }, order, plot, decoy: 'That side is vacant',
    lines: {
      title: 'Jumped the street',
      call: fit(`Fire at ${p.name} just jumped the street!`, 'A fire just jumped across the street!'),
      go: fit(`Race to ${p.name}`, 'Race to the fire'), goal: 'Check both sides of the street',
      advice: 'Look across the street before you spray', who: 'Neighbor',
      here: 'The wind picked a side. It picked both!', bye: 'Next block party: strictly no candles.',
    },
  };
}

export function jump(c: PlanCtx): Call | null {
  const t = pick(HOMES, c.rng), seed = Math.floor(c.rng() * 1e6);
  for (let i = 0; i < (c.rough ? 1 : 3); i++) {
    const s = scoutFor(c, ['apartments', 'house', 'dorm'], { width: 8 }, (p) => jumpScene(c, p, t, seed));
    if (s) return finish(c, 'jump', s);
  }
  return null;
}
