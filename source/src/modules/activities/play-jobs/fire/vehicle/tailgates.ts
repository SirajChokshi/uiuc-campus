import { lower } from '../hard-play-firesweep/words.ts';
import type { Anim } from '../../../../characters/api.ts';
import { dist } from '../../../graph.ts';
import { pick } from '../../../sites.ts';
import type { Call, Place, PlanCtx, Recipe, Setting, SpotSpec } from '../api.ts';
import { forcedCall } from '../debug.ts';
import { find } from '../kit.ts';
import { groundSpot } from '../scout/scout.ts';
import { assemble, BODIES, carSpot, facing, fit, free, inLot, juggle, NAVY, openLot, ORANGE, order, pace, PROPS, propSpot, reachable, ride, rowFrame, scene, shaded, standNear, type Body, type Frame, type Scene } from './layout.ts';

export const TAILGATE_VARIANTS = ['grill', 'spread', 'feast'] as const;

interface Party { p: Place; f: Frame; home: boolean }

function party(c: PlanCtx, p: Place): Party | null {
  if (!p.bays || p.bays.length < 2 || p.setting === 'kerb') return null;
  const sites = c.roads.sites, f0 = rowFrame(p);
  const pts = [[-7, -1.5], [-7, 2.5], [7, -1.5], [7, 2.5], [0, 0], [-3, -1], [3, -1], [-3, 1.5], [3, 1.5]];
  for (const strict of [true, false]) for (const [su, sd] of [[0, 0], [0, 2], [-3, 0], [3, 0], [0, 4], [-3, 3], [3, 3]]) {
    const g: Frame = { ...f0, o: f0.at(su, sd), at: (u, d = 0) => f0.at(su + u, sd + d) };
    if (pts.every(([u, d]) => { const q = g.at(u, d); return dist(q, p.stop.center) < 29 && (strict ? free(sites, p, q, 0.8) && inLot(sites, p, q) : openLot(sites, p, q)); })) return { p, f: g, home: p.setting === 'tailgate' };
  }
  return null;
}

const truck = (c: PlanCtx, g: Party, u: number, b: Body, label: string, tough: number, color: string, more: Partial<SpotSpec> = {}) =>
  carSpot(g.f.at(u, 0.5), g.f.inYaw, label, tough, ride(b, c.rng, color), more);
const thing = (g: Party, form: SpotSpec['form'], u: number, d: number, label: string, tough: number, model: string, more: Partial<SpotSpec> = {}) =>
  propSpot(form, g.f.at(u, d), g.f.outYaw, label, tough, model, more);

const FANS: Anim[] = ['hands_on_hips', 'film', 'talk', 'angry', 'phone_call'];

function dressUp(c: PlanCtx, g: Party, r: Recipe, sc: Scene, chairs: [number, number][]) {
  const sites = c.roads.sites, taken = r.spots.map((s) => s.at), mid = g.f.at(0, 0);
  const add = (form: Scene['dress'][number]['form'], u: number, d: number, model: string, yaw = g.f.outYaw, gap = 1.5) => {
    const q = g.f.at(u, d);
    if (!openLot(sites, g.p, q, 0.5) || taken.some((t) => dist(t, q) < gap)) return;
    sc.dress.push({ form, at: q, yaw, model }); taken.push(q);
  };
  for (const [u, d] of chairs) add('chair', u, d, PROPS.chair, facing(g.f.at(u, d), mid));
  add('table', 0, 5.2, PROPS.shade, g.f.outYaw, 3);
  add('table', -10.5, 0.5, PROPS.table2, g.f.fwdYaw, 3);
  add('bin', 4.6, 3.6, PROPS.bin);
  add('bin', -4.6, 3.8, PROPS.kegs);
  add('gas', 4.8, -2.2, PROPS.heater, g.f.outYaw, 2);
  const seats: [number, number][] = [[-9.5, -3], [9.5, -3], [-12.5, 1.5], [10.5, 1.5], [-4, 7], [4.5, 7]];
  const n = c.rough ? 0 : 5;
  for (let i = 0; i < n; i++) {
    const [u, d] = seats[i], s = Math.sign(u);
    const at = standNear(sites, g.p, [g.f.at(u, d), g.f.at(u + s, d + 1), g.f.at(u, d + 2.5), g.f.at(u * 0.8, d - 1.5)], taken);
    if (taken.some((t) => dist(t, at) < 1.2)) continue;
    taken.push(at);
    const back = standNear(sites, g.p, [g.f.at(u + s * 2.5, d + (d > 5 ? 2 : 0)), g.f.at(u + s * 2, d + 1)], taken);
    sc.cast.push({ at, back, lead: !sc.cast.length, idle: FANS[i % FANS.length], look: { outfit: 'casual', occupation: 'fan', shirt: i % 3 === 2 ? NAVY : ORANGE } });
  }
}

