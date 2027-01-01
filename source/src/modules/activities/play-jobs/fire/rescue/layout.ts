import type { XZ } from '../../../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import { local, type Rng } from '../../../packs/jobs/roads.ts';
import { pick } from '../../../sites.ts';
import { REACH, type Call, type Facade, type Form, type Place, type PlanCtx, type Recipe, type SpotSpec, type VictimSpec } from '../api.ts';
import { makeCall } from '../kit.ts';
import { shade } from '../scout/facade.ts';
import { thingsNear, touches } from '../scout/ground.ts';
import { groundSpot, onFacade, sideOf, wallSpot } from '../scout/scout.ts';
import { grit } from '../sim/sim.ts';
import { ALONE, castFor, PLEA, rescueLines, THANKS, type Part, type Variant } from './cast.ts';
import { findPath, gapTo, pathLength, type Block, type Ground } from './path.ts';
import { timeIt, timeSwitch } from './timing.ts';

export interface Dressing { form: Form; at: XZ; yaw: number; model: string }

export function bulk(form: Form, kind?: string): [number, number] | null {
  switch (form) {
    case 'car': return kind === 'van' ? [1.05, 2.9] : kind === 'truck' ? [1.25, 3.8] : kind === 'pickup' ? [1.05, 2.8] : [0.95, 2.35];
    case 'dumpster': return [1, 0.8];
    case 'table': return [0.95, 0.85];
    case 'grease': return [0.65, 0.45];
    case 'transformer': return [0.6, 0.6];
    case 'bin': case 'grill': return [0.4, 0.45];
    case 'gas': return [0.9, 0.3];
    default: return null;
  }
}

export function blocksOf(spots: readonly SpotSpec[], dressing: readonly Dressing[] = []): Block[] {
  const out: Block[] = [];
  for (const s of [...spots.filter((q) => !q.facade && q.on === undefined), ...dressing]) {
    const b = bulk(s.form, (s as SpotSpec).car?.kind);
    if (b) out.push({ at: s.at, yaw: s.yaw, hw: b[0], hl: b[1], fear: (s as SpotSpec).lit ? 2 : 0 });
  }
  return out;
}

type Sites = PlanCtx['roads']['sites'];
export const groundOf = (sites: Sites): Ground => ({
  solid: (p) => !!sites.solidAt(p[0], p[1]) || (sites.drops.any && sites.drops.in(p, 0.3)),
  fenced: (a, b) => sites.fenced(a, b),
  rough: (p) => (sites.onRoadway(p) ? 1.5 : 0),
});

export function refuge(sites: Sites, from: XZ, toward: number, blocks: readonly Block[], taken: readonly XZ[] = []): XZ | null {
  const ground = groundOf(sites);
  let tries = 0;
  for (const d of [10, 8, 13, 6.5]) for (const turn of [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2, -2]) {
    const [fx, fz] = yawForward(toward + turn), q: XZ = [from[0] + fx * d, from[1] + fz * d];
    if (sites.blocked(q, 0.8) || sites.onRoadway(q) || taken.some((t) => dist(t, q) < 1.4)) continue;
    if (blocks.some((b) => gapTo(b, q) < (b.fear ? 5 : 2))) continue;
    if (tries++ > 5) return null;
    const way = findPath(from, q, blocks, ground, 5);
    if (way && pathLength(way) < d * 1.7) return q;
  }
  return null;
}

interface Wall {
  f: Facade; half: number; depth: number; yaw: number;
  at(s: number, o?: number): XZ;
  u(s: number): number;
  way(s: number, o: number): number;
  open(s: number, o: number, r?: number): boolean;
}

