import type { VehicleKind } from '../../../vehicles/api.ts';
import { looksOf, namesTaxi } from '../../../vehicles/cabby-fleet/retired.ts';
import { readDamage, type SavedDamage } from '../../../vehicles/wreck/keep/saved.ts';

export interface Model {
  kind: VehicleKind; name: string; price: number; paint: string;
  blurb: string;
  id?: string;
  kit?: Partial<Record<UpgradeId, number>>;
  glow?: string; smoke?: string;
  renown?: number;
}

export const STARTER: Model = { kind: 'hatchback', name: 'Hand-me-down hatchback', price: 0, paint: '#6f8fa6', blurb: 'It runs, mostly.' };
export const CATALOG: readonly Model[] = [
  { kind: 'sedan', name: 'Sedan', price: 350, paint: '#1f55c4', blurb: 'An everyday four-door' },
  { kind: 'van', name: 'Van', price: 500, paint: '#a7aaad', blurb: 'A roomy family hauler' },
  { kind: 'suv', name: 'SUV', price: 650, paint: '#24613a', blurb: 'A tall-riding family car' },
  { kind: 'pickup', name: 'Pickup', price: 800, paint: '#4a4e54', blurb: 'A truck with an open bed' },
  { kind: 'hatchback', id: 'rally', name: 'Rally hatchback', price: 1400, paint: '#e0a000', blurb: 'Engine tune 2, frame 2 and blue underglow fitted', kit: { engine: 2, armor: 2 }, glow: '#3d8bff' },
  { kind: 'sports', name: 'Sports car', price: 2000, paint: '#b80f14', blurb: 'A low, sporty coupe' },
];
export const EDITIONS: readonly Model[] = [
  { kind: 'pickup', id: 'offroad', name: 'Overland pickup', price: 3000, paint: '#b5652b', blurb: 'Engine tune 3, frame 3 and underglow fitted', kit: { engine: 3, armor: 3 }, glow: '#ff8a2a' },
  { kind: 'sports', id: 'track', name: 'Track edition', price: 5000, paint: '#c9a227', blurb: 'Every upgrade at level 2 or 3, underglow and drift smoke, in champagne gold', kit: { engine: 3, handling: 2, armor: 2, dashcam: 3, nitro: 1 }, glow: '#ffc93c', smoke: '#ff5a1f' },
  { kind: 'sports', id: 'legend', name: 'Legend edition', price: 9000, paint: '#7b2cf0', blurb: 'Every upgrade maxed, color-cycling underglow', kit: { engine: 3, handling: 3, armor: 3, dashcam: 3, nitro: 2 }, glow: 'cycle', smoke: '#b04cff', renown: 8000 },
];
export const FOR_SALE: readonly Model[] = [...CATALOG, ...EDITIONS];
export const modelOf = (k: string, id?: string) => (id && FOR_SALE.find((m) => m.id === id && m.kind === k)) || (k === STARTER.kind ? STARTER : CATALOG.find((m) => m.kind === k && !m.id));

export const PAINTS: readonly [string, string][] = [
  ['Illini orange', '#e8570f'], ['Illini navy', '#16294d'], ['Candy red', '#b80f14'], ['Glacier white', '#e4e2dc'],
  ['Midnight black', '#15161a'], ['Quicksilver', '#a7aaad'], ['Graphite', '#4a4e54'], ['Cobalt blue', '#1f55c4'],
  ['Sunburst yellow', '#e0a000'], ['Racing green', '#24613a'], ['Lake teal', '#16818a'], ['Plum', '#5b2a6e'],
];
export const FINISHES: readonly [string, string, number][] = [
  ['Champagne gold', '#c9a227', 0], ['Copper', '#b5652b', 0], ['Frozen mint', '#8fd8c0', 0],
  ['Candy magenta', '#d0217a', 2000], ['Neon lime', '#8fd11a', 8000], ['Ultraviolet', '#7b2cf0', 25000],
];
export const FINISH_FEE = 500;
export const paintName = (c: string) => [...PAINTS, ...FINISHES].find((p) => p[1] === c)?.[0] ?? 'Original paint';

