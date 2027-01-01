import { lower } from '../hard-play-firesweep/words.ts';
import type { XZ } from '../../../../../core/data.ts';
import type { Icon } from '../../../icons.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { shuffled } from '../../../packs/jobs/shift.ts';
import { pick } from '../../../sites.ts';
import type { Call, Form, Place, PlanCtx, Recipe, Setting, SpotSpec } from '../api.ts';
import { find, makeCall } from '../kit.ts';
import { groundSpot } from '../scout/scout.ts';
import { assemble, baysInOrder, BODIES, carSpot, EVERYDAY, fit, free, inLot, juggle, kerbStop, openLot, order, pace, PRIZE_PAINT, PRIZES, PROPS, propSpot, reachable, ride, rowFrame, scene, shaded, standNear, type Body, type Frame, type Scene } from './layout.ts';

export const CAR_VARIANTS = ['engine', 'row', 'foodtruck', 'cargo'] as const;

interface Slot { at: XZ; yaw: number }
interface Lot { p: Place; base: Place; f: Frame; kerb: boolean; slots: Slot[]; len: number }

const lotOf = (p: Place): Lot => ({ p: p.setting === 'kerb' ? kerbStop(p) : p, base: p, f: rowFrame(p), kerb: p.setting === 'kerb', slots: baysInOrder(p), len: 0 });

function kerbSlots(l: Lot, bodies: Body[], gap = 1.6): Slot[] {
  const total = bodies.reduce((t, b) => t + b.len, 0) + gap * (bodies.length - 1);
  let u = -total / 2;
  l.len = total;
  return bodies.map((b) => { const at = l.f.at(u + b.len / 2); u += b.len + gap; return { at, yaw: l.f.fwdYaw }; });
}

function slotsFor(l: Lot, bodies: Body[], noseOut = false): Slot[] {
  if (l.kerb) return kerbSlots(l, bodies);
  const start = Math.max(0, (l.slots.length - bodies.length) >> 1);
  return bodies.map((_, i) => { const s = l.slots[start + i]; return { at: s.at, yaw: noseOut ? l.f.outYaw : l.f.inYaw }; });
}

const uOf = (f: Frame, q: XZ) => (q[0] - f.o[0]) * f.along[0] + (q[1] - f.o[1]) * f.along[1];

function watcher(c: PlanCtx, l: Lot, r: Recipe, end = -1, more: Partial<Scene['cast'][number]> = {}): Scene['cast'][number] {
  const us = r.spots.map((s) => uOf(l.f, s.at)), edge = end < 0 ? Math.min(...us) : Math.max(...us);
  const taken = r.spots.map((s) => s.at), out = l.kerb ? 6 : 4.5, d = l.kerb ? 3 : -1;
  const tries = [0, 1.5, 3].flatMap((k) => [d, d + 1.5, d + 3, d - 1].map((dd) => l.f.at(edge + end * (out + k), dd)));
  const at = standNear(c.roads.sites, l.base, tries, taken);
  const back = standNear(c.roads.sites, l.base, [l.f.at(edge + end * (out + 4), d + 1), l.f.at(edge + end * (out + 3), d + 2.5)], taken);
  return { at, back, idle: 'hands_on_hips', lead: true, ...more };
}

function cones(l: Lot, sc: Scene) {
  if (!l.kerb) return;
  for (const k of [0, 1, 2]) sc.dress.push({ form: 'cone', at: l.f.at(-l.len / 2 - 2.5 - k * 2.2, -1.1 + k * 0.6), yaw: k, model: PROPS.cone });
}

const where = (p: Place) => (p.setting === 'kerb' ? `on ${p.name}` : `in ${p.name}`);


const ENGINES = [
  { b: BODIES.beater, who: 'Proud owner', here: 'She only smokes like that on weekdays!', bye: 'She lives! Same time next Tuesday?', call: 'An old clunker’s engine is on fire' },
  { b: BODIES.wagon, who: 'Dad', here: 'I told the kids that light was decorative.', bye: 'Fine. I’ll check the oil. Happy?', call: 'A station wagon is cooking under the hood' },
  { b: BODIES.fullsize, who: 'Commuter', here: 'The manual said “warm up the engine.”', bye: 'I’m taking the bus. Forever.', call: 'Engine fire' },
  { b: BODIES.offroad, who: 'Adventurer', here: 'It’s off-road rated! This is a road!', bye: 'Next weekend: indoors.', call: 'An off-roader’s engine caught fire' },
];