function wall(c: PlanCtx, p: Place): Wall | null {
  const f = p.facade;
  if (!f) return null;
  const [fx, fz] = yawForward(p.stop.yaw), dir = f.along[0] * fx + f.along[1] * fz >= 0 ? 1 : -1;
  const porch = Math.min(4, Number(p.extra?.porch) || 0);
  const depth = (p.stop.center[0] - f.at[0]) * f.out[0] + (p.stop.center[1] - f.at[1]) * f.out[1] - p.stop.width / 2 - porch;
  const at = (s: number, o = 0) => onFacade(f, s * dir, o + porch), sites = c.roads.sites, things = thingsNear(sites, f.at, f.width / 2 + 10);
  return {
    f, half: f.width / 2, depth, yaw: yawFromDir(f.out[0], f.out[1]), at, u: (s) => s * dir,
    way: (s, o) => yawFromDir(f.along[0] * dir * s + f.out[0] * o, f.along[1] * dir * s + f.out[1] * o),
    open: (s, o, r = 0.6) => { const q = at(s, o); return !touches(things, q, r * 0.8) && !sites.blocked(q, r) && !sites.onRoadway(q); },
  };
}

function person(w: ReturnType<typeof castFor>[number], rng: Rng, v: Omit<VictimSpec, 'name' | 'gender' | 'role' | 'fuse'>, more: Record<string, unknown> = {}): VictimSpec {
  const [escape, alone] = pick(ALONE[v.how], rng);
  const rescue: Part = { cast: w.cast, thanks: pick(THANKS[v.how], rng), alone, escape, plea: pick(PLEA[v.how], rng) };
  return { ...v, name: w.cast.name, gender: w.cast.gender, role: w.role, fuse: 12, extra: { ...more, rescue, part: w.cast.role, ...(w.was ? { was: [w.was] } : {}) } };
}

const pane = (w: Wall, s: number, floor: number, label: string, tough: number, more: Partial<SpotSpec> = {}) =>
  wallSpot(w.f, 'window', w.u(s), Math.min(floor, w.f.floors - 1), label, tough, more);

const clampTo = (x: number, m: number) => Math.max(-m, Math.min(m, x));
const doorS = (w: Wall) => (w.f.door === undefined ? undefined : w.u(w.f.door));

function settle(w: Wall, s: number, o: number, r = 0.6): XZ | null {
  for (const [ds, dO] of [[0, 0], [0.6, 0], [-0.6, 0], [0, -0.5], [0, 0.6], [1.2, 0], [-1.2, 0]]) if (w.open(s + ds, o + dO, r)) return w.at(s + ds, o + dO);
  return null;
}

function hidden(sites: Sites, from: XZ, q: XZ) {
  const mid: XZ = [(from[0] + q[0]) / 2, (from[1] + q[1]) / 2];
  return shade(thingsNear(sites, mid, dist(from, q) / 2 + 8), q, from) >= 0.5;
}

function finish(c: PlanCtx, v: Variant, p: Place, recipe: Recipe, lines: Call['lines']): Call | null {
  if (recipe.spots.some((s) => dist(s.at, p.stop.center) > REACH + 2)) return null;
  const call = makeCall(c, 'rescue', v, p, recipe, lines);
  const safes = (recipe.victims ?? []).map((q) => q.safe);
  call.crowd = call.crowd?.filter((q) => safes.every((s) => dist(s, q) > 4));
  return call;
}

function step(w: Wall, s: number): XZ | null {
  for (const o of [1.1, 1.5, 2]) if (w.open(s, o, 0.4)) return w.at(s, o);
  return null;
}


