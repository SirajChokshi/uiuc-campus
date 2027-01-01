import type { Ctx } from '../../../core/types.ts';
import { fittingOf } from '../hero-site.ts';
import type { HeroSpec } from '../hero-spec.ts';

interface Model { spec: { inset?: { building: string } }; unlamp?: (() => void)[] }

export function hostLamps(ctx: Ctx, s: HeroSpec): (() => void)[] {
  const H = ctx.services.heroes, out = new Set<Model>(), ids = [s.b.id, ...(fittingOf(s)?.joined ?? [])];
  if (!H) return [];
  for (const id of ids) { const h = H.get(id); if (h) out.add(h as unknown as Model); }
  for (const h of H.list ?? []) if (h.spec.inset && ids.includes(h.spec.inset.building)) out.add(h as unknown as Model);
  return [...out].flatMap((m) => m.unlamp ?? []);
}