function engine(c: PlanCtx, l: Lot): Call | null {
  const t = pace(c.level), e = pick(ENGINES, c.rng), prize = pick(PRIZES, c.rng);
  const third = c.level >= 5 && (l.kerb || l.slots.length >= 3);
  const bodies = third ? [e.b, prize, pick(EVERYDAY, c.rng)] : [e.b, prize];
  const [a, b, d] = slotsFor(l, bodies, true);
  const tank = local(a.at, a.yaw, -e.b.len * 0.38);
  const spots = [
    carSpot(a.at, a.yaw, 'Engine fire', t.tough(7.5), ride(e.b, c.rng), { lit: 1 }),
    groundSpot('tank', tank, a.yaw, 'Fuel tank', 1, { hazard: true, on: 0, up: 0.8 }),
    carSpot(b.at, b.yaw, prize.name, t.tough(4), ride(prize, c.rng, pick(PRIZE_PAINT, c.rng))),
  ];
  const recipe: Recipe = { spots, hazards: [{ at: 1, source: 0, fuse: t.fuse(7.5), catches: 2 }] };
  if (d) {
    spots.push(carSpot(d.at, d.yaw, bodies[2].name, t.tough(3.5), ride(bodies[2], c.rng)));
    recipe.chains = [{ row: [2, 3], every: t.slack(7), hold: 14 }];
  }
  const sc = scene({
    glum: 'Well. The tank was mostly optional.',
    guard: { 2: 'shield' },
    say: { cooled: ['Tank cooled!', 'Now hit the engine'], blown: ['Tank blew!', `The ${lower(prize.name)} caught`], 'caught:2': ['Tank blew!', `The ${lower(prize.name)} caught`] },
    quips: { good: ['Phew. I was saving that gas for spring.'], bad: ['That bang was not in the brochure!'], panic: ['The gas tank! I just filled it up!'] },
  });
  sc.cast.push(watcher(c, l, recipe));
  cones(l, sc);
  return assemble(c, 'car', 'engine', l.p, recipe, {
    title: 'Engine fire', call: fit(`${e.call} ${where(l.p)}!`, `${e.call}!`), go: fit(`Race to ${l.p.name}`, 'Race to the car fire'),
    goal: 'Put out the engine fire', advice: `Cool the fuel tank or it takes the ${lower(prize.name)} with it`, who: e.who, here: e.here, bye: e.bye,
  }, sc, {}, l.base.stop);
}


function row(c: PlanCtx, l: Lot): Call | null {
  const t = pace(c.level), n = l.kerb ? 4 : Math.min(5, l.slots.length);
  if (n < 4) return null;
  const prize = pick(PRIZES, c.rng), mixd = shuffled(EVERYDAY, c.rng);
  const bodies = Array.from({ length: n }, (_, i) => (i === n - 1 ? prize : mixd[i]));
  const slots = slotsFor(l, bodies, true);
  const idx = [1, ...bodies.map((_, i) => i).filter((i) => i !== 1)];
  const spots = idx.map((i, k) => carSpot(slots[i].at, slots[i].yaw, i === n - 1 ? `Show ${lower(prize.name)}` : bodies[i].name, t.tough(k ? 3.5 : 9), ride(bodies[i], c.rng, i === n - 1 ? pick(PRIZE_PAINT, c.rng) : undefined), k ? {} : { lit: 1 }));
  const at = (i: number) => idx.indexOf(i);
  const recipe: Recipe = { spots, chains: [
    { row: bodies.map((_, i) => i).filter((i) => i >= 1).map(at), every: t.race(9, 0.6), hold: 18 },
    { row: [at(1), at(0)], every: t.race(9, 0.6) + 3.5, hold: 18 },
  ] };
  const show = `show ${lower(prize.name)}`;
  const sc = scene({
    glum: 'My insurance guy just blocked my number.',
    guard: { [at(n - 1)]: 'collectibles' },
    say: { soaked: ['Firebreak!', 'That car won’t catch for now'], caught: ['It jumped!', 'Another car is burning'] },
    quips: { good: ['Yes! Wall it off!'], bad: ['Not the dominoes! Anything but dominoes!'], panic: [`The ${show} goes on stage at noon!`] },
  });
  sc.cast.push(watcher(c, l, recipe, 1));
  cones(l, sc);
  return assemble(c, 'car', 'row', l.p, recipe, {
    title: 'Parking row fire', call: fit(`Fire’s hopping down a row of cars ${where(l.p)}!`, 'Fire’s hopping down a row of parked cars!'),
    go: fit(`Race to ${l.p.name}`, 'Race to the burning row'), goal: 'Stop the fire running down the row',
    advice: 'Soak the cars on both sides before fighting the blaze', who: 'Car show judge', here: 'I parked it here because it looked safe!', bye: 'Not a scratch. Best in show!',
  }, sc, {}, l.base.stop);
}


