import type { XZ } from '../../../../../core/data.ts';
import { yawFromDir } from '../../../../../core/geo.ts';
import type { VehicleKind } from '../../../../vehicles/api.ts';
import { dist } from '../../../graph.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { NAMES, shuffled } from '../../../packs/jobs/shift.ts';
import { clamp, hardness, mix } from '../../../packs/jobs/rules.ts';
import { decideGender, personaOf, roleGender } from '../../../../characters/api.ts';
import type { Call, Facade, Form, Place, PlanCtx, Recipe, SpotSpec, VictimSpec } from '../api.ts';
import { frontageOf, frontageWidth } from '../hard-fire-scout/frontage.ts';
import { fireRoleAt, recurringNames, victimName, victimPart } from '../people.ts';
import { ALONE, PLEA, type Part } from '../rescue/cast.ts';
import { fits as fitOf } from '../scout/facade.ts';
import { thingsNear, touches } from '../scout/ground.ts';
import { clear, groundSpot, onFacade, sideOf, sill, wallSpot } from '../scout/scout.ts';
import { grit, slack, withMechanics } from '../sim/sim.ts';
import { SCRIPTS, type FinaleId } from './scripts.ts';

type Built = { recipe: Recipe; decor: NonNullable<Call['decor']> };

export function wavesAt(level: number, spreads: boolean): [number, number, number] {
  const k = hardness(level);
  return [k >= 0.6 ? 3 : 2, k >= 0.3 ? 3 : 2, k >= 0.4 && !spreads ? 5 : 4];
}
const SPARE = [1.4, 2.2, 4.6];

class Draft {
  r: Required<Omit<Recipe, 'extra'>> = { spots: [], chains: [], hazards: [], stakes: [], surges: [], victims: [] };
  decor: NonNullable<Call['decor']> = [];
  wave = 0;
  c: PlanCtx; p: Place; g: number; k: number;
  private cast: (readonly [string, string])[];
  private used: string[];
  private taken: XZ[] = [];
  private thanks: string[];
  constructor(c: PlanCtx, p: Place, id: FinaleId) {
    this.c = c; this.p = p; this.g = 0.9 * grit(c.level);
    this.k = 1.08 + (slack(c.level) - 1.1) * 0.5;
    const used = new Set(c.before.flatMap((b) => (b.recipe.victims ?? []).map((v) => v.name)));
    this.thanks = shuffled(SCRIPTS[id].thanks, c.rng);
    this.used = [...used];
    this.cast = SCRIPTS[id].cast.filter(([n]) => !used.has(n));
  }
  lit(s: SpotSpec, heat = 1) { return this.put({ ...s, lit: heat, ...(this.wave ? { wave: this.wave } : {}) }); }
  idle(s: SpotSpec) { return this.put(s); }
  risk(s: SpotSpec) { return this.put({ ...s, hazard: true }); }
  private put(s: SpotSpec) { this.r.spots.push({ ...s, tough: s.tough * this.g, extra: { act: this.wave } }); return this.r.spots.length - 1; }
  private fuse(t: number) { return t * 0.92 * this.k + (this.wave ? 1 : 0.5); }
  spread(row: number[], every: number) { this.r.chains.push({ row, every: every * 0.95 * this.k + (this.wave ? 1.5 : 0), hold: 16 }); }
  hazard(at: number, source: number, fuse: number, catches?: number) { this.r.hazards.push({ at, source, fuse: this.fuse(fuse), catches }); }
  stakes(at: number, fuse: number, what: string, catches?: number) { this.r.stakes.push({ at, fuse: this.fuse(fuse), what, catches }); }
  surge(at: number, catches: number[]) { this.r.surges.push({ at, catches }); }
  victim(at: XZ, blockers: number[], fuse: number, how: VictimSpec['how']) {
    const seed = Math.floor(this.c.rng() * 1e6), spare = this.cast.length ? null : victimName(seed, fireRoleAt('Bystander', this.p), NAMES, this.used);
    const roleOf = (r: string) => fireRoleAt(r, this.p);
    const gender = decideGender({ role: this.cast.map(([, r]) => roleOf(r)).find((r) => roleGender(r)), seed });
    const drawn = personaOf({ gender, seed, names: recurringNames(this.cast, gender, (n, r) => `fire-${n}-${r}`, roleOf) }).name;
    const [name, role] = spare ? [spare.name, 'Bystander'] : this.cast.splice(Math.max(0, this.cast.findIndex(([n]) => n === drawn)), 1)[0];
    const n = this.r.victims.length, [escape, alone] = ALONE[how][n % ALONE[how].length];
    const job: Partial<Part['cast']> = /cook|chef|baker/i.test(role) ? { outfit: 'staff', age: 'adult', jobs: ['food_service'] } : /fan|alum/i.test(role) ? { outfit: 'casual', jobs: ['fan'] } : {};
    const cast = victimPart({ name, role, gender: spare?.gender }, this.p, job);
    this.used.push(cast.name);
    const rescue: Part = { cast, thanks: this.thanks[n % this.thanks.length], alone, escape, plea: PLEA[how][n % PLEA[how].length] };
    this.r.victims.push({ name: cast.name, gender: cast.gender, role, at, safe: this.refuge(at), blockers, fuse: this.fuse(fuse), how, extra: { rescue, part: cast.role, ...(cast.name !== name ? { was: [name] } : {}), ...(spare ? { drawn: true } : {}) } });
  }
  private refuge(at: XZ): XZ {
    const s = this.p.stop, sites = this.c.roads.sites, side = sideOf(s, at), n = this.r.victims.length;
    for (const u of n ? [17, 20, -17, 14] : [-17, -20, 17, -14]) {
      const q = clear(sites, local(s.center, s.yaw, u, side * (s.width / 2 + 2.5)), 0.6);
      if (q && sites.clearLine(at, q) && !sites.fenced(at, q) && this.r.spots.every((o) => dist(o.at, q) > 4)) return q;
    }
    return s.curb;
  }
   
