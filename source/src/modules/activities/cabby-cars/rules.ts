import type { VehicleKind } from '../../vehicles/api.ts';
import type { RideTier } from '../cabby-core/api.ts';
import * as L from '../packs/garage/ledger.ts';

export const WORN = 25;
export const LIFT = 1000;

type Car = Pick<L.Owned, 'kind' | 'model' | 'up'>;

export function fitted(up: Partial<Record<L.UpgradeId, number>>) {
  let sum = 0;
  for (const u of L.UPGRADES) for (let i = 0; i < (up[u.id] ?? 0) && i < u.tiers.length; i++) sum += u.tiers[i].price;
  return sum;
}

export const collector = (c: Pick<L.Owned, 'kind' | 'model'>) => !!c.model && L.EDITIONS.some((m) => m.id === c.model && m.kind === c.kind);
export const roomy = (k: VehicleKind) => k === 'suv' || k === 'van';

export function tiersOf(c: Car): RideTier[] {
  let rank = c.kind === 'sports' || collector(c) ? 2 : c.kind === 'sedan' || c.kind === 'suv' ? 1 : 0;
  if (rank < 2 && fitted(c.up) >= LIFT) rank++;
  const t: RideTier[] = ['standard'];
  if (rank >= 1) t.push('comfort');
  if (roomy(c.kind)) t.push('xl');
  if (rank >= 2) t.push('premier');
  return t;
}

const SEATS: Partial<Record<VehicleKind, number>> = { van: 7, bus: 7, truck: 1, ambulance: 1, bike: 0, scooter: 0 };

export function seatsOf(kind: VehicleKind, cabin?: number) {
  if (kind === 'sports') return 1;
  const n = cabin && cabin > 0 ? cabin : SEATS[kind] ?? 3;
  return roomy(kind) ? Math.max(3, n) : n;
}

export interface Purse { cash: number; club: boolean; cover?: boolean }
export interface Shape { health: number; dead?: boolean }

export const needsFix = (s: Shape) => !!s.dead || s.health < WORN;

export function fixCost(c: L.Owned, s: Shape, p: Purse) {
  if (p.cover || !needsFix(s)) return 0;
  const tow = L.callCost({ ...c, health: 0 }, p.club, true);
  if (s.health < 1) return tow;
  return Math.min(tow, L.repairCost(Math.min(s.health, WORN), c));
}

export interface Quote { fee: number; fix: boolean; blocked?: string }

export function quotes(cars: readonly L.Owned[], shapes: readonly Shape[], p: Purse): Quote[] {
  const costs = cars.map((c, i) => fixCost(c, shapes[i], p)), left = Math.max(0, Math.floor(p.cash));
  const spare = costs.some((n, i) => n <= p.cash || !cars[i].paid);
  return costs.map((n, i) => {
    const fix = needsFix(shapes[i]);
    if (n <= p.cash) return { fee: n, fix };
    if (!cars[i].paid || !spare) return { fee: left, fix };
    return { fee: n, fix, blocked: `Needs $${n} for ${shapes[i].health < 1 ? 'a tow' : 'repairs'}` };
  });
}

export class Choice {
  private pick = 0;
  private driven: object | null = null;
  private last = 0;

  see(s: L.Save, driven: L.Owned | null, body: object | null) {
    if (body !== this.driven) { this.driven = body; if (driven) this.pick = driven.id; }
    else if (this.last && s.last !== this.last) this.pick = driven?.id ?? 0;
    this.last = s.last;
  }

  set(id: number, s: L.Save) { this.pick = id; this.last = s.last; }

  of(s: L.Save, usable: (c: L.Owned) => boolean = () => true): L.Owned | undefined {
    const picked = this.pick ? s.cars.find((c) => c.id === this.pick) : undefined;
    if (picked) return picked;
    this.pick = 0;
    const fav = L.favorite(s);
    return !fav || usable(fav) ? fav : s.cars.find(usable) ?? fav;
  }
}