function broadside(c: PlanCtx, l: Lot, b: Body): Slot | null {
  if (l.kerb) return kerbSlots(l, [b])[0];
  const sites = c.roads.sites;
  for (const d of [0, 1.5, -1]) {
    const ends = [-1, 0, 1].flatMap((k) => [-1.3, 1.3].map((o) => l.f.at((k * b.len) / 2, d + o)));
    if (ends.every((q) => openLot(sites, l.base, q, 0.6) && inLot(sites, l.base, q))) return { at: l.f.at(0, d), yaw: l.f.fwdYaw };
  }
  return null;
}

function beside(c: PlanCtx, l: Lot, tries: [number, number][], taken: XZ[]): XZ | null {
  for (const [u, d] of tries) {
    const q = l.f.at(u, d);
    if ((l.kerb ? free(c.roads.sites, l.base, q, 1) : openLot(c.roads.sites, l.base, q, 1)) && taken.every((t) => Math.hypot(t[0] - q[0], t[1] - q[1]) > 3)) return q;
  }
  return null;
}

const MENUS = [
  { dish: 'fried pickles', here: 'The fryer has opinions today!', bye: 'Lunch is on me. Extra soggy fries!' },
  { dish: 'corn dogs', here: 'I only dropped in one frozen corn dog. Or forty.', bye: 'The corn dogs salute you!' },
  { dish: 'cheese curds', here: 'Somebody asked for them extra crispy!', bye: 'Curds saved! You’re a curd hero.' },
];

function foodtruck(c: PlanCtx, l: Lot): Call | null {
  const t = pace(c.level), guest = pick(EVERYDAY, c.rng);
  const [parked, s] = l.kerb ? kerbSlots(l, [guest, BODIES.food], 2.5) : [null, broadside(c, l, BODIES.food)];
  if (!s) return null;
  const m = pick(MENUS, c.rng), d0 = l.kerb ? 3.6 : 4, e = l.len / 2;
  const one = parked ? parked.at : beside(c, l, [[-7, 0.5], [-7, 2.5], [-7.5, 4], [-3, d0]], []);
  const two = one && beside(c, l, l.kerb ? [[e + 3, d0], [-e - 3, d0], [e + 4, d0 + 1.5], [2, d0]] : [[7, 0.5], [7, 2.5], [7.5, 4], [1.5, d0], [-11, 1]], [one]);
  if (!one || !two) return null;
  const spots: SpotSpec[] = [
    carSpot(s.at, s.yaw, 'Food truck cab', t.tough(6), ride(BODIES.food, c.rng), { lit: 1 }),
    groundSpot('grease', local(s.at, s.yaw, -2), s.yaw, 'Fryer', t.tough(7), { lit: 1, on: 0, up: 2.9 }),
    parked ? carSpot(parked.at, parked.yaw, 'Customer’s car', t.tough(3.5), ride(guest, c.rng)) : propSpot('table', one, l.f.outYaw, 'Patio umbrella', t.tough(3.5), PROPS.shade, { up: 1.6 }),
    propSpot('table', two, l.f.outYaw, 'Lunch table', t.tough(3.5), PROPS.table2),
  ];
  const recipe: Recipe = { spots, ...juggle(c.level, 3, 2) };
  const sc = scene({
    glum: 'Today’s special is charcoal. Only charcoal.',
    say: { warn: ['Fryer flaring!', 'Get water on the fryer'], held: ['Fryer tamed!', `The ${m.dish} live on`], burst: ['Grease flare!', 'The fryer spat fire'], 'caught:2': ['Grease flare!', 'Fire jumped off the truck'], 'caught:3': ['It spread!', 'The lunch table caught'] },
    quips: { good: [`My ${m.dish}! Beautiful!`], bad: ['That’s coming out of the tip jar!'], panic: ['The fryer’s about to spit!'] },
  });
  const sign = beside(c, l, [[2, d0 - 0.5], [-1, d0 - 0.5], [4.5, d0 + 2]], [one, two]);
  if (sign) sc.dress.push({ form: 'bin', at: sign, yaw: l.f.outYaw, model: PROPS.sign });
  sc.cast.push(watcher(c, l, recipe, -1, { look: { outfit: 'staff', occupation: 'food_service' } }));
  sc.cast.push(watcher(c, l, recipe, 1, { lead: false, idle: 'film' }));
  cones(l, sc);
  return assemble(c, 'car', 'foodtruck', l.p, recipe, {
    title: 'Food truck fire', call: fit(`The food truck ${where(l.p)} is flambéing itself!`, 'A food truck is flambéing itself!'),
    go: fit(`Race to ${l.p.name}`, 'Race to the food truck'), goal: 'Save the food truck',
    advice: 'Keep the cab fire off the table and hit the fryer before it flares', who: 'Fry cook', here: m.here, bye: m.bye,
  }, sc, {}, l.base.stop);
}