export const GLOWS: readonly [string, string][] = [['Ice blue', '#3d8bff'], ['Teal', '#20e0d0'], ['Hot pink', '#ff3fa4'], ['Amber', '#ff8a2a'], ['Lime', '#7dff3a'], ['Lilac', '#b04cff'], ['Gold', '#ffc93c'], ['Flame', '#ff5a1f']];
export const GLOW_FEE = 600, CYCLE_FEE = 2500, SMOKE_FEE = 450;
export const CYCLE_RENOWN = 8000;
export const glowName = (c?: string) => (!c ? 'None' : c === 'cycle' ? 'Color cycle' : GLOWS.find((g) => g[1] === c)?.[0] ?? 'Custom');

export type UpgradeId = 'engine' | 'handling' | 'nitro' | 'armor' | 'dashcam';
export interface Upgrade { id: UpgradeId; name: string; tiers: { price: number; effect: string }[] }
export const UPGRADES: readonly Upgrade[] = [
  { id: 'engine', name: 'Engine tune', tiers: [{ price: 200, effect: '12% stronger acceleration' }, { price: 450, effect: '24% stronger acceleration' }, { price: 1500, effect: 'Race-built engine: 36% stronger acceleration' }] },
  { id: 'handling', name: 'Tires and brakes', tiers: [{ price: 200, effect: '6% more grip, 10% stronger brakes' }, { price: 450, effect: '12% more grip, 20% stronger brakes' }, { price: 1200, effect: 'Race setup: 18% more grip, 30% stronger brakes' }] },
  { id: 'nitro', name: 'Nitro kit', tiers: [{ price: 800, effect: 'An extra 3 s surge when you boost, recharged by drifting' }, { price: 2200, effect: 'A stronger 5 s surge when you boost, recharged by drifting' }] },
  { id: 'armor', name: 'Reinforced frame', tiers: [{ price: 150, effect: '30% less crash damage' }, { price: 350, effect: '55% less crash damage' }, { price: 1200, effect: '75% less crash damage' }] },
  { id: 'dashcam', name: 'Dash cam', tiers: [{ price: 150, effect: '25% more cash from stunts in this car' }, { price: 300, effect: '50% more cash from stunts in this car' }, { price: 900, effect: 'Double cash from stunts in this car' }] },
];
export const pull = (t: number) => [1, 1.12, 1.24, 1.36][t] ?? 1;
export function tuning(up: Partial<Record<UpgradeId, number>>, surge = 0) {
  const kit = up.handling ?? 0, accel = pull(up.engine ?? 0) * (1 + surge);
  return accel === 1 && !kit ? null : { accel, grip: 1 + kit * 0.06, brake: 1 + kit * 0.1 };
}
export const armor = (t: number) => [0, 0.3, 0.55, 0.75][t] ?? 0;
export const fame = (t: number) => [1, 1.25, 1.5, 2][t] ?? 1;
export const nitro = (t: number): [number, number] => ([[0, 0], [0.25, 3], [0.35, 5]] as [number, number][])[t] ?? [0, 0];

export class Nitro {
  level = 1;
  firing = false;
  private was = false;
  step(tier: number, boost: boolean, sliding: boolean, dt: number) {
    const [a, secs] = nitro(tier);
    if (!a) return 0;
    if (boost && this.level >= (this.was ? 1 : 0.4)) this.firing = true;
    this.was = boost;
    if (this.firing) {
      this.level = Math.max(0, this.level - dt / secs);
      if (!boost || !this.level) this.firing = false;
      else return a;
    }
    this.level = Math.min(1, this.level + dt / (sliding ? 6 : 25));
    return 0;
  }
}

export const MAX_CARS = 8;
export const RESPRAY = 40;
export const CALL_FEE = 5;
export const CLUB_FEE = 250;
export const COVER_FEE = 3000;

export interface Owned {
  id: number;
  kind: VehicleKind;
  paint: string;
  health: number;
  damage?: SavedDamage;
  paid: number;
  up: Record<UpgradeId, number>;
  look?: string;
  style?: string;
  odo: number;
  model?: string;
  glow?: string;
  smoke?: string;
}
export interface Save { cars: Owned[]; next: number; last: number; club: boolean; cover?: boolean }

const HEX = /^#[0-9a-f]{6}$/i;
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function makeCar(id: number, m: Model, paint = m.paint): Owned {
  return { id, kind: m.kind, paint, health: 100, paid: m.price, up: { engine: 0, handling: 0, nitro: 0, armor: 0, dashcam: 0, ...m.kit }, odo: 0,
    ...(m.id ? { model: m.id } : {}), ...(m.glow ? { glow: m.glow } : {}), ...(m.smoke ? { smoke: m.smoke } : {}) };
}
export const fresh = (): Save => ({ cars: [makeCar(1, STARTER)], next: 2, last: 1, club: false });

