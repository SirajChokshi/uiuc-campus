import type { AssetEntry } from '../../../../core/assets.ts';
import { isHifi } from '../../../../core/hifi.ts';
import { isRare, matchAssets, seasonOf, type Role } from '../../assets.ts';
import type { Draw } from '../../mix.ts';

const words = (e: AssetEntry) => new Set([...(e.tags ?? []), ...e.id.split('_'), ...(typeof e.extra?.purpose === 'string' ? [e.extra.purpose] : [])]);
const has = (w: Set<string>, list: readonly string[]) => list.some((t) => w.has(t));

const TRUCKS: readonly (readonly [string, readonly string[]])[] = [
  ['tow', ['tow', 'towtruck', 'wrecker', 'recovery', 'rollback', 'flatbed']],
  ['refuse', ['garbage', 'trash', 'refuse', 'waste', 'recycling', 'sanitation', 'dumpster']],
  ['utility', ['utility', 'bucket', 'boom', 'lineman', 'plow', 'snowplow', 'snow', 'salt', 'publicworks', 'maintenance', 'facilities', 'sweeper']],
];
const DEPARTMENTS = ['uipd', 'urbana', 'champaign', 'cpd', 'upd', 'isp', 'sheriff', 'state'];
const SERVICES: readonly (readonly [string, readonly string[]])[] = [
  ['mail', ['usps', 'mail', 'mailtruck', 'postal']],
  ['security', ['cso', 'security']],
  ['facilities', ['facilities', 'maintenance']],
];

export function purposeOf(e: AssetEntry, role: Role): string {
  const w = words(e);
  if (role === 'truck') {
    const p = TRUCKS.find(([, t]) => has(w, t))?.[0] ?? 'delivery';
    return p === 'utility' && has(w, ['delivery', 'cargo', 'freight', 'parcel']) ? 'delivery' : p;
  }
  if (role === 'police' || role === 'firetruck') {
    const d = DEPARTMENTS.find((t) => w.has(t)) ?? '';
    return d === 'cpd' ? 'champaign' : d === 'upd' ? 'urbana' : d;
  }
  if (role === 'ambulance') return has(w, ['arrow']) ? 'arrow' : '';
  if (role === 'sedan' || role === 'suv' || role === 'pickup' || role === 'van' || role === 'hatchback') return SERVICES.find(([, t]) => has(w, t))?.[0] ?? '';
  return '';
}

const civic = (e: AssetEntry) => !isRare(e) && !seasonOf(e);

export function successors(e: AssetEntry, good: readonly AssetEntry[], role: Role): readonly AssetEntry[] {
  const p = purposeOf(e, role);
  const same = good.filter((o) => purposeOf(o, role) === p);
  if (same.length === good.length) return good;
  return same.some(civic) || (isRare(e) && same.length) ? same : [];
}

const TRUCK_SHARE: Record<string, number> = { delivery: 0.7, refuse: 0.12, utility: 0.1, tow: 0.08 };

const SERVICE_EVERY = 3;

const turn = <T>(list: readonly T[], at: number, k: number) => Array.from({ length: Math.min(k, list.length) }, (_, i) => list[(at + i) % list.length]);

function groups(list: readonly AssetEntry[], role: Role) {
  const by = new Map<string, AssetEntry[]>();
  for (const e of list) { const p = purposeOf(e, role); (by.get(p) ?? by.set(p, []).get(p)!).push(e); }
  return by;
}

const AREAS: number[] = [];
for (let i = -2; i <= 2; i++) for (let j = -2; j <= 4; j++) AREAS.push((((i * 7 + j * 13) % 997) + 997) % 997);
const indexOf = (area: number) => { const i = AREAS.indexOf(area); return i < 0 ? area % AREAS.length : i; };

function trucks(list: AssetEntry[], n: number, area: number): AssetEntry[] {
  if (list.length <= n) return list;
  const by = groups(list, 'truck'), lead = by.get('delivery') ?? [];
  const rest = [...by.keys()].filter((p) => p !== 'delivery');
  if (!lead.length || !rest.length) return turn(list, area * n, n);
  const a = indexOf(area), k = Math.min(lead.length, Math.max(1, n - rest.length, Math.ceil(n / 2)));
  const out = turn(lead, a * k, k), slots = n - k;
  for (let i = 0; i < Math.min(slots, rest.length); i++) {
    const t = a * slots + i, of = by.get(rest[t % rest.length])!;
    out.push(of[Math.floor(t / rest.length) % of.length]);
  }
  return out;
}

export function offer(pool: AssetEntry[], role: Role, n: number, area: number, chosen: AssetEntry[]): AssetEntry[] {
  if (role === 'truck') return trucks(matchAssets(pool, 'truck'), n, area);
  if (role === 'police' || role === 'firetruck' || role === 'ambulance') {
    const list = matchAssets(pool, role), by = [...groups(list, role).values()];
    if (by.length < 2 || list.length <= n) return chosen;
    const a = indexOf(area), out = turn(by, a * n, n).map((g) => g[a % g.length]);
    for (const e of turn(list, a, list.length)) if (out.length < n && !out.includes(e)) out.push(e);
    return out;
  }
  if (n < 2 || !chosen.length) return chosen;
  const list = matchAssets(pool, role).filter((e) => isRare(e) && purposeOf(e, role));
  if (!list.length) return chosen;
  const cars = chosen.filter((e) => !list.includes(e)), a = indexOf(area);
  if (!cars.length) return chosen;
  return a % SERVICE_EVERY ? cars : [...cars, list[(a / SERVICE_EVERY) % list.length]];
}

export function shares<M extends { key: string }>(pool: AssetEntry[], role: Role, set: readonly M[]): Draw<M>[] | null {
  if (role !== 'truck' || set.length < 2) return null;
  const byId = new Map(pool.map((e) => [e.id, e]));
  const of = set.map((m) => { const e = byId.get(m.key); return e ? purposeOf(e, 'truck') : 'delivery'; });
  const count = new Map<string, number>();
  for (const p of of) count.set(p, (count.get(p) ?? 0) + 1);
  if (count.size < 2) return null;
  const all = groups(matchAssets(pool, 'truck'), 'truck'), rest = [...all.keys()].filter((p) => p !== 'delivery').length;
  const here = [...count.keys()].filter((p) => p !== 'delivery');
  const lift = Math.max(1, rest / here.length);
  const part = (p: string) => TRUCK_SHARE[p] * lift;
  const others = Math.min(0.45, here.reduce((s, p) => s + part(p), 0)), scale = others / here.reduce((s, p) => s + part(p), 0);
  const weight = (p: string) => (p === 'delivery' ? 1 - others : part(p) * scale);
  return set.map((item, i) => ({ item, share: weight(of[i]) / count.get(of[i])! }));
}

export function detailed(list: AssetEntry[], role: Role): AssetEntry[] {
  const fine = list.filter(isHifi);
  if (!fine.length) return list;
  return list.filter((e) => isHifi(e) || (!!purposeOf(e, role) && !successors(e, fine, role).length));
}
