import type { AssetEntry } from '../../core/assets.ts';
import type { Building, Business } from '../../core/data.ts';

const key = (v: unknown) => (typeof v === 'string' ? v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]+/gu, '') : '');
type Rec = Record<string, unknown>;
const recs = (v: unknown) => (Array.isArray(v) ? v.filter((r): r is Rec => !!r && typeof r === 'object') : []);

export function ownersOf(e: AssetEntry | undefined, b: Building, name: string | undefined, tenant: boolean, shops: readonly Business[]): string[] {
  const here = shops.filter((s) => s?.buildingId === b.id && s.name);
  const listed = [e?.extra?.businesses].flat().filter((v): v is string => typeof v === 'string');
  if (listed.length) return listed.filter((id) => here.some((s) => s.id === id));
  const m = (e?.extra?.interior ?? {}) as Rec;
  const title = typeof e?.name === 'string' ? e.name.replace(/\s*\([^)]*\)/g, '').replace(/\s+interiors?$/i, '') : '';
  const names = [name, m.name, tenant ? '' : b.name, title].map(key).filter(Boolean);
  const named = here.find((s) => names.includes(key(s.name)));
  if (named) return [named.id];
  if (!tenant) return [];
  const marked = new Set([...recs(m.rooms).map((r) => r.tenant), ...recs(m.interactions).flatMap((i) => [i.businessId, i.target])].filter(Boolean));
  const hit = here.filter((s) => marked.has(s.id) || marked.has(s.name));
  return hit.length === 1 ? [hit[0].id] : [];
}