  keeps: (at: XZ) => boolean = () => true;
  ground(q: XZ, r = 0.9): XZ | null {
    const at = clear(this.c.roads.sites, q, r);
    if (!at || !this.keeps(at) || dist(at, q) > 4.5 || dist(at, this.p.stop.center) > 27 || this.taken.some((t) => dist(t, at) < 2.2)) return null;
    this.taken.push(at);
    return at;
  }
  stand(q: XZ): XZ {
    const at = this.c.roads.sites.blocked(q, 0.4) ? clear(this.c.roads.sites, q, 0.5) ?? q : q;
    this.taken.push(at);
    return at;
  }
  fill(labels: readonly string[], make: (label: string, tough: number, n: number) => SpotSpec) {
    const S = this.r.spots, here = (i: number) => S[i]?.extra?.act === this.wave;
    const now = S.filter((q) => q.lit && q.extra?.act === this.wave).length;
    const more = wavesAt(this.c.level, this.r.chains.some((q) => here(q.row[0])))[this.wave] - now;
    const each = clamp((SPARE[this.wave] * mix(0.85, 1.15, hardness(this.c.level))) / Math.max(1, more), 1.4, 2.2);
    for (let n = 0; n < more; n++) S[this.lit(make(labels[n % labels.length], each, n), 0.9)].extra!.more = true;
    if (more > 0) S.forEach((q, i) => { if (q.lit && here(i) && q.tough > 4.4 * this.g && !this.r.hazards.some((h) => h.source === i) && !this.r.chains.some((k) => k.row[0] === i)) q.tough *= 0.9; });
  }
  done(): Built { return { recipe: this.r, decor: this.decor }; }
}

