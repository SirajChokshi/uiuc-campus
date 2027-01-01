
import type { AssetEntry } from '../../../core/assets.ts';
import { isHifi } from '../../../core/stream.ts';
import { choose, classify, inSummer, setAside } from '../library.ts';
import { SPECIES, speciesIndex } from '../species.ts';
import { KINDS, type Kind } from './trees-species.ts';
import { hauntOf, isLocal } from './sctrees-area.ts';

const words = (...w: unknown[]) => ` ${w.filter((x) => typeof x === 'string').join(' ').toLowerCase().replace(/[^a-z]+/g, ' ').trim()} `;
const binomial = (s: unknown) => words(s).trim().split(' ').slice(0, 2).join(' ');
const SPECIES_ONCE = KINDS.filter((k, i) => KINDS.findIndex((o) => o.id === k.id) === i);

export const classOf = (e: AssetEntry) => { const r = classify(e); return r?.kind === 'tree' ? (isLocal(e) ? hauntOf(e, r.sp >= 0 ? r.sp : speciesIndex('maple')).sp : r.sp >= 0 ? r.sp : speciesIndex('maple')) : -1; };

export const isEvergreen = (e: AssetEntry) => !!(e.extra?.evergreen ?? SPECIES[classOf(e)]?.evergreen);

export function coveredBy(e: AssetEntry): string[] {
  const cls = SPECIES[classOf(e)]?.id;
  if (!cls) return [];
  const x = e.extra ?? {}, mine = SPECIES_ONCE.filter((k) => k.cls === cls);
  if (mine.length === 1) return [mine[0].id];
  const own = binomial(x.scientific_name), same = mine.find((k) => k.id === x.species) ?? mine.find((k) => own.includes(' ') && binomial(k.sci) === own);
  if (same) return [same.id];
  const said = words(x.species, e.id, x.common_name, e.name);
  const hit = mine.filter((k) => said.includes(words(k.id))).sort((a, b) => b.id.length - a.id.length)[0];
  return hit ? [hit.id] : [];
}

export function delivered(all: AssetEntry[], local = false): AssetEntry[] {
  return inSummer(all.filter((e) => !setAside(e) && classify(e) && isLocal(e) === local)).list.filter((e) => isHifi(e) && classOf(e) >= 0);
}

export function expected(list: AssetEntry[], perClass: number): AssetEntry[] {
  const groups = new Map<number, { e: AssetEntry; w: number }[]>();
  for (const e of list) {
    const c = classOf(e), w = typeof e.extra?.abundance_weight === 'number' ? e.extra.abundance_weight : 0.02;
    groups.set(c, [...(groups.get(c) ?? []), { e, w }]);
  }
  return [...groups.values()].flatMap((g) => choose(g, perClass, true).map((c) => c.e));
}

export function remaining(library: AssetEntry[], rank: number): number[] {
  const taken = new Set(library.flatMap(coveredBy));
  return KINDS.flatMap((k: Kind, i) => (k.rank <= rank && !taken.has(k.id) ? [i] : []));
}

export function share(library: { e: AssetEntry; a: { weight: number } }[], rank: number) {
  const by = new Map<string, { a: { weight: number } }[]>();
  for (const l of library) { const id = coveredBy(l.e)[0]; if (id) by.set(id, [...(by.get(id) ?? []), l]); }
  for (const [id, list] of by) {
    const same = KINDS.filter((k) => k.id === id);
    const was = same.filter((k) => k.rank <= Math.max(rank, Math.min(...same.map((q) => q.rank)))).reduce((n, k) => n + k.w, 0);
    const now = list.reduce((n, l) => n + l.a.weight, 0);
    if (now > 0 && now < was) for (const l of list) l.a.weight *= was / now;
  }
}
