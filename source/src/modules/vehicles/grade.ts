import type { AssetEntry } from '../../core/assets.ts';
import { isHifi } from '../../core/hifi.ts';
import { isOwnCar, isRare, isShared, KIND_OF, matchAssets, seasonOf, type Role } from './assets.ts';
import { looksOf } from './cabby-fleet/retired.ts';
import { offer, shares, successors } from './climb/mix/purpose.ts';
import { Withdrawals } from './climb/mix/withdrawn.ts';

const civic = (e: AssetEntry) => !isRare(e) && !seasonOf(e);
const sizeOf = (e: AssetEntry) => ((e.extra?.body_size_m ?? e.collider?.size ?? e.scale?.size_m) as number[] | undefined) ?? [0, 0, 0];

const seats = (e: AssetEntry) => Object.keys((e.extra?.anchors ?? {}) as object).filter((n) => /^anchor_seat_\d/.test(n)).length;

export function nearest(e: AssetEntry, among: readonly AssetEntry[]): AssetEntry | undefined {
  const s = sizeOf(e), tags = e.tags ?? [], room = Math.min(3, seats(e));
  const cost = (o: AssetEntry) => sizeOf(o).reduce((sum, v, i) => sum + Math.abs(v - (s[i] ?? v)), 0) / Math.max(1, s[2] || 4)
    - 0.2 * (o.tags ?? []).filter((t) => tags.includes(t)).length / Math.max(4, tags.length) + (isRare(o) ? 1 : 0) + (seats(o) < room ? 0.5 : 0);
  return [...among].sort((a, b) => cost(a) - cost(b) || (a.id < b.id ? -1 : 1))[0];
}

export class Grading {
  readonly kept: AssetEntry[];
  private heir = new Map<string, AssetEntry>();
  readonly mix: Withdrawals;

  constructor(all: AssetEntry[]) {
    if (all.some(isOwnCar)) all = all.filter((e) => !isOwnCar(e));
    this.kept = all;
    if (!all.some(isHifi)) { this.mix = new Withdrawals(all, this.heir); return; }
    const needed = new Set<AssetEntry>();
    for (const r of Object.keys(KIND_OF) as Role[]) {
      if (looksOf(r) !== r) continue;
      const list = matchAssets(all, r), good = list.filter(isHifi), succeeds = good.some(civic);
      for (const e of list) {
        const to = succeeds && !isHifi(e) && (!isShared(e) || good.some(isShared)) ? nearest(e, successors(e, good, r)) : undefined;
        if (to) this.heir.set(e.id, to); else needed.add(e);
      }
    }
    for (const e of needed) this.heir.delete(e.id);
    const kept = all.filter((e) => !this.heir.has(e.id));
    this.mix = new Withdrawals(kept, this.heir);
    this.kept = this.mix.without(kept);
  }

  instead(id: string) { return this.heir.get(id); }
  models(role: Role) { return matchAssets(this.kept, role); }
  choose(pool: AssetEntry[], role: Role, n: number, area: number, maxTex: number) { role = looksOf(role); return offer(pool, role, n, area, this.mix.choose(pool, role, n, area, maxTex)); }
  shares<M extends { key: string }>(role: Role, set: readonly M[]) { return shares(this.kept, role, set); }
}