function front(d: Draft, f: Facade) {
  const own = frontageOf(f), width = frontageWidth(d.p) || own.width;
  const half = Math.max(0.5, Math.min(-own.lo, own.hi) - 1.2), door = clamp(f.door ?? half * 0.55, -half, half), dir = door >= 0 ? 1 : -1;
  const porch = fitOf.get(f)?.porch ?? 0, before = (u: number, o: number) => onFacade(f, u, porch + o);
  const yaw = yawFromDir(f.out[0], f.out[1]), top = clamp(Math.min(f.floors - 1, Math.floor(10 / (f.height / f.floors))), 0, 3);

  if (own.shop) d.keeps = (at) => { const v = (at[0] - f.at[0]) * f.along[0] + (at[1] - f.at[1]) * f.along[1]; return v >= own.lo && v <= own.hi; };
  const narrow = width < 13, reach = narrow ? clamp(Math.min(f.floors - 1, Math.floor(15 / (f.height / f.floors))), top, 4) : top;
  const roofed = f.height <= 16 && f.floors > 1, ROOF = 99;
  const u = (x: number) => x * half * dir;
  const used: { u: number; n: number; wave: number }[] = [];
  const gap = (at: number, n: number, mine: boolean) => used.reduce((g, q) => (q.n === n && (!mine || q.wave === d.wave) ? Math.min(g, Math.abs(q.u - at)) : g), Infinity);
  const hold = (at: number, n: number) => { used.push({ u: at, n, wave: d.wave }); return at; };
  const along = (want: number, n: number, mine = false, room = 2.7) => {
    for (let o = 0; o <= 2 * Math.ceil((2 * half) / 1.4) + 1; o++) {
      const at = want + (o % 2 ? 1 : -1) * Math.ceil(o / 2) * 1.4;
      if (Math.abs(at) <= half + 0.01 && gap(at, n, mine) >= room) return at;
    }
    return undefined;
  };
  const climb = (n: number) => [...Array.from({ length: reach + 1 }, (_, i) => i)].sort((p, q) => (p < n ? 10 + n - p : p - n) - (q < n ? 10 + n - q : q - n));
  const onRoof = (at: number, label: string, tough: number) => wallSpot(f, 'roof', hold(at, ROOF), 0, label, tough);
  const canRoof = roofed || (narrow && f.height <= 18);
  const win = (x: number, floor: number, label: string, tough: number) => {
    const n = Math.min(floor, top), want = u(x);
    for (const m of climb(n)) { const at = along(want, m); if (at !== undefined) return wallSpot(f, 'window', hold(at, m), m, label, tough); }
    if (canRoof) { const at = along(want, ROOF, false, 3); if (at !== undefined) return onRoof(at, label, tough); }
    for (const room of [2.2, 1.4]) for (const m of climb(n)) { const at = along(want, m, true, room); if (at !== undefined) return wallSpot(f, 'window', hold(at, m), m, label, tough); }
    return wallSpot(f, 'window', hold(want, n), n, label, tough);
  };
  const high = (x: number, label: string, tough: number) => (roofed ? onRoof(u(x), label, tough) : win(x, top, label, tough));
  const extra = (label: string, tough: number, i: number) => {
    const rows = Array.from({ length: reach + 1 }, (_, m) => m);
    if (canRoof && (narrow || d.wave === 2)) rows.push(ROOF);
    const steps = Math.max(1, Math.ceil((2 * half) / 1.2));
    let best = { at: 0, n: reach, score: -Infinity };
    for (const n of rows) for (let j = 0; j <= steps; j++) {
      const at = -half + (2 * half * j) / steps, mine = gap(at, n, true), any = gap(at, n, false);
      if (mine < 2.6) continue;
      const y = n === ROOF ? reach + 1 : n;
      const near = used.reduce((g, q) => (q.wave === d.wave ? Math.min(g, Math.hypot(q.u - at, ((q.n === ROOF ? reach + 1 : q.n) - y) * 3.2)) : g), 8);
      const lean = d.wave === 2 ? y * (narrow ? 0.6 : 1.6) : d.wave === 1 ? -y * 0.4 : 0;
      const score = Math.min(near, 5.5) + (any < 2.6 ? -5 : 0) + lean - (n === ROOF && !narrow ? 2 : 0) - Math.abs(at - u(i % 2 ? 0.5 : -0.5)) * 0.05;
      if (score > best.score) best = { at, n, score };
    }
    if (best.score === -Infinity) {
      const at = u(((i % 3) - 1) * 0.7);
      if (f.height <= 18) return { ...onRoof(at, label, tough), at: onFacade(f, at, -3 - i) };
      const s = wallSpot(f, 'window', hold(at, reach + 1), reach, label, tough);
      return { ...s, up: Math.min(f.height - 1.8, sill(f, reach) + 3 * (1 + (i % 2))) };
    }
    return best.n === ROOF ? onRoof(best.at, label, tough) : wallSpot(f, 'window', hold(best.at, best.n), best.n, label, tough);
  };
  const prop = (form: Form, x: number, label: string, tough: number, alt: string, out = 2.4) => {
    let at: XZ | null = null;
    for (const [du, o] of [[0, 0], [2.5, 0.4], [-2.5, 0.4], [0, 1.5], [4, 1]]) if ((at = d.ground(before(clamp(u(x) + du, -half, half), out + o), form === 'gas' ? 0.3 : 0.9))) break;
    return at ? groundSpot(form, at, yaw, label, tough) : win(x, 0, alt, tough);
  };
  const exit = (at: number, label: string, tough: number, fuse: number) => {
    const stand = d.stand(before(at, 1.1)), inward = at > 0 ? -1 : 1;
    const block = d.ground(before(at + inward * 1.8, 3.6), 0.6);
    const i = d.lit(block ? groundSpot('bin', block, yaw, label, tough) : wallSpot(f, 'door', clamp(at + inward * 1.8, own.lo + 0.5, own.hi - 0.5), 0, label, tough));
    d.victim(stand, [i], fuse, 'door');
    return i;
  };
  return { door, top, u, win, high, prop, exit, extra };
}