function door(c: PlanCtx, p: Place, lax: boolean): Call | null {
  const w = wall(c, p);
  if (!w || w.half < 3.5) return null;
  const real = doorS(w);
  if (real === undefined && !lax) return null;
  const g = grit(c.level), edge = w.half - 0.8;
  const d = clampTo(real ?? Math.min(2, edge), edge);
  const side = d + edge >= 4.5 || d >= 0 ? -1 : 1, room = edge - d * side;
  if (room < 4) return null;
  const at = step(w, d), cart = settle(w, d + side * 3, 1.4, 0.5);
  if (!at || !cart) return null;
  const up = w.f.floors > 1 ? 1 : 0, home = p.setting === 'house' ? 'Living room' : p.setting === 'dorm' ? 'Dorm lounge' : 'Front room';
  const far = d + side * Math.min(room, 9), mid = (far + d + side * 1.5) / 2;
  const spots: SpotSpec[] = [
    pane(w, far, up, up ? (p.setting === 'dorm' ? 'Dorm room blaze' : 'Upstairs blaze') : `${home} blaze`, 7.5 * g, { lit: 1 }),
    groundSpot('bin', cart, w.yaw, 'Cart by the door', 4 * g, { lit: 1, model: 'prop_wheelie_bin' }),
    up ? pane(w, mid, 1, 'Bedroom window', 3.5 * g) : pane(w, mid, 0, 'Next window', 3.5 * g),
  ];
  const row = [0, 2];
  if (w.f.floors > 2) { spots.push(pane(w, mid, 2, 'Upstairs window', 3.5 * g)); row.push(3); }
  else if (edge + d * side > 3) { spots.push(pane(w, d - side * Math.min(3.5, edge + d * side), up, 'Hall window', 3.5 * g)); row.push(3); }
  const safe = refuge(c.roads.sites, at, w.way(-side, 0.5), blocksOf(spots));
  if (!safe) return null;
  const [who] = castFor('door', p.setting, c.rng, 1, p);
  const recipe = timeIt({ spots, chains: [{ row, every: 12, hold: 16 }], victims: [person(who, c.rng, { at, safe, blockers: [1], how: 'door' }, { out: w.f.out })] },
    [{ what: 'victim', n: 0 }, { what: 'chain', n: 0, more: 1 }], c.level);
  return finish(c, 'door', p, recipe, rescueLines('door', p, [who.name], c.rng));
}


function cook(c: PlanCtx, p: Place, lax: boolean): Call | null {
  const w = wall(c, p);
  if (!w || w.half < 4 || w.depth < 4) return null;
  const sites = c.roads.sites, back = !!p.rear;
  if (!back && !lax) return null;
  const g = grit(c.level);
  const m = clampTo(doorS(w) ?? -0.5, Math.max(0, w.half - 3.5));
  const at = step(w, m), bin = settle(w, m - 3.2, 1.5, 1), grease = settle(w, m + 4.2, 1.2, 0.7);
  if (!at || !bin || !grease || !w.open(m + 1.7, 1.1, 0.5) || !w.open(m + 1.7, 1.8, 0.5) || (!lax && !w.open(m, 2.6, 1))) return null;
  const dressing: Dressing[] = [
    { form: 'bin', at: w.at(m + 1.6, 0.8), yaw: w.yaw, model: 'prop_sl_crates' },
    { form: 'bin', at: w.at(m + 1.7, 1.8), yaw: w.yaw + 0.3, model: 'prop_sl_boxes' },
  ];
  const spots: SpotSpec[] = [
    groundSpot('dumpster', bin, w.yaw, 'Dumpster fire', 12, { lit: 0.8 }),
    groundSpot('grease', grease, w.yaw, 'Grease bin', 3.2 * g, { lit: 1 }),
    pane(w, clampTo(m + 4.5, w.half - 0.5), 0, 'Kitchen window', 4 * g),
  ];
  const safe = refuge(sites, at, w.way(-1, 1.2), blocksOf(spots, dressing));
  if (!safe) return null;
  const [who] = castFor('cook', p.setting, c.rng, 1, p);
  const recipe = timeSwitch({
    spots, stakes: [{ at: 1, fuse: 20, what: 'Save the kitchen', catches: 2 }],
    victims: [person(who, c.rng, { at, safe, blockers: [0], how: 'cornered' }, { out: w.f.out })], extra: { dressing },
  }, c.level);
  return finish(c, 'cook', p, recipe, rescueLines('cook', p, [who.name], c.rng, { where: back ? 'behind' : 'outside' }));
}


