import type { XZ } from '../../../../../core/data.ts';
import { yawFromDir } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import { isCarRoad, pick, type Sites } from '../../../sites.ts';
import type { Call, Facade, Place, PlanCtx, Recipe, Setting, SpotSpec } from '../api.ts';
import { find } from '../kit.ts';
import { onFacade, wallSpot } from '../scout/scout.ts';
import { assemble, drawn, fit, juggle, order, pace, PROPS, propSpot, reachable, scene, shaded, standNear, type Scene } from './layout.ts';

export const DUMPSTER_VARIANTS = ['alley', 'grease', 'gas'] as const;

interface Yard { p: Place; f: Facade; yaw: number; dir: number; u0: number; at(u: number, o: number): XZ; u(u: number): number; ok(q: XZ, r?: number): boolean }

function yard(c: PlanCtx, p: Place): Yard | null {
  const f = p.facade, sites = c.roads.sites;
  if (!f || f.width < 10) return null;
  const half = f.width / 2 - 1.2;
  const dir = f.door !== undefined ? (f.door > 0 ? 1 : -1) : c.rng() < 0.5 ? 1 : -1;
  const u0 = -dir * Math.min(half, 4.5);
  const ok = (q: XZ, r = 0.9) => !sites.blocked(q, r) && !sites.onRoadway(q);
  const y: Yard = { p, f, dir, u0, yaw: yawFromDir(f.out[0], f.out[1]), u: (u) => u0 + dir * u, at: (u, o) => onFacade(f, u0 + dir * u, o), ok };
  return ok(y.at(0, 1.8), 1) ? y : null;
}

const kitchen = (p: Place) => p.setting === 'kitchen';
const by = (c: PlanCtx, y: Yard) => (!isFront(c.roads.sites, y.f) ? 'behind' : isFront(c.roads.sites, y.f, false) ? 'outside' : 'beside');

export function isFront(sites: Sites, f: Facade, strict = true) {
  const yaw = yawFromDir(f.out[0], f.out[1]), same = (a: number) => Math.cos(a - yaw) > 0.7;
  const on = (q: XZ, reach = 5, pad = 4) => {
    const dx = q[0] - f.at[0], dz = q[1] - f.at[1];
    return Math.abs(dx * f.along[0] + dz * f.along[1]) < f.width / 2 + pad && Math.abs(dx * f.out[0] + dz * f.out[1]) < reach;
  };
  const road = sites.geo.nearestRoad(f.at[0] + f.out[0] * 8, f.at[1] + f.out[1] * 8, 25, (r) => !!r.name && isCarRoad(r) && r.kind !== 'service')?.road.name ?? '';
  const core = road.replace(/^(North|South|East|West) /, '').replace(/ (Street|Avenue|Drive|Road|Boulevard|Court|Place)$/, '');
  for (const front of drawn()?.signage?.forBuilding?.(f.building.id) ?? []) {
    for (const k of [front, ...(front.cover ?? [])]) if (same(k.yaw) && on(k.center, 4, (k.width ?? 0) / 2)) return true;
  }
  for (const s of sites.shops) {
    if (s.building?.id !== f.building.id) continue;
    const b = s.business;
    if (on(s.at) || (b.yaw !== undefined && same(b.yaw) && on(b.at, 20, 20))) return true;
    if (!strict) continue;
    if (b.storefront === 'whole_building' && b.yaw !== undefined && Math.cos(b.yaw - yaw) > -0.5) return true;
    if (core.length > 2 && b.address?.includes(core) && dist(b.at, f.at) < 40) return true;
  }
  const doors = sites.entrances(f.building), main = doors.find((d) => d.main) ?? doors[0];
  return !!main && same(main.yaw) && on(main.at);
}

function upper(y: Yard, u: number, label: string, tough: number): SpotSpec {
  const lim = y.f.width / 2 - 0.8;
  if (Math.abs(y.u(u)) > lim) u -= Math.abs(y.u(u)) - lim;
  return y.f.floors > 1 ? wallSpot(y.f, 'window', y.u(u), 1, label, tough) : wallSpot(y.f, 'roof', y.u(u), 0, 'Roof edge', tough);
}

function clutter(y: Yard, sc: Scene, taken: XZ[], items: [number, number, string][]) {
  for (const [u, o, model] of items) {
    const q = y.at(u, o);
    if (Math.abs(y.u(u)) > y.f.width / 2 + 1 || !y.ok(q, 0.5) || taken.some((t) => dist(t, q) < 1.5)) continue;
    sc.dress.push({ form: 'bin', at: q, yaw: y.yaw + ((u * 7) % 0.4), model }); taken.push(q);
  }
}