function finals(d: Draft, f: Facade) {
  const F = front(d, f), lib = /library/i.test(d.p.name);
  const a = d.lit(F.win(-0.9, 1, lib ? 'Reading room' : 'Lecture hall', 6));
  const a2 = d.idle(F.win(-0.35, 1, lib ? 'Book stacks' : 'Classroom', 3)), a3 = d.idle(F.win(0.2, 1, 'Study lounge', 3));
  d.spread([a, a2, a3], 6.5);
  F.exit(F.door, 'Burning exit', 3, 6.5);
  d.fill(['Copy room'], F.extra);

  d.wave = 1;
  const b = d.lit(F.win(-0.6, 0, 'Server closet', 6));
  const t = d.risk(F.prop('transformer', -0.95, 'Transformer', 1, 'Fuse box'));
  d.hazard(t, b, 6.5, d.idle(F.win(-1, 2, 'Corner office', 3)));
  d.stakes(d.lit(F.win(0.15, 0, lib ? 'Rare books room' : 'Exam storage', 2.5)), 5.5, lib ? 'Save the rare books' : 'Save the final exams');
  d.fill(['Computer lab'], F.extra);

  d.wave = 2;
  d.lit(F.win(-0.5, F.top, 'Stairwell', 3.5));
  const c = d.lit(F.high(0.1, f.height <= 16 ? 'Roof blaze' : 'Upper floor blaze', 5.5));
  d.surge(c, [d.idle(F.win(0.95, F.top, 'Upper window', 3))]);
  d.fill(['Faculty lounge', 'Seminar room', 'Records office'], F.extra);
}

function dorm(d: Draft, f: Facade) {
  const F = front(d, f);
  const a = d.lit(F.win(-0.2, 1, 'Floor lounge', 4.5));
  d.spread([a, d.idle(F.win(0.35, 1, 'Dorm room', 3))], 9);
  F.exit(F.door, 'Lobby doors', 2.8, 7);
  F.exit(F.u(-0.85), 'Side exit', 2.8, 11);

  d.wave = 1;
  const b = d.lit(F.prop('dumpster', -0.45, 'Dumpster', 6, 'Laundry room', 2.8));
  const g = d.risk(F.prop('gas', -0.05, 'Gas meters', 1, 'Boiler room', 0.4));
  d.hazard(g, b, 4.5, d.idle(F.win(-0.6, 1, 'Corner room', 3)));
  d.fill(['Mail room', 'Bike room'], F.extra);

  d.wave = 2;
  const c = d.lit(F.win(-0.8, F.top, 'Upstairs kitchen', 5));
  d.spread([c, d.idle(F.win(-0.25, F.top, 'Upstairs room', 3)), d.idle(F.win(0.3, F.top, 'Upstairs lounge', 3))], 7.5);
  d.stakes(d.lit(F.win(0.85, F.top, 'RA’s office', 2.5)), 5.5, 'Save the RA’s office');
  d.fill(['Study room', 'Hallway', 'Suite'], F.extra);
}

