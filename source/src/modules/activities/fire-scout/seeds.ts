import type { RoadGraph } from '../graph.ts';
import { SEEDS } from './seeds-data.ts';

const mix = (h: number, v: number) => Math.imul(h ^ (Math.round(v * 100) | 0), 16777619);

export function printOf(g: RoadGraph, start: number, reach: number): string {
  if (start < 0) return 'none';
  const [x, z] = g.nodes[start].at;
  let sum = 0, count = 0;
  for (const n of g.nodes) {
    if (Math.abs(n.at[0] - x) > reach || Math.abs(n.at[1] - z) > reach) continue;
    let h = mix(mix(mix(2166136261, n.at[0]), n.at[1]), n.width);
    for (const e of n.edges) { const o = g.nodes[e.to].at; h = mix(mix(mix(h, o[0]), o[1]), e.cost); }
    sum = (sum + h) | 0; count++;
  }
  return `${count}.${(sum >>> 0).toString(36)}`;
}

export const baking: { table: Record<string, number> | null } = { table: null };

const ALL = [0, 1, 2, 3, 4];

export function seedsFor(g: RoadGraph, origin: readonly [number, number], id: string, legLen: number) {
  const key = () => { const n = g.empty ? -1 : g.nearest([origin[0], origin[1]]); return `${id}#${printOf(g, n, legLen * 3)}`; };
  if (baking.table) { const t = baking.table, k = key(); return { tries: ALL, won: (w: number) => { t[k] = w; } }; }
  if (!Object.keys(SEEDS).some((k) => k.startsWith(`${id}#`))) return { tries: ALL, won: noop };
  const w = SEEDS[key()];
  return { tries: w === undefined ? ALL : w < 0 ? [] : [w], won: noop };
}
const noop = (_w: number) => {};
