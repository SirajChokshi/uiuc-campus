import type { XZ } from '../../../../../core/data.ts';
import { inPolygon, yawFromDir } from '../../../../../core/geo.ts';
import type { Anim, Appearance } from '../../../../characters/api.ts';
import type { VehicleKind } from '../../../../vehicles/api.ts';
import { dist } from '../../../graph.ts';
import type { Icon } from '../../../icons.ts';
import { local, type Rng, type Stop } from '../../../packs/jobs/roads.ts';
import { hardness, mix } from '../../../packs/jobs/rules.ts';
import { shuffled } from '../../../packs/jobs/shift.ts';
import { isCarRoad, pick, type Sites } from '../../../sites.ts';
import { REACH, type Call, type Form, type Kind, type Lines, type Place, type PlanCtx, type Recipe, type SpotSpec } from '../api.ts';
import { pageCtx } from '../debug.ts';
import { makeCall } from '../kit.ts';
import { clear, groundSpot, hydrantFor, sideOf } from '../scout/scout.ts';
import { grit, slack } from '../sim/sim.ts';

export type Body = { kind: VehicleKind; model: string; color?: string; len: number; name: string };
const body = (kind: VehicleKind, model: string, len: number, name: string): Body => ({ kind, model, len, name });

export const BODIES = {
  beater: body('sedan', 'veh_car_sedan_beater', 4.3, 'Old beater'),
  economy: body('sedan', 'veh_car_sedan_economy', 4.6, 'Compact sedan'),
  midsize: body('sedan', 'veh_car_sedan_midsize', 4.9, 'Sedan'),
  fullsize: body('sedan', 'veh_car_sedan_fullsize', 5, 'Big sedan'),
  hatch: body('hatchback', 'veh_car_hot_hatch', 3.8, 'Hot hatch'),
  small: body('hatchback', 'veh_car_hatchback_small', 4.2, 'Tiny hatchback'),
  wagon: body('hatchback', 'veh_car_wagon', 4.6, 'Station wagon'),
  crossover: body('suv', 'veh_car_crossover', 4.5, 'Crossover'),
  suv: body('suv', 'veh_car_suv_midsize', 5.3, 'SUV'),
  offroad: body('suv', 'veh_car_suv_offroad', 3.8, 'Off-roader'),
  family: body('suv', 'veh_car_crossover_midsize', 4.8, 'Family SUV'),
  pickup: body('pickup', 'veh_car_pickup_regular', 5.8, 'Pickup'),
  bigPickup: body('pickup', 'veh_car_pickup_regular', 5.8, 'Big pickup'),
  crewCab: body('pickup', 'veh_car_pickup', 6.3, 'Crew cab'),
  retro: body('sports', 'veh_car_coupe_retro', 5, 'Classic muscle car'),
  roadster: body('sports', 'veh_car_roadster', 4, 'Roadster'),
  tourer: body('sports', 'veh_car_grand_tourer', 4.5, 'Grand tourer'),
  coupe: body('sports', 'veh_car_coupe_sports', 4.7, 'Sports coupe'),
  fastback: body('sedan', 'veh_car_sedan_fastback', 4.9, 'Fastback'),
  food: body('truck', 'veh_svc_truck_food', 8, 'Food truck'),
  van: body('van', 'veh_car_van_compact', 4.6, 'Delivery van'),
  shuttle: body('van', 'veh_car_van_passenger', 5.9, 'Shuttle van'),
  reefer: body('truck', 'veh_svc_truck_reefer', 8.5, 'Freezer truck'),
};
export const EVERYDAY = [BODIES.economy, BODIES.midsize, BODIES.hatch, BODIES.small, BODIES.wagon, BODIES.crossover, BODIES.family, BODIES.fullsize];
export const PRIZES = [BODIES.retro, BODIES.roadster, BODIES.tourer, BODIES.coupe];
const PAINT = ['#8c2f2f', '#2f4f7a', '#b9bcc0', '#3d5c4a', '#d8d4c8', '#5a5f66', '#7a5a3a', '#a7b4c2'];
export const PRIZE_PAINT = ['#c8102e', '#f2b705', '#0f7c8c', '#e8e8e8'];
export const ORANGE = '#e84a27', NAVY = '#13294b';

export const ride = (b: Body, rng: Rng, color?: string): NonNullable<SpotSpec['car']> =>
  ({ kind: b.kind, model: b.model, ...(b.kind === 'truck' ? {} : { color: color ?? pick(PAINT, rng) }) });

