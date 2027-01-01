import type { Assets } from '../../../core/assets.ts';
import { itemKind } from '../catalog.ts';
import type { FurnishOpts, Item, Npc } from '../furnish.ts';
import type { Rect } from '../geom.ts';
import type { Library } from '../library.ts';
import type { PRoom, Plan } from '../plan.ts';

export type Loaded = { items: Item[]; npcs: Npc[] };

export function exactModel(lib: Library, assets: Assets | undefined): NonNullable<FurnishOpts['exact']> {
  return (id, kind) => {
    if (!assets?.get(id) || id === kind) return null;
    const c = lib.choose(kind, id, {});
    return c && c.e.id === id && !lib.broken.has(c.key) ? c : null;
  };
}

export function pickFor(fallback: NonNullable<FurnishOpts['modelOf']>, exact: NonNullable<FurnishOpts['exact']>): NonNullable<FurnishOpts['modelOf']> {
  return (kind, src, r, vary) => {
    const p = r.src.space?.furniture?.find((q) => q.asset && (q.kind === src || itemKind(q.kind) === kind));
    return (p && exact(p.asset!, kind)) || fallback(kind, src, r, vary);
  };
}

export function furnishSpace(_plan: Plan, _r: PRoom, _o: FurnishOpts, _clear: Rect[], usual: (avoid?: Rect[], density?: number) => Loaded): Loaded {
  return usual();
}