function rush(d: Draft, f: Facade) {
  const F = front(d, f);
  const a = d.lit(F.win(-0.85, 0, 'Kitchen window', 5.5));
  d.spread([a, d.idle(F.win(-0.3, 0, 'Counter', 3)), d.idle(F.win(0.2, F.top ? 1 : 0, F.top ? 'Upstairs flat' : 'Booth seating', 3))], 6.5);
  F.exit(F.door, 'Kitchen door', 3, 7);
  d.fill(['Prep station'], F.extra);

  d.wave = 1;
  const b = d.lit(F.prop('grease', -0.6, 'Grease bin', 6, 'Fryer station'));
  const g = d.risk(F.prop('gas', -0.15, 'Gas line', 1, 'Gas valve', 0.4));
  d.hazard(g, b, 4.5, d.idle(F.prop('dumpster', -1, 'Dumpster', 3, 'Pantry', 3)));
  d.fill(['Dish pit', 'Dry storage'], F.extra);

  d.wave = 2;
  const c = d.lit(F.high(-0.4, f.height <= 16 && f.floors > 1 ? 'Roof vent' : 'Kitchen hood', 5.5));
  d.spread([c, d.idle(F.win(-1, F.top, 'Back office', 3))], 8);
  d.stakes(d.lit(F.win(0.55, 0, 'Dining room', 2.8)), 6, 'Save the dining room');
  d.fill(['Bar', 'Party room', 'Storeroom'], F.extra);
}