export const PROPS = {
  dumpsters: ['prop_sl_dumpster_green', 'prop_sl_dumpster_brown', 'prop_dumpster'],
  recycling: 'prop_sl_dumpster_blue',
  carts: ['prop_sl_cart_grey', 'prop_sl_cart_blue', 'prop_sl_cart_green', 'prop_sl_cart_open'],
  bags: 'prop_sl_trashbags', bags2: 'prop_sl_trashbags_mixed', boxes: 'prop_sl_boxes', flat: 'prop_sl_boxes_flat',
  crates: 'prop_sl_crates', kegs: 'prop_sl_kegs', grease: 'prop_sl_grease', gas: 'prop_sl_gas_bank',
  grill: 'prop_grill_park_charcoal', table: 'prop_table_picnic_wood', table2: 'prop_front_picnic_table', shade: 'prop_table_cafe_umbrella',
  chair: 'prop_chair_adirondack', heater: 'prop_front_patio_heater', bin: 'prop_trash_can_tailgate_recycling',
  sign: 'prop_sandwich_board', cone: 'prop_traffic_cone',
};

export interface Dress { form: Form | 'cone' | 'chair'; at: XZ; yaw: number; model: string }
export interface Cast { at: XZ; look?: Partial<Appearance>; idle: Anim; back?: XZ; lead?: boolean }
export type Words = [string, string];
export interface Scene {
  dress: Dress[];
  cast: Cast[];
  say: Partial<Record<string, Words>>;
  quips: { good: string[]; bad: string[]; panic: string[] };
  guard: Record<number, Icon>;
  mood: 'street' | 'party';
  glum: string;
}

export const scene = (s: Partial<Scene> & Pick<Scene, 'quips' | 'glum'>): Scene => ({ dress: [], cast: [], say: {}, guard: {}, mood: 'street', ...s });

export function pace(level: number) {
  const g = grit(level), ease = mix(1.12, 1, hardness(level));
  return {
    tough: (t: number) => t * g,
    race: (t: number, share = 0.62) => Math.max(4.6, t * g * 0.94 * share * ease),
    fuse: (t: number) => t * g * mix(0.86, 0.8, hardness(level)),
    slack: (t: number) => t * slack(level),
  };
}

export const juggle = (level: number, creeps: number, throws: number): Pick<Recipe, 'chains' | 'surges'> =>
  ({ chains: [{ row: [0, creeps], every: pace(level).tough(8.5), hold: 18 }], surges: [{ at: 1, catches: [throws] }] });

export function order(c: PlanCtx, kind: Kind, all: readonly string[]): string[] {
  if (c.variant && all.includes(c.variant)) return [c.variant];
  const used = new Set(c.before.filter((b) => b.kind === kind).map((b) => b.variant));
  const mixd = shuffled(all, c.rng);
  return [...mixd.filter((v) => !used.has(v)), ...mixd.filter((v) => used.has(v))];
}

export const carSpot = (at: XZ, yaw: number, label: string, tough: number, car: SpotSpec['car'], more: Partial<SpotSpec> = {}) =>
  groundSpot('car', at, yaw, label, tough, { car, ...more });
export const propSpot = (form: Form, at: XZ, yaw: number, label: string, tough: number, model: string, more: Partial<SpotSpec> = {}) =>
  groundSpot(form, at, yaw, label, tough, { model, ...more });

export const facing = (a: XZ, b: XZ) => yawFromDir(b[0] - a[0], b[1] - a[1]);

export interface Frame { o: XZ; along: XZ; away: XZ; at(u: number, d?: number): XZ;   inYaw: number; outYaw: number; fwdYaw: number }

function frame(o: XZ, along: XZ, away: XZ): Frame {
  return {
    o, along, away,
    at: (u, d = 0) => [o[0] + along[0] * u + away[0] * d, o[1] + along[1] * u + away[1] * d],
    inYaw: yawFromDir(away[0], away[1]), outYaw: yawFromDir(-away[0], -away[1]), fwdYaw: yawFromDir(along[0], along[1]),
  };
}

export function rowFrame(p: Place): Frame {
  const b = p.bays!, s = p.stop, a = b[0].at, z = b[b.length - 1].at;
  const ahead: XZ = [-Math.sin(s.yaw), -Math.cos(s.yaw)];
  const L = dist(a, z);
  let along: XZ = L > 1 ? [(z[0] - a[0]) / L, (z[1] - a[1]) / L] : ahead;
  if (along[0] * ahead[0] + along[1] * ahead[1] < 0) along = [-along[0], -along[1]];
  let away: XZ = [-along[1], along[0]];
  const o: XZ = [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2];
  if ((o[0] - s.center[0]) * away[0] + (o[1] - s.center[1]) * away[1] < 0) away = [-away[0], -away[1]];
  return frame(o, along, away);
}

export function baysInOrder(p: Place) {
  const f = rowFrame(p), u = (q: XZ) => (q[0] - f.o[0]) * f.along[0] + (q[1] - f.o[1]) * f.along[1];
  return [...p.bays!].sort((a, b) => u(a.at) - u(b.at));
}

