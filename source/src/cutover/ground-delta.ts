import type { WorldData } from '../core/data.ts';

type J = any;

export type Change = [0, J] | [1, Record<string, Change>, string[]?, string[]?] | [2, Step[]];
export type Step = number | [number] | [number, Change] | [null, J];

export interface MapDelta { v: 1;   sizes: Record<string, number>; change: Change; grounds: J }

export function apply(was: J, c: Change): J {
  if (c[0] === 0) return c[1];
  if (c[0] === 1) {
    const [, set, del, order] = c;
    for (const k of del ?? []) delete was[k];
    for (const k in set) was[k] = apply(was[k], set[k]);
    if (!order) return was;
    const out: J = {};
    for (const k of order) out[k] = was[k];
    return out;
  }
  const out: J[] = [];
  let at = 0;
  for (const s of c[1]) {
    if (typeof s === 'number') { for (const end = at + s; at < end; at++) out.push(was[at]); }
    else if (s[0] === null) out.push(s[1]);
    else if (s.length === 1) at = s[0];
    else { out.push(apply(was[s[0]], s[1])); at = s[0] + 1; }
  }
  return out;
}

export function rebuild(base: WorldData, d: MapDelta): WorldData {
  if (d.v !== 1) throw new Error(`map delta version ${d.v}`);
  const edits = d.change[0] === 1 ? d.change[1] : {};
  for (const k in d.sizes) if ((k !== 'flavor' || edits.flavor) && (base as J)[k]?.length !== d.sizes[k]) throw new Error(`map delta was made for another map (${k})`);
  return apply(base, d.change);
}