function owner(c: PlanCtx, y: Yard, r: Recipe): Scene['cast'][number] {
  const taken = r.spots.map((s) => s.at), far = Math.max(...r.spots.map((s) => ((s.at[0] - y.f.at[0]) * y.f.along[0] + (s.at[1] - y.f.at[1]) * y.f.along[1] - y.u0) * y.dir));
  const at = standNear(c.roads.sites, y.p, [y.at(far + 4, 3.5), y.at(far + 5, 2.5), y.at(-5, 3.5), y.at(-6, 2.5), y.at(far + 3, 5)], taken);
  const out = dist(at, y.at(far + 4, 3.5)) < 3 ? 1 : -1, from = out > 0 ? far + 4 : -5;
  const back = standNear(c.roads.sites, y.p, [y.at(from + out * 3, 4), y.at(from + out * 2, 5)], taken);
  return { at, back, lead: true, idle: 'hands_on_hips', look: kitchen(y.p) ? { outfit: 'staff', occupation: 'food_service' } : undefined };
}

const dumpsterSpot = (c: PlanCtx, y: Yard, tough: number, label = 'Dumpster') => propSpot('dumpster', y.at(0, 1.8), y.yaw, label, tough, pick(PROPS.dumpsters, c.rng), { lit: 1 });


function alley(c: PlanCtx, y: Yard): Call | null {
  const t = pace(c.level), food = kitchen(y.p);
  const cart = y.at(2.6, 1.4);
  if (!y.ok(cart, 0.6)) return null;
  const spots = [
    dumpsterSpot(c, y, t.tough(8.5)),
    propSpot('bin', cart, y.yaw, 'Cardboard pile', t.tough(3), PROPS.boxes, { up: 0.7 }),
    wallSpot(y.f, 'window', y.u(4.5), 0, food ? 'Kitchen window' : 'Ground-floor window', t.tough(4)),
    upper(y, 6.5, 'Upstairs window', t.tough(4)),
  ];
  const recipe: Recipe = { spots, chains: [{ row: [0, 1, 2, 3], every: t.race(8.5, 0.62), hold: 18 }] };
  const sc = scene({
    glum: 'My landlord is going to have a lot of questions.',
    guard: { 2: 'shield' },
    say: { 'soaked:1': ['Cardboard soaked!', 'The fire can’t reach the wall'], soaked: ['Wall soaked!', 'The spread is held'], 'caught:2': ['Fire in the building!', spots[2].label] },
    quips: { good: ['Keep it off the building!'], bad: ['I pay rent in there!'], panic: ['It’s heading for the window!'] },
  });
  if (food) sc.glum = 'Health inspector’s coming tomorrow. Great.';
  clutter(y, sc, spots.map((s) => s.at), [[-2.2, 1.2, PROPS.bags], [-3.4, 1.1, PROPS.carts[1]], [8, 1.2, food ? PROPS.crates : PROPS.carts[0]]]);
  sc.cast.push(owner(c, y, recipe));
  return assemble(c, 'dumpster', 'alley', y.p, recipe, {
    title: 'Dumpster fire', call: fit(`Dumpster fire ${by(c, y)} ${y.p.name}!`, 'Dumpster fire behind a building!'), go: fit(`Race to ${y.p.name}`, 'Race to the dumpster fire'),
    goal: 'Keep the fire out of the building', advice: 'Soak the cardboard to cut the fire off from the wall',
    who: food ? 'Dishwasher' : 'Resident',
    here: food ? 'Who throws hot coals in with the napkins? Me. I do.' : 'I tossed my birthday candles. Still lit.',
    bye: food ? 'Back to the dishes. They’re wetter now.' : 'Next birthday I’m getting ice cream cake.',
  }, sc);
}


function grease(c: PlanCtx, y: Yard): Call | null {
  const t = pace(c.level), g = y.at(5, 1.6), crates = y.at(2.5, 1.3);
  if (!y.ok(g, 0.7) || !y.ok(crates, 0.6)) return null;
  const spots = [
    dumpsterSpot(c, y, t.tough(6)),
    propSpot('grease', g, y.yaw, 'Grease bin', t.tough(7), PROPS.grease, { lit: 1, up: 1.1 }),
    propSpot('bin', crates, y.yaw, 'Delivery crates', t.tough(3), PROPS.crates),
    wallSpot(y.f, 'window', y.u(6), 0, 'Kitchen window', t.tough(4)),
  ];
  const recipe: Recipe = { spots, ...juggle(c.level, 2, 3) };
  const sc = scene({
    glum: 'The whole block smells like burnt onion rings.',
    guard: { 3: 'shield' },
    say: { warn: ['Grease boiling up!', 'Get water on the grease bin'], held: ['Grease smothered!', 'Back to the dumpster'], burst: ['Grease boil-over!', 'Flames everywhere'], 'caught:3': ['Grease boil-over!', 'The kitchen window caught'] },
    quips: { good: ['Ha! Take that, old fry oil!'], bad: ['That oil was vintage!'], panic: ['The grease is bubbling again!'] },
  });
  clutter(y, sc, spots.map((s) => s.at), [[-2.2, 1.2, PROPS.bags2], [7.6, 1.2, PROPS.kegs], [9, 1.2, PROPS.flat]]);
  sc.cast.push(owner(c, y, recipe));
  return assemble(c, 'dumpster', 'grease', y.p, recipe, {
    title: 'Grease fire', call: fit(`Grease bin fire ${by(c, y)} ${y.p.name}!`, 'A restaurant’s grease bin is on fire!'), go: fit(`Race to ${y.p.name}`, 'Race to the grease fire'),
    goal: 'Put out the grease fire', advice: 'Keep fire off the crates and smother the grease before it boils over',
    who: 'Head chef', here: 'A whole year of fry oil is having a moment!', bye: 'You’re on the secret menu now. The Hero Sub.',
  }, sc);
}


