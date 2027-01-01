import type { AssetEntry } from '../../../core/assets.ts';

type Get = (id: string) => AssetEntry | undefined;

const SITES: Record<string, { props?: string[]; trees?: string[] }> = {
  sf_fronts_fix_west_movoc: { props: ['prop_ctown_fourth_green_mural'], trees: ['t22981'] },
};

export const frontInstalled = (get: Get | undefined, id: string) => !!get?.(id)?.extra?.storefront;

const taken = (get: Get | undefined, what: 'props' | 'trees') => new Set(Object.entries(SITES).flatMap(([id, s]) => (frontInstalled(get, id) ? s[what] ?? [] : [])));

export function frontsTake(entries: Iterable<AssetEntry>): Set<string> {
  const gone = new Set<string>();
  for (const e of entries) if (Object.hasOwn(SITES, e.id) && e.extra?.storefront) for (const id of SITES[e.id].props ?? []) gone.add(id);
  return gone;
}

export function frontsFell<H extends { gone?: (id: string) => boolean }>(hooks: H, get: Get | undefined): H {
  const gone = taken(get, 'trees');
  return gone.size ? { ...hooks, gone: (id: string) => gone.has(id) || !!hooks.gone?.(id) } : hooks;
}
