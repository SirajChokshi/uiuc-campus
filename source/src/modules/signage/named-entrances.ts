import type { Building, Business, Entrance } from '../../core/data.ts';
import { yawForward } from '../../core/geo.ts';
import type { Detail } from './style.ts';

const key = (s: unknown) => (typeof s === 'string' ? s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() : '');
const GENERIC = /\b(entrance|entry|exit|door|lobby|loading|dock|rear|side|back|service|delivery|garage|stairs?|parking|employees?|staff|receiving)\b/;
const TRADES: [RegExp, string][] = [
  [/hair|salon|barber|nail|spa\b|beauty/, 'salon'], [/cafe|coffee|bakery|tea\b/, 'cafe'], [/bar\b|pub\b|tavern|lounge/, 'bar'],
  [/grill|pizza|kitchen|restaurant|taco|sushi/, 'restaurant'], [/shop|store|boutique|market|books/, 'store'],
];

function wallAt(o: Building, e: Entrance): number[] | undefined {
  const ring = o.polygon?.[0] ?? [], [nx, nz] = yawForward(e.yaw);
  let best: number[] | undefined, near = 2;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 3) continue;
    const tx = nz, tz = -nx, along = ((b[0] - a[0]) * tx + (b[1] - a[1]) * tz) / len;
    if (Math.abs(along) < 0.9) continue;
    const [l, r] = along > 0 ? [a, b] : [b, a], ux = (r[0] - l[0]) / len, uz = (r[1] - l[1]) / len;
    const dx = e.at[0] - l[0], dz = e.at[1] - l[1], s = dx * ux + dz * uz, off = Math.abs(dx * uz - dz * ux);
    if (s < 0 || s > len || off >= near) continue;
    near = off;
    const w = Math.min(len, 10), s0 = Math.min(Math.max(s - w / 2, 0), len - w);
    best = [l[0] + ux * s0, l[1] + uz * s0, l[0] + ux * (s0 + w), l[1] + uz * (s0 + w)];
  }
  return best;
}

export function entranceShops(buildings: Iterable<Building>, businesses: readonly Business[]): Business[] {
  const held = new Set<string>(), known = new Set<string>();
  for (const b of businesses) {
    if (!b) continue;
    if (b.buildingId) held.add(b.buildingId);
    for (const n of [b.name, b.brand, b.sign?.text]) known.add(key(n));
  }
  const out: Business[] = [];
  for (const o of buildings) {
    if (o.kind !== 'commercial' || o.landmark || held.has(o.id) || o.signs?.length || !Array.isArray(o.entrances)) continue;
    for (const e of o.entrances) {
      const k = key(e?.name);
      if (e?.kind !== 'storefront' || k.length < 3 || GENERIC.test(k) || known.has(k) || !Array.isArray(e.at)) continue;
      const trade = TRADES.find(([re]) => re.test(k))?.[1], front = trade && Number.isFinite(e.yaw) ? wallAt(o, e) : undefined;
      if (!trade || !front) continue;
      known.add(k);
      const shop: Business & { detail: Detail } = {
        id: `entrance-${k.replace(/ /g, '-')}`, name: e.name!.trim(), category: trade, subcategory: k,
        buildingId: o.id, address: o.address, at: e.at, yaw: e.yaw, level: 0, storefront: 'street',
        provenance: { status: 'inferred', sources: ['named storefront entrance'] }, detail: { front },
      };
      out.push(shop);
    }
  }
  return out;
}
