import type { AssetEntry } from '../../../core/assets.ts';
import type { Building, Business, WorldData } from '../../../core/data.ts';
import { dressStores } from '../storefronts/fuel-store.ts';
import { hex } from './brands.ts';
import { throughAprons } from './ground.ts';
import type { Hosted, Planned } from './host.ts';
import { stationsOf, type Station } from './plan.ts';

const SITES: Record<string, string> = { 'circle-k-canopy': 'osm:way/234065277', 'circle-k': 'osm:way/620963240' };
let sites: Set<string> | undefined;
export function authoredSites(): Set<string> {
  if (sites) return sites;
  let files: string[] = [];
  try { files = Object.keys(import.meta.glob('../../buildings/sites/*.ts')); } catch {
    const proc = (globalThis as { process?: { getBuiltinModule?(n: string): unknown } }).process;
    const fs = proc?.getBuiltinModule?.('node:fs') as { existsSync(d: URL): boolean; readdirSync(d: URL): string[] } | undefined;
    const dir = new URL('../../buildings/sites', import.meta.url);
    if (fs?.existsSync(dir)) files = fs.readdirSync(dir);
  }
  sites = new Set();
  for (const f of files) {
    const key = f.slice(f.lastIndexOf('/') + 1).replace(/\.ts$/, '');
    if (SITES[key]) sites.add(SITES[key]);
  }
  return sites;
}

function frontsIn(entries: Iterable<AssetEntry> | undefined): Set<string> {
  const out = new Set<string>();
  for (const e of entries ?? []) {
    if ((e?.extra?.storefront as { type?: string } | undefined)?.type !== 'storefront' || !Array.isArray(e.extra!.placements)) continue;
    for (const p of e.extra!.placements as { business_id?: string }[]) if (p?.business_id) out.add(p.business_id);
  }
  return out;
}

export function prepareFuel(data: WorldData, entries: Iterable<AssetEntry> | undefined, params: URLSearchParams) {
  const skip = (params.get('skip') ?? '').split(','), infra = params.get('infra');
  if (params.has('raw') || data.manifest?.fixture || skip.includes('fuel') || skip.includes('world') || skip.includes('buildings')) return;
  if (infra !== null && !infra.split(',').includes('fuel')) return;
  let list: Station[];
  try {
    const own = authoredSites(), fronts = frontsIn(skip.includes('signage') ? undefined : entries);
    list = stationsOf(data, undefined, (id) => own.has(id), (id) => fronts.has(id));
    if (!skip.includes('signage')) dressStores(data, list, (id, biz) => own.has(id) || fronts.has(biz));
  } catch (e) { console.error('[fuel]', e); return; }
  (data as Planned).fuel = list;
  if (data.roads) data.roads = throughAprons(data.roads, list);
  const roofs = new Map(list.filter((s) => s.canopy).map((s) => [s.canopy!, s])), shops = new Map(list.map((s) => [s.id, s]));
  for (const b of data.buildings ?? []) {
    const s = roofs.get(b?.id);
    if (!s) continue;
    const base = b.baseY ?? 0, lo = s.under - base, hi = s.top - base;
    b.parts = [{ polygon: b.polygon, minHeight: lo, height: hi, roof: { shape: 'flat', material: b.roof?.material, color: b.roof?.color }, facade: { material: 'metal_panel', color: hex(s.look.fascia), windowStyle: 'none' } }];
    b.height = hi;
    delete b.columns;
    (b as Hosted<Building>).fuel = s;
  }
  for (const b of data.businesses ?? []) { const s = shops.get(b?.id); if (s) (b as Hosted<Business>).fuel = s; }
}
