import type { Prop } from '../../../core/data.ts';
import type { Rules } from '../gis.ts';
import type { Graph } from '../graph.ts';

export function strayGate(g: Graph, rules: Rules, p: Prop, kind: string) {
  if (kind !== 'gate' || p.tags?.asset || rules.pick(p, true)) return false;
  return g.near(p.at[0], p.at[1], 12, (e) => e.cls === 'drive' && !e.hidden).some((h) => h.d < h.e.hw);
}