function gas(c: PlanCtx, y: Yard): Call | null {
  const t = pace(c.level), m = y.at(2.8, 0.15);
  if (!y.ok(y.at(2.8, 1), 0.5)) return null;
  const spots = [
    dumpsterSpot(c, y, t.tough(7.5)),
    propSpot('gas', m, y.yaw, 'Gas meters', 1, PROPS.gas, { hazard: true, up: 1 }),
    upper(y, 3.5, 'Bedroom window', t.tough(4)),
  ];
  const recipe: Recipe = { spots, hazards: [{ at: 1, source: 0, fuse: t.fuse(7.5), catches: 2 }] };
  const bin = y.at(6.5, 1.8);
  if (c.level >= 5 && y.ok(bin, 1) && Math.abs(y.u(6.5)) < y.f.width / 2 + 1) {
    spots.push(propSpot('dumpster', bin, y.yaw, 'Recycling dumpster', t.tough(3.5), PROPS.recycling));
    recipe.chains = [{ row: [2, 3], every: t.slack(7), hold: 14 }];
  }
  const sc = scene({
    glum: 'Cold showers for everyone this week.',
    guard: { 1: 'shield' },
    say: { cooled: ['Meters cooled!', 'Now the dumpster'], blown: ['Gas meters blew!', `${spots[2].label} caught`], 'caught:2': ['Gas meters blew!', `${spots[2].label} caught`] },
    quips: { good: ['Oh thank goodness. My deposit!'], bad: ['That was the hot water for forty people!'], panic: ['The gas meters are ticking!'] },
  });
  clutter(y, sc, spots.map((s) => s.at), [[-2.2, 1.2, PROPS.carts[2]], [-3.3, 1.2, PROPS.carts[3]], [4.8, 1.3, PROPS.bags]]);
  const dorm = y.p.setting === 'dorm';
  sc.cast.push({ ...owner(c, y, recipe), ...(dorm ? {} : { look: { outfit: 'staff', occupation: 'worker' } }) });
  return assemble(c, 'dumpster', 'gas', y.p, recipe, {
    title: 'Gas meter danger', call: fit(`Dumpster fire by the gas meters at ${y.p.name}!`, 'Dumpster fire right by the gas meters!'), go: fit(`Race to ${y.p.name}`, 'Race to the gas meters'),
    goal: 'Put out the dumpster fire', advice: 'Cool the gas meters before they blow',
    who: dorm ? 'RA' : 'Super', here: dorm ? 'Someone microwaved a fork and hid the evidence.' : 'I said “take out the trash,” not like this!',
    bye: dorm ? 'Mandatory floor meeting. You’re the guest speaker.' : 'Hot showers saved. Rent’s still going up.',
  }, sc);
}

const BUILD: Record<string, { make: (c: PlanCtx, y: Yard) => Call | null; at: Setting[][] }> = {
  alley: { make: alley, at: [['kitchen', 'apartments', 'dorm']] },
  grease: { make: grease, at: [['kitchen']] },
  gas: { make: gas, at: [['apartments', 'dorm'], ['kitchen']] },
};

function attempt(c: PlanCtx, v: string, settings: Setting[], tier: number): Call | null {
  const made = new Map<Place, Call>();
  const p = find(c, settings, { width: 12, rear: true, accept: (q) => {
    if (!q.facade || (tier < 2 && (/propert|management|realty|llc/i.test(q.name) || (tier === 0 && shaded(q)) || isFront(c.roads.sites, q.facade, tier === 0)))) return false;
    const y = yard(c, q), call = y && BUILD[v].make(c, y);
    if (!call || !reachable(q, call.recipe, 30)) return false;
    made.set(q, call); return true;
  } });
  const call = p && made.get(p);
  return p && call ? assemble(c, 'dumpster', v, p, call.recipe, call.lines, call.extra!.vehicle) : null;
}

export function planDumpster(c: PlanCtx): Call | null {
  if (c.rough) return attempt(c, 'alley', BUILD.alley.at[0], 2);
  const vs = order(c, 'dumpster', DUMPSTER_VARIANTS);
  for (const tier of [0, 1, 2]) {
    for (const v of vs) for (const settings of BUILD[v].at) { const call = attempt(c, v, settings, tier); if (call) return call; }
  }
  return null;
}
