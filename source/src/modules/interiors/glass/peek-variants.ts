import type { PeekRevisions, PeekSite } from './peek-api.ts';
import { inRange, order } from './peek-refit-forms.ts';
import { inPlace, readSites } from './peek-sites.ts';

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function wellFormed(r: unknown) {
  if (r === undefined) return true;
  if (Array.isArray(r)) return r.length > 0 && r.every((v) => fin(v) || (typeof v === 'string' && v !== ''));
  if (!obj(r) || (r.from === undefined && r.to === undefined) || !Object.entries(r).every(([k, v]) => (k === 'from' || k === 'to') && order(v))) return false;
  const a = order(r.from), b = order(r.to);
  return !a || !b || (a.series === b.series && a.n <= b.n);
}
const fits = (r: PeekRevisions | undefined, v: unknown) => {
  if (!r) return true;
  const n = fin(v) || typeof v === 'string' ? v : 0;
  return Array.isArray(r) ? r.includes(n) : inRange(r, n);
};

export function formsOf(s: PeekSite): PeekSite[] | null {
  const { variants, ...own } = s;
  if (variants !== undefined && !Array.isArray(variants)) return null;
  const out: PeekSite[] = [];
  for (const v of variants ?? []) {
    if (!obj(v) || 'variants' in v || 'interior' in v) return null;
    const f: Record<string, unknown> = { ...own };
    for (const [k, x] of Object.entries(v)) { if (x === null) delete f[k]; else f[k] = x; }
    out.push(f as unknown as PeekSite);
  }
  out.push(own);
  return out.every((f) => wellFormed(f.heroRevisions) && wellFormed(f.interiorRevisions)) && readSites(out).length === out.length ? out : null;
}

export function formFor(s: PeekSite, origin: readonly number[], interior: unknown, hero: (id: string) => unknown): PeekSite | null {
  return formsOf(s)?.find((f) => inPlace(f, origin) && fits(f.interiorRevisions, interior) && fits(f.heroRevisions, hero(f.hero))) ?? null;
}