function pair(c: PlanCtx, p: Place): Call | null {
  const w = wall(c, p);
  if (!w || w.half < 5) return null;
  const g = grit(c.level), edge = w.half - 0.8, real = doorS(w);
  const a = clampTo(real ?? edge - 1.5, edge), side = a >= 0 ? -1 : 1;
  const b = clampTo(a + side * Math.min(10, edge - a * side), edge);
  if (Math.abs(a - b) < 7.5) return null;
  const pa = step(w, a), pb = step(w, b);
  const fa = settle(w, a + side * 2.8, 1.4, 0.5), fb = settle(w, b - side * 2.8, 1.8, 0.8);
  if (!pa || !pb || !fa || !fb) return null;
  const big = w.depth > 5;
  const spots: SpotSpec[] = [
    big ? groundSpot('table', fb, w.yaw, 'Picnic table', 6.5 * g, { lit: 1 }) : groundSpot('grill', fb, w.yaw, 'Grill fire', 6.5 * g, { lit: 1 }),
    groundSpot('bin', fa, w.yaw, 'Cart by the door', 4 * g, { lit: 1, model: 'prop_wheelie_bin' }),
  ];
  if (c.level >= 4) spots.push(pane(w, (a + b) / 2, 1, 'Hallway window', 3 * g, { lit: 0.7 }));
  const blocks = blocksOf(spots);
  const sa = refuge(c.roads.sites, pa, w.way(-side, 0.6), blocks);
  const sb = sa && refuge(c.roads.sites, pb, w.way(side, 0.6), blocks, [sa]);
  if (!sa || !sb) return null;
  const [x, y] = castFor('pair', p.setting, c.rng, 2, p);
  const recipe = timeIt({
    spots, victims: [
      person(x, c.rng, { at: pa, safe: sa, blockers: [1], how: 'door' }, { out: w.f.out }),
      person(y, c.rng, { at: pb, safe: sb, blockers: [0], how: 'cornered' }, { out: w.f.out }),
    ],
  }, [{ what: 'victim', n: 0 }, { what: 'victim', n: 1, more: 2 }], c.level);
  return finish(c, 'pair', p, recipe, rescueLines('pair', p, [x.name, y.name], c.rng));
}


interface Row { bays: { at: XZ; yaw: number }[]; kerb: boolean;   street: number; ahead: number }

function row(p: Place): Row | null {
  if (!p.bays || p.bays.length < 3) return null;
  const [fx, fz] = yawForward(p.stop.yaw), k = (q: XZ) => q[0] * fx + q[1] * fz;
  const bays = [...p.bays].sort((m, n) => k(m.at) - k(n.at));
  const side = sideOf(p.stop, bays[0].at);
  return { bays, kerb: p.setting === 'kerb', street: p.stop.yaw + (side * Math.PI) / 2, ahead: p.stop.yaw };
}

const auto = (b: { at: XZ; yaw: number }, label: string, tough: number, car: SpotSpec['car'], lit = 0) => groundSpot('car', b.at, b.yaw, label, tough, { car, ...(lit ? { lit } : {}) });

function driver(c: PlanCtx, p: Place): Call | null {
  const r = row(p);
  if (!r) return null;
  const g = grit(c.level), [b0, b1, b2, b3] = r.bays;
  let mine: { at: XZ; yaw: number };
  const fire = b1;
  if (r.kerb) mine = b2;
  else {
    const left = local(b2.at, b2.yaw, 0, -3);
    mine = dist(left, b1.at) < dist(b2.at, b1.at) ? b2 : { at: b2.at, yaw: b2.yaw + Math.PI };
  }
  const spots: SpotSpec[] = [
    auto(b0, 'Blazing SUV', 7.5 * g, { kind: 'suv' }, 1),
    auto(fire, 'Car by the door', 4.5 * g, { kind: 'hatchback', model: 'veh_car_hatchback_small' }, 1),
    groundSpot('tank', local(fire.at, fire.yaw, -1.7), fire.yaw, 'Fuel tank', 1, { hazard: true, on: 1 }),
  ];
  let catches: number | undefined;
  if (b3) { catches = spots.push(auto(b3, 'Neighbor’s pickup', 4 * g, { kind: 'pickup' })) - 1; }
  const car = spots.push(auto(mine, 'Driver’s car', 4 * g, { kind: 'sedan', model: 'veh_car_sedan_midsize', color: '#2f6fb5' })) - 1;
  const exit = local(mine.at, mine.yaw, 0.2, -1.6);
  const safe = refuge(c.roads.sites, exit, r.kerb ? r.street + Math.PI + 0.9 : r.ahead, blocksOf(spots));
  if (!safe) return null;
  const [who] = castFor('driver', p.setting, c.rng, 1, p);
  const recipe = timeIt({
    spots, hazards: [{ at: 2, source: 1, fuse: 12, ...(catches !== undefined ? { catches } : {}) }],
    victims: [person(who, c.rng, { at: mine.at, safe, blockers: [1], how: 'car', car })],
  }, [{ what: 'victim', n: 0 }, { what: 'hazard', n: 0, more: 1 }], c.level);
  return finish(c, 'driver', p, recipe, rescueLines('driver', p, [who.name], c.rng));
}

