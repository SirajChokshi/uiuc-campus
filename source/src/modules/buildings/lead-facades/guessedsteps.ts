
import type { Entrance } from '../../../core/data.ts';
import type { Model } from '../model.ts';

export function counted(m: Model, src: Entrance, given: boolean, drop: number) {
  if (!given) return drop;
  if (Math.min(drop, (src.steps ?? 0) * 0.16) < 0.3) return 0;
  return src.inferred && !src.ramp && !m.terraces?.length && !m.b.provenance?.overridden?.includes('entrances') ? drop : 0;
}