export function free(sites: Sites, p: Place, q: XZ, r = 0.8) {
  if (sites.blocked(q, r) || sites.onRoadway(q)) return false;
  return !sites.fenced(p.center, q);
}

export function inLot(sites: Sites, p: Place, q: XZ) {
  const a = p.lot ? sites.data.areas?.find((x) => x.id === p.lot) : undefined;
  return !a?.polygon?.[0] || inPolygon(a.polygon, q[0], q[1]);
}

function spotNear(sites: Sites, p: Place, tries: XZ[], taken: readonly XZ[] = [], gap = 1.6, r = 0.6): XZ | null {
  for (const q of tries) if (free(sites, p, q, r) && taken.every((t) => dist(t, q) >= gap)) return q;
  return null;
}

export function standNear(sites: Sites, p: Place, tries: XZ[], taken: readonly XZ[] = []): XZ {
  return spotNear(sites, p, tries, taken, 1.2, 0.4) ?? clear(sites, tries[0], 0.4) ?? p.stop.curb;
}

export function kerbStop(p: Place): Place {
  const s = p.stop, side = sideOf(s, p.center);
  const edge = Math.abs((p.center[0] - s.center[0]) * Math.cos(s.yaw) - (p.center[1] - s.center[1]) * Math.sin(s.yaw));
  const want = Math.max(0, 3.8 - edge), shift = Math.min(want, Math.max(0, s.width / 2 - 1.4));
  if (shift < 0.2) return p;
  const at = local(s.center, s.yaw, 0, -side * shift);
  const stop: Stop = { ...s, center: at, lane: at };
  return { ...p, stop };
}

function hydrantClear(c: PlanCtx, p: Place, base: Stop, taken: XZ[]): Call['hydrant'] {
  const h = hydrantFor(c.roads, base);
  if (taken.every((t) => dist(t, h.at) > 3.5 && dist(t, h.hookup) > 4)) return h;
  const side = -sideOf(base, p.center);
  for (const sd of [side, -side]) for (const u of [-16, -20, 18, 22, -24]) {
    const at = local(base.center, base.yaw, u, sd * (base.width / 2 + 1.2)), hookup = local(base.center, base.yaw, u, sd * base.width * 0.2);
    if (!c.roads.sites.blocked(at, 0.3) && taken.every((t) => dist(t, at) > 3.5 && dist(t, hookup) > 4)) return { at, yaw: base.yaw + (sd * Math.PI) / 2, hookup };
  }
  return h;
}

export const reachable = (p: Place, r: Recipe, max = REACH + 4) => r.spots.every((s) => dist(s.at, s.post ?? p.stop.center) <= max);

export const fit = (long: string, short: string) => (long.length < 78 ? long : short);

export function assemble(c: PlanCtx, kind: Kind, variant: string, p: Place, recipe: Recipe, lines: Lines, sc: Scene, more: Partial<Call> = {}, base: Stop = p.stop): Call {
  const taken = [...recipe.spots.map((s) => s.at), ...(more.decor ?? []).map((d) => d.at)];
  const hydrant = hydrantClear(c, p, base, taken);
  const call = makeCall(c, kind, variant, p, recipe, lines, { hydrant, extra: { vehicle: sc }, ...more });
  call.crowd = (call.crowd ?? []).filter((q) => taken.every((t) => dist(t, q) > 4) && dist(q, hydrant.at) > 2).slice(0, sc.mood === 'party' ? 0 : 1);
  return call;
}

export function openLot(sites: Sites, p: Place, q: XZ, r = 0.8) {
  if (sites.blocked(q, r) || sites.fenced(p.center, q)) return false;
  if (!sites.onRoadway(q)) return true;
  return inLot(sites, p, q) && !sites.geo.roadsNear(q[0], q[1], 20, (road) => road.kind !== 'service' && isCarRoad(road)).some((h) => h.dist < h.road.width / 2 + 0.8);
}

export const drawn = () => pageCtx()?.services;

export function shaded(p: Place): boolean {
  const nature = drawn()?.nature;
  if (!nature?.treesNear) return false;
  const a = p.stop.center, b = p.center, L = dist(a, b);
  if (L < 6) return false;
  const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
  let cover = 0;
  for (const t of nature.treesNear((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L / 2 + 6)) {
    const along = (t.x - a[0]) * ux + (t.z - a[1]) * uz, off = Math.abs((t.x - a[0]) * uz - (t.z - a[1]) * ux);
    if (along > 0 && along < L + 2 && off < t.radius + 2 && t.height > 5) cover += t.radius;
  }
  return cover > 5;
}