interface Cargo { b: Body; what: string; icon: Icon; who: string; here: string; bye: string; glum: string; saved: string; lost: string; prop: string }
const CARGO: Cargo[] = [
  { b: BODIES.van, what: 'Wedding cake', icon: 'food', who: 'Baker', here: 'Five tiers! The bride is already crying!', bye: 'Slightly damp cake. We’ll call it rustic.', glum: 'It’s a toasted wedding now.', saved: 'Cake saved!', lost: 'Cake’s toast!', prop: PROPS.boxes },
  { b: BODIES.van, what: 'Band’s sousaphones', icon: 'music', who: 'Band manager', here: 'Twelve sousaphones! They’re rented!', bye: 'The brass section owes you a fanfare.', glum: 'Guess we’re an a cappella band now.', saved: 'Brass saved!', lost: 'Sousaphones melted!', prop: PROPS.crates },
  { b: BODIES.shuttle, what: 'Final exams', icon: 'book', who: 'Teaching assistant', here: 'Four hundred exams! Nobody wants a retake!', bye: 'The exams survived. The students are furious.', glum: 'Everyone gets an A. Don’t tell the dean.', saved: 'Exams saved!', lost: 'Exams are ash!', prop: PROPS.boxes },
  { b: BODIES.reefer, what: 'Ice cream', icon: 'food', who: 'Ice cream driver', here: 'Nine hundred cones and the freezer’s toast!', bye: 'Still frozen! Mostly! Have a cone.', glum: 'Introducing our new milkshake soup.', saved: 'Ice cream saved!', lost: 'Total meltdown!', prop: PROPS.crates },
];

function cargo(c: PlanCtx, l: Lot): Call | null {
  const t = pace(c.level), k = pick(CARGO, c.rng), other = pick([BODIES.beater, BODIES.wagon, BODIES.fastback], c.rng);
  let a: Slot; let b: Slot;
  if (l.kerb) [a, b] = kerbSlots(l, [other, k.b], 2.2);
  else {
    const sites = c.roads.sites, half = k.b.len / 2, u = 2.5;
    const ok = [-half, 0, half].every((o) => [-1.3, 1.3].every((d) => openLot(sites, l.base, l.f.at(u + o, d), 0.6) && inLot(sites, l.base, l.f.at(u + o, d))));
    const near = l.f.at(u - half - 3.2);
    if (!ok || !openLot(sites, l.base, near, 2) || !inLot(sites, l.base, near)) return null;
    a = { at: near, yaw: l.f.outYaw }; b = { at: l.f.at(u), yaw: l.f.fwdYaw + Math.PI };
  }
  const hold = local(b.at, b.yaw, -k.b.len * 0.22), tall = k.b.kind === 'truck' ? 3.3 : k.b === BODIES.shuttle ? 2.4 : 1.9;
  const spots = [
    carSpot(a.at, a.yaw, `Burning ${lower(other.name)}`, t.tough(9), ride(other, c.rng), { lit: 1 }),
    carSpot(b.at, b.yaw, k.b.name, t.tough(4), ride(k.b, c.rng, '#f1f1ec')),
    groundSpot('tank', hold, b.yaw, k.what, t.tough(3.5), { lit: 1, on: 1, up: tall }),
  ];
  const recipe: Recipe = { spots, stakes: [{ at: 2, fuse: t.race(9, 0.85), what: k.what, catches: 1 }] };
  const sc = scene({
    glum: k.glum, guard: { 1: k.icon },
    say: { saved: [k.saved, k.what], lost: [k.lost, 'The whole van is going up'], 'caught:1': [k.lost, 'Now the whole van is burning'] },
    quips: { good: ['You beautiful, soggy genius!'], bad: ['Nooo! I signed for that!'], panic: [`Forget that car! Save the ${lower(k.what)}!`] },
  });
  const ub = uOf(l.f, hold), box = beside(c, l, [[ub, l.kerb ? 3.2 : 3.4], [ub + 1.5, 4.5], [ub + 5, 3.5]], []);
  if (box) sc.dress.push({ form: 'bin', at: box, yaw: l.f.outYaw + 0.3, model: k.prop });
  sc.cast.push(watcher(c, l, recipe, 1, { look: { outfit: 'staff', occupation: 'worker' } }));
  cones(l, sc);
  return assemble(c, 'car', 'cargo', l.p, recipe, {
    title: 'Cargo fire', call: fit(`Precious cargo burning ${where(l.p)}: ${lower(k.what)}!`, `Precious cargo is burning: ${lower(k.what)}!`),
    go: fit(`Race to ${l.p.name}`, 'Race to the delivery van'), goal: 'Put out the fires',
    advice: `Save the ${lower(k.what)} first, then the big fire`, who: k.who, here: k.here, bye: k.bye,
  }, sc, {}, l.base.stop);
}


