import type { Prop } from '../../core/data.ts';
import { hash2 } from './util.ts';

type Want = string | string[] | [number, number];
type Src = Pick<Prop, 'id' | 'kind' | 'at' | 'tags' | 'height' | 'radius'>;
export interface Rule { model: string; kind: string; match: [string, Want][]; ids: string[]; fallback: boolean; form?: Form }
export interface Form {
    wires?: number[][];
    role?: Role;
    arm?: number;
    lit?: boolean;
    boom?: number;
}
export type Role = 'arm' | 'post' | 'walk' | 'button';

export function rulesOf(model: string, raw: unknown): Rule[] {
  return ([raw].flat() as ({ kind?: unknown; match?: Record<string, Want>; ids?: unknown; default?: unknown } | undefined)[]).flatMap((g) => {
    if (typeof g?.kind !== 'string') return [];
    return [{ model, kind: g.kind, match: g.match && typeof g.match === 'object' ? Object.entries(g.match) : [], ids: Array.isArray(g.ids) ? g.ids : [], fallback: g.default === true }];
  });
}

const isRange = (w: Want): w is [number, number] => Array.isArray(w) && w.length === 2 && typeof w[0] === 'number' && typeof w[1] === 'number';

function holds(key: string, want: Want, src: Src) {
  const v = (key === 'height' || key === 'radius' ? src[key] : undefined) ?? src.tags?.[key];
  if (v === undefined) return false;
  if (isRange(want)) { const n = parseFloat(String(v)); return n >= want[0] && n <= want[1]; }
  return Array.isArray(want) ? (want as string[]).some((w) => String(w) === String(v)) : String(want) === String(v);
}

interface Group { byId: Map<string, string>; rules: Rule[]; fallback?: string }

const PLAIN: Form = {};

export class Rules {
  private groups = new Map<string, Group>();
  private forms = new Map<string, Form>();
  form(model: string | undefined): Form { return (model && this.forms.get(model)) || PLAIN; }
  constructor(list: Rule[]) {
    for (const r of list) {
      if (r.form) this.forms.set(r.model, r.form);
      let g = this.groups.get(r.kind);
      if (!g) this.groups.set(r.kind, (g = { byId: new Map(), rules: [] }));
      for (const id of r.ids) if (!g.byId.has(id)) g.byId.set(id, r.model);
      if (r.match.length && !r.ids.length) g.rules.push(r);
      if (r.fallback) g.fallback ??= r.model;
    }
  }
  pick(src: Src, exact = false): string | undefined {
    const g = this.groups.get(src.kind);
    if (!g) return undefined;
    const named = g.byId.get(src.id);
    if (named) return named;
    let best = 0;
    const won = new Set<string>();
    for (const r of g.rules) {
      const n = r.match.length;
      if (n < best || !r.match.every(([k, w]) => holds(k, w, src))) continue;
      if (n > best) { best = n; won.clear(); }
      won.add(r.model);
    }
    if (!won.size) return exact ? undefined : g.fallback;
    return [...won][won.size === 1 ? 0 : Math.floor(hash2(Math.floor(src.at[0] / 160), Math.floor(src.at[1] / 160), 11) * won.size)];
  }
}