const event = (g: Party) => (g.home ? 'tailgate' : 'cookout');
const title = (g: Party, s: string) => (g.home ? `Tailgate ${s}` : `Cookout ${s}`);


function grill(c: PlanCtx, g: Party): Call {
  const t = pace(c.level);
  const spots = [
    thing(g, 'bin', -3.2, -1.2, 'Overflowing trash', t.tough(6), PROPS.bin, { lit: 1 }),
    thing(g, 'grill', 0.5, -0.5, 'Runaway grill', t.tough(7), PROPS.grill, { lit: 1, up: 1.4 }),
    thing(g, 'table', 3.4, 1.2, 'Snack table', t.tough(3.5), PROPS.table),
    truck(c, g, -7, BODIES.bigPickup, 'Grillmaster’s truck', t.tough(4), ORANGE),
  ];
  const recipe: Recipe = { spots, ...juggle(c.level, 3, 2) };
  const sc = scene({
    mood: 'party', glum: 'We’ll tell everyone it was a smoke show. On purpose.',
    say: { warn: ['Grill flaring up!', 'Get water on the grill'], held: ['Flare-up smothered!', 'The brats are safe'], burst: ['Grill erupted!', 'Too much lighter fluid'], 'caught:2': ['Grill erupted!', 'The snack table caught'], 'caught:3': ['It spread!', 'The truck caught'] },
    quips: { good: ['Defense! Defense!'], bad: ['Flag on the play! Too much lighter fluid!'], panic: ['The grill’s winding up again!'] },
  });
  dressUp(c, g, recipe, sc, [[-1.5, 2.6], [0.8, 2.8], [-4.5, 1.5], [3, -2.6]]);
  return assemble(c, 'tailgate', 'grill', g.p, recipe, {
    title: title(g, 'grill fire'), call: fit(`A ${event(g)} grill went rogue in ${g.p.name}!`, `A ${event(g)} grill went rogue!`), go: fit(`Race to ${g.p.name}`, `Race to the ${event(g)}`),
    goal: `Save the ${event(g)}`, advice: 'Keep the trash fire off the truck and cover the grill before it flares',
    who: 'Grillmaster', here: 'The bottle said “a little” lighter fluid. I used the bottle.', bye: g.home ? 'I-L-L! …Somebody? Anyone? Thanks anyway.' : 'Burgers for the whole crew!',
  }, sc, { decor: [{ form: 'car', at: g.f.at(7, 0.5), yaw: g.f.inYaw, car: ride(BODIES.suv, c.rng, NAVY) }] });
}


function spread(c: PlanCtx, g: Party): Call {
  const t = pace(c.level), every = t.race(9, 0.6);
  const spots = [
    thing(g, 'grill', 0, -1, 'Smoker grill', t.tough(9), PROPS.grill, { lit: 1, up: 1.4 }),
    thing(g, 'table', 3.3, 0.2, 'Picnic table', t.tough(3.5), PROPS.table),
    truck(c, g, 7, BODIES.crewCab, 'Superfan’s truck', t.tough(4), ORANGE),
    thing(g, 'bin', -3, 0, 'Lawn chair', t.tough(3), PROPS.chair, { up: 0.7 }),
    truck(c, g, -7, BODIES.family, 'Family SUV', t.tough(4), NAVY),
  ];
  const recipe: Recipe = { spots, chains: [{ row: [0, 1, 2], every, hold: 18 }, { row: [0, 3, 4], every: every + 3.5, hold: 18 }] };
  const sc = scene({
    mood: 'party', glum: 'This is worse than the fourth quarter.',
    guard: { 2: 'goalpost', 4: 'shield' },
    say: { soaked: ['Firebreak!', 'Held off for now'], caught: ['Wind spread it!', 'The fire crossed the party'] },
    quips: { good: ['What a stop!'], bad: ['It’s running the option!'], panic: ['The wind’s pushing it both ways!'] },
  });
  dressUp(c, g, recipe, sc, [[-3.9, 1.6], [-2.2, 1.8], [1.2, 2.8], [-1.5, -3]]);
  return assemble(c, 'tailgate', 'spread', g.p, recipe, {
    title: g.home ? 'Tailgate fire spreading' : 'Cookout fire spreading', call: fit(`Wind’s blowing a ${event(g)} fire around ${g.p.name}!`, `Wind’s blowing a ${event(g)} fire around!`), go: fit(`Race to ${g.p.name}`, `Race to the ${event(g)}`),
    goal: `Contain the ${event(g)} fire`, advice: 'Soak both sides of the grill to box the fire in',
    who: 'Superfan', here: 'Thirty years undefeated at grilling. Until today.', bye: 'Put that on the highlight reel!',
  }, sc);
}