function roof(c: PlanCtx, p: Place): Call | null {
  const r = row(p);
  if (!r || (!r.kerb && r.bays.length < 4)) return null;
  const g = grit(c.level), sites = c.roads.sites;
  const van = r.kerb ? r.bays[0] : r.bays[1], other = r.kerb ? { at: local(van.at, van.yaw, 9.5), yaw: van.yaw } : r.bays[r.bays.length - 1];
  const land = r.kerb ? local(van.at, van.yaw, -0.5, 2.6) : local(van.at, van.yaw, -4.2);
  const under = local(van.at, van.yaw, -3.6, 2.6), spark = local(other.at, other.yaw, -1.5, 2.6);
  if (sites.blocked(land, 0.4) || (r.kerb && [under, spark].some((q) => sites.blocked(q, 0.5) || sites.onRoadway(q) || touches(thingsNear(sites, q, 4), q, 0.5)))) return null;
  const prize = pick([['classic car', 'veh_car_coupe_retro'], ['sports car', 'veh_car_coupe_sports']] as const, c.rng);
  const spots: SpotSpec[] = [
    r.kerb ? groundSpot('bin', under, van.yaw, 'Trash fire by the van', 7 * g, { lit: 1, model: 'prop_sl_trashbags', up: 0.6 })
      : auto(r.bays[0], 'Burning car by the van', 7 * g, { kind: 'suv' }, 1),
    r.kerb ? groundSpot('bin', spark, other.yaw, 'Trash cart', 3.5 * g, { lit: 1, model: 'prop_wheelie_bin' })
      : auto(r.bays[r.bays.length - 2], 'Smoldering hatchback', 3.5 * g, { kind: 'hatchback', model: 'veh_car_hatchback_small' }, 1),
    auto(other, prize[0][0].toUpperCase() + prize[0].slice(1), 4.5 * g, { kind: 'sports', model: prize[1] }),
  ];
  const car = spots.push(auto(van, 'Delivery van', 5 * g, { kind: 'van', model: 'veh_car_van_cargo' })) - 1;
  const safe = refuge(sites, land, r.kerb ? r.ahead - 0.5 : r.street, blocksOf(spots));
  if (!safe) return null;
  const [who] = castFor('roof', p.setting, c.rng, 1, p), risk = `Save the ${prize[0]}`;
  const recipe = timeIt({
    spots, stakes: [{ at: 1, fuse: 10, what: risk, catches: 2 }],
    victims: [person(who, c.rng, { at: local(van.at, van.yaw, -0.8), safe, blockers: [0], how: 'roof', car, up: 2.5 }, { land })],
  }, [{ what: 'stakes', n: 0 }, { what: 'victim', n: 0, more: 2 }], c.level);
  return finish(c, 'roof', p, recipe, rescueLines('roof', p, [who.name], c.rng, { risk }));
}

export function layout(c: PlanCtx, v: Variant, p: Place, lax = false): Call | null {
  if (!lax && hidden(c.roads.sites, p.stop.center, p.center)) return null;
  switch (v) {
    case 'door': return door(c, p, lax);
    case 'cook': return cook(c, p, lax);
    case 'pair': return pair(c, p);
    case 'driver': return driver(c, p);
    case 'roof': return roof(c, p);
    default: { const never: never = v; return never; }
  }
}