export function parse(raw: unknown): Save {
  if (typeof raw !== 'string') return fresh();
  let o: any;
  try { o = JSON.parse(raw); } catch { return fresh(); }
  if (!o || !Array.isArray(o.cars)) return fresh();
  const cars: Owned[] = [];
  for (const c of o.cars) {
    const m = c && modelOf(looksOf(c.kind), c.model);
    if (!m || !Number.isInteger(c.id) || cars.some((q) => q.id === c.id) || cars.length >= MAX_CARS) continue;
    const up = { engine: 0, handling: 0, nitro: 0, armor: 0, dashcam: 0 };
    for (const u of UPGRADES) up[u.id] = Math.floor(num(c.up?.[u.id], 0, u.tiers.length, u.id === 'handling' ? m.kit?.handling ?? 0 : 0));
    const damage = readDamage(c.damage);
    const kept = (s: unknown) => typeof s === 'string' && m.kind === c.kind && !namesTaxi(s);
    cars.push({ id: c.id, kind: m.kind, paint: HEX.test(c.paint) ? c.paint : m.paint, health: num(c.health, 0, 100, 100), ...(damage ? { damage } : {}), paid: num(c.paid, 0, 1e5, m.price), up,
      ...(kept(c.style) && c.style ? { style: c.style.slice(0, 120) } : kept(c.look) ? { look: c.look.slice(0, 80) } : {}), odo: num(c.odo, 0, 1e10, 0),
      ...(m.id ? { model: m.id } : {}), ...(c.glow === 'cycle' || HEX.test(c.glow) ? { glow: c.glow } : {}), ...(HEX.test(c.smoke) ? { smoke: c.smoke } : {}) });
  }
  if (!cars.length) return fresh();
  const next = Math.max(...cars.map((c) => c.id)) + 1;
  return { cars, next: Math.max(next, num(o.next, 0, 1e9, next)), last: cars.some((c) => c.id === o.last) ? o.last : cars[0].id, club: o.club === true, ...(o.cover === true ? { cover: true } : {}) };
}

export const carName = (c: Owned) => (c.paid ? modelOf(c.kind, c.model)!.name : STARTER.name);
export const lower = (n: string) => (n === 'SUV' ? n : n.toLowerCase());
export const wrecked = (c: Owned) => c.health < 1;
const value = (c: Owned) => Math.min(2500, c.paid || 200);

export const repairCost = (health: number, c?: Owned) => (health >= 99 ? 0 : Math.max(5, Math.round((100 - health) * (c ? 0.3 + value(c) / 2500 : 0.5))));
export const callCost = (c: Owned, club: boolean, atLot = false) => {
  const tow = wrecked(c) ? Math.round(60 + value(c) / 10) : 0;
  return club ? Math.round(tow / 2) : (atLot ? 0 : CALL_FEE) + tow;
};
export function resale(c: Owned) {
  if (!c.paid) return 0;
  let spent = 0;
  const kit = modelOf(c.kind, c.model)?.kit;
  for (const u of UPGRADES) for (let i = kit?.[u.id] ?? 0; i < c.up[u.id]; i++) spent += u.tiers[i].price;
  return Math.max(10, Math.round((c.paid * 0.6 + spent * 0.25 - repairCost(c.health, c)) / 5) * 5);
}
export function condition(h: number) { return h < 1 ? 'Wrecked' : h >= 99 ? 'Like new' : `${Math.round(h)}% condition`; }

export function callPrice(c: Owned, club: boolean, atLot: boolean, cash: number, cover = false) {
  if (cover) return 0;
  const n = callCost(c, club, atLot);
  if (cash >= n) return n;
  return !wrecked(c) ? 0 : c.paid ? n : Math.max(0, Math.floor(cash));
}

export const refund = (lost: number, tier: number) => (lost > 0 ? lost * armor(tier) : 0);

export function add(s: Save, c: Owned) { s.cars.push(c); s.next = Math.max(s.next, c.id + 1); s.last = c.id; }
export function drop(s: Save, id: number) {
  s.cars = s.cars.filter((c) => c.id !== id);
  if (s.last === id && s.cars.length) s.last = s.cars[0].id;
}
export const favorite = (s: Save) => s.cars.find((c) => c.id === s.last) ?? s.cars[0];