const FEASTS = [
  { what: 'Prize brisket', saved: 'Brisket saved!', lost: 'Brisket ruined!', here: 'Fourteen hours of smoking! Not like this!', bye: 'The brisket lives! Judges, take note.', glum: 'Fourteen hours. Gone. Pass the ketchup.' },
  { what: 'Lucky table', saved: 'Lucky table saved!', lost: 'Lucky table’s toast!', here: 'We’ve never lost a game with that table here!', bye: 'The streak lives! Undefeated!', glum: 'If we lose today, I’m blaming the table.' },
  { what: 'Heirloom table', saved: 'Heirloom saved!', lost: 'Heirloom scorched!', here: 'Grandpa built that table in 1983!', bye: 'Grandpa’s table survives another season!', glum: 'Nobody tell Grandpa. Nobody.' },
];

function feast(c: PlanCtx, g: Party): Call {
  const t = pace(c.level), k = pick(FEASTS, c.rng), low = lower(k.what);
  const spots = [
    thing(g, 'grill', -3, -0.8, 'Big grill fire', t.tough(9), PROPS.grill, { lit: 1, up: 1.4 }),
    thing(g, 'table', 2.5, -0.6, k.what, t.tough(3.5), PROPS.table2, { lit: 1 }),
    truck(c, g, 7, BODIES.pickup, 'Host’s pickup', t.tough(4), ORANGE),
  ];
  const recipe: Recipe = { spots, stakes: [{ at: 1, fuse: t.race(9, 0.85), what: k.what, catches: 2 }] };
  if (c.level >= 5) {
    spots.push(groundSpot('gas', g.f.at(-0.6, 1.6), g.f.outYaw, 'Propane heater', 1, { hazard: true, model: PROPS.heater, up: 0.8 }));
    spots.push(truck(c, g, -7, BODIES.suv, 'Fan’s SUV', t.tough(3.5), NAVY));
    recipe.hazards = [{ at: 3, source: 0, fuse: t.fuse(9) + 5, catches: 4 }];
  }
  const sc = scene({
    mood: 'party', glum: k.glum, guard: { 2: 'goalpost' },
    say: { saved: [k.saved, 'The party goes on'], lost: [k.lost, 'The pickup caught too'], 'caught:2': [k.lost, 'The pickup caught too'], cooled: ['Heater cooled!', 'Now the grill'], blown: ['Heater popped!', 'The SUV caught'], 'caught:4': ['Heater popped!', 'The SUV caught'] },
    quips: { good: ['Touchdown!'], bad: ['Worst. Saturday. Ever.'], panic: [`The ${low}! Save the ${low}!`] },
  });
  dressUp(c, g, recipe, sc, [[1.5, 2.4], [3.8, 2.2], [-3.5, 2.6]]);
  return assemble(c, 'tailgate', 'feast', g.p, recipe, {
    title: `Save the ${low}`, call: fit(`The ${low} is burning at a ${event(g)} in ${g.p.name}!`, `A ${event(g)}’s ${low} is on fire!`), go: fit(`Race to ${g.p.name}`, `Race to the ${event(g)}`),
    goal: `Put out the ${event(g)} fire`, advice: `Save the ${low} first, then tackle the grill`,
    who: 'Tailgate host', here: k.here, bye: k.bye,
  }, sc, { decor: c.level >= 5 ? [] : [{ form: 'car', at: g.f.at(-7, 0.5), yaw: g.f.inYaw, car: ride(BODIES.suv, c.rng, NAVY) }] });
}

const BUILD: Record<string, (c: PlanCtx, g: Party) => Call> = { grill, spread, feast };

export function planTailgate(c: PlanCtx): Call | null {
  const v = order(c, 'tailgate', TAILGATE_VARIANTS)[0];
  const tries: [PlanCtx, Setting[]][] = c.rough ? [[c, ['tailgate']]] : [...(c.variant && forcedCall() ? [[{ ...c, far: 2500 }, ['tailgate']] as [PlanCtx, Setting[]]] : []), [c, ['tailgate', 'lot']], [c, ['tailgate', 'lot']]];
  for (const [n, [q, s]] of tries.entries()) {
    const made = new Map<Place, Call>();
    const p = find(q, s, { bays: 4, accept: (pl) => {
      if (n < tries.length - 1 && shaded(pl)) return false;
      const g = party(c, pl), call = g && BUILD[v](c, g);
      if (!call || !reachable(pl, call.recipe)) return false;
      made.set(pl, call); return true;
    } });
    const call = p && made.get(p);
    if (p && call) return assemble(c, 'tailgate', v, p, call.recipe, call.lines, call.extra!.vehicle, { decor: call.decor });
  }
  return null;
}