const BUILD: Record<string, { make: (c: PlanCtx, l: Lot) => Call | null; bays: number; width: number; kerb: number }> = {
  engine: { make: engine, bays: 3, width: 8, kerb: 0.45 },
  row: { make: row, bays: 5, width: 9, kerb: 0.2 },
  foodtruck: { make: foodtruck, bays: 4, width: 9, kerb: 0.5 },
  cargo: { make: cargo, bays: 4, width: 9, kerb: 0.5 },
};

function attempt(c: PlanCtx, v: string, settings: Setting[], strict: boolean): Call | null {
  const B = BUILD[v];
  const made = new Map<Place, Call>();
  let tries = 0;
  const p = find(c, settings, { bays: B.bays, accept: (q) => {
    if (!q.bays || q.bays.length < 2) return false;
    if (strict && q.setting === 'kerb' && q.stop.width < B.width) return false;
    if (strict && q.setting !== 'kerb' && shaded(q)) return false;
    if (tries++ > 6) return false;
    const call = B.make(c, lotOf(q));
    if (!call || !reachable(call.place, call.recipe)) return false;
    made.set(q, call); return true;
  } });
  const call = p && made.get(p);
  if (!p || !call) return null;
  call.stop.leg = p.stop.leg;
  call.time = makeCall(c, 'car', v, call.place, call.recipe, call.lines).time;
  return call;
}

function lastResort(c: PlanCtx): Place | null {
  const s = c.roads.find(c.from, c.near, c.far, c.rng, { avoid: [...c.avoid], rough: c.rough }) ?? c.roads.find(c.from, 40, c.far + 500, c.rng, { rough: c.rough });
  if (!s) return null;
  const bays = [-3.5, 3.5].map((u) => ({ at: local(s.center, s.yaw, u, s.width / 2 - 1.2), yaw: s.yaw }));
  return { setting: 'kerb', name: s.name, stop: s, center: local(s.center, s.yaw, 0, s.width / 2 - 1.2), bays };
}

export function planCar(c: PlanCtx): Call | null {
  const vs = order(c, 'car', CAR_VARIANTS);
  for (const v of c.rough ? [] : vs.slice(0, 2)) {
    const lot: Setting[] = c.rng() < 0.25 ? ['tailgate', 'lot'] : ['lot'];
    const ways: Setting[][] = c.rng() < BUILD[v].kerb ? [['kerb'], lot] : [[...lot, 'kerb'], lot];
    for (const w of ways) { const call = attempt(c, v, w, true); if (call) return call; }
  }
  const v = c.variant && BUILD[c.variant] ? c.variant : 'engine';
  const call = attempt(c, v, ['kerb'], false) ?? (v !== 'engine' ? attempt(c, 'engine', ['kerb'], false) : null);
  if (call) return call;
  const p = lastResort(c);
  return p ? engine({ ...c, level: Math.min(c.level, 4) }, lotOf(p)) : null;
}