function gameday(d: Draft, p: Place) {
  const bays = p.bays!.slice(0, 6), s = p.stop, sites = d.c.roads.sites;
  const yaw = bays[0].yaw, mid: XZ = [(bays[0].at[0] + bays[5].at[0]) / 2, (bays[0].at[1] + bays[5].at[1]) / 2];
  const near = dist(local(mid, yaw, 1), s.center) < dist(local(mid, yaw, -1), s.center) ? 1 : -1;
  const pitch = dist(bays[0].at, bays[1].at);
  const at = (i: number, toward: number, shift = 0): XZ => {
    const q = local(bays[i].at, yaw, toward * near), o = bays[i < 5 ? i + 1 : 4].at, k = ((i < 5 ? 1 : -1) * shift) / (pitch || 1);
    return [q[0] + (o[0] - bays[i].at[0]) * k, q[1] + (o[1] - bays[i].at[1]) * k];
  };
  const face = near > 0 ? yaw : yaw + Math.PI;
  const car = (i: number, kind: VehicleKind, label: string, tough: number, color: string) => groundSpot('car', bays[i].at, bays[i].yaw, label, tough, { car: { kind, color } });
  const cars = [0, 1, 4, 5].map((i) => bays[i].at), put: XZ[] = [];
  const things = thingsNear(sites, mid, 24);
  const fits = (q: XZ, r: number) => !sites.blocked(q, r) && !sites.onRoadway(q) && !touches(things, q, r) && dist(q, s.center) < 28
    && cars.every((c) => [-1.4, 0, 1.4].every((f) => dist(local(c, yaw, f), q) > 1.1 + r)) && put.every((o) => dist(o, q) > 1.6 + r);
  const spot = (r: number, ...tries: XZ[]): XZ => {
    const q = tries.find((t) => fits(t, r)) ?? [4, -4, 5.5, -5.5, 7, -7, 8.5, -8.5].flatMap((t) => [2, 3, 1, 4, 0, 5].map((i) => at(i, t))).find((t) => fits(t, r)) ?? clear(sites, tries[0], r) ?? tries[0];
    put.push(q); return q;
  };
  const thing = (form: Form, q: XZ, label: string, tough: number) => groundSpot(form, q, face, label, tough);

  const seated = new Set<string>();
  const extra = (label: string, tough: number, n: number) => {
    const hub = d.r.spots.find((q) => q.lit && q.extra?.act === d.wave)?.at ?? mid;
    const near = [0, 1, 2, 3, 4, 5].flatMap((i) => [4.4, -4.4, 6, -6, 7.5, -7.5].map((t) => at(i, t))).sort((p, q) => dist(p, hub) - dist(q, hub));
    const q = near.find((t) => dist(t, hub) < 12 && dist(t, s.center) < 26 && fits(t, 0.8));
    if (q) { put.push(q); return thing(/grill|smoker/i.test(label) ? 'grill' : 'table', q, label, tough); }
    const cars = d.r.spots.flatMap((q, i) => (q.form === 'car' && q.on === undefined ? [i] : []));
    cars.sort((p, q) => dist(d.r.spots[p].at, hub) - dist(d.r.spots[q].at, hub));
    const on = cars.find((i) => !seated.has(`${d.wave}.${i}`) && !d.r.spots.some((q) => q.on === i)) ?? cars[n % cars.length], h = d.r.spots[on];
    seated.add(`${d.wave}.${on}`);
    return groundSpot('car', local(h.at, h.yaw, 1.5), h.yaw, `${h.label} roof`, tough, { on, up: 1.4 });
  };

  const a = d.lit(car(1, 'suv', 'Fan’s SUV', 6, '#e8641b'));
  d.spread([a, d.idle(car(0, 'sedan', 'Alum’s sedan', 3, '#13294b'))], 6.5);
  const stand = at(2, -1.2, pitch / 2 - 0.6);
  put.push(stand);
  const block = d.lit(thing('table', spot(0.9, at(2, 1.8, pitch / 2 - 0.6), at(2, 3.6, 1)), 'Snack table', 3));
  d.victim(stand, [block], 6.5, 'cornered');

  d.wave = 1;
  const b = d.lit(car(4, 'pickup', 'Pickup truck', 6, '#13294b'));
  const tank = d.risk(groundSpot('tank', local(bays[4].at, bays[4].yaw, -1.8), bays[4].yaw, 'Fuel tank', 1, { on: b }));
  d.hazard(tank, b, 4.5, d.idle(car(5, 'van', 'Superfan van', 3, '#e8641b')));

  d.wave = 2;
  d.lit(thing('table', spot(0.9, at(3, -4.2), at(3, 4.2), at(4, -4.2)), 'Buffet table', 3.5));
  const c = d.lit(thing('grill', spot(0.6, at(2, -4.4, -0.5), at(1, 4.2), at(1, -4.2)), 'Mega grill', 5.5));
  d.surge(c, [d.idle(thing('table', spot(0.9, at(4, 4.2), at(5, -4.2), at(5, 4.2), at(0, -4.2)), 'Dessert table', 3))]);
  [['Drinks table'], ['Wing station', 'Smoker'], ['Nacho bar', 'Kettle grill', 'Merch table']].forEach((l, w) => { d.wave = w; d.fill(l, extra); });
}

export function stage(c: PlanCtx, id: FinaleId, p: Place): Built {
  const d = new Draft(c, p, id);
  switch (id) {
    case 'finals': finals(d, p.facade!); break;
    case 'dorm': dorm(d, p.facade!); break;
    case 'rush': rush(d, p.facade!); break;
    case 'gameday': gameday(d, p); break;
    default: { const never: never = id; void never; }
  }
  const b = d.done();
  return c.level < 3 ? b : { ...b, recipe: twist(b.recipe, c, id) };
}

function twist(r: Recipe, c: PlanCtx, id: FinaleId): Recipe {
  const k = slack(c.level), first = r.chains?.[0];
  if ((id === 'rush' || id === 'dorm') && first) {
    const a = r.spots[first.row[0]].at, z = r.spots[first.row[first.row.length - 1]].at, toward: XZ = [z[0] - a[0], z[1] - a[1]];
    return withMechanics({ ...r, chains: r.chains!.map((q) => ({ ...q, every: q.every * 1.3 })) }, { wind: { toward, strength: 0.25, gusts: { every: 10 } } });
  }
  const at = r.spots.findIndex((s) => s.wave === 2);
  return at < 0 ? r : withMechanics(r, { flares: [{ at: [at], after: 9 * k }] });
}
