import type { Door, Model } from '../../../model.ts';
import { owned } from '../../../sites/_owned.ts';
import { TABLE } from './table.ts';

export type Leaf = 'glass' | 'glazed_wood' | 'wood' | 'metal';
export type Frame = 'frame' | 'classic' | 'gothic' | 'portal' | 'arch' | 'lintel';
export type Matter = 'stone' | 'brick' | 'concrete' | 'metal' | 'wood' | 'shingle';

export interface Facts {
  leaves?: number;
  units?: number;
  leaf?: Leaf;
  face?: 'panel' | 'plank' | 'slab' | 'steel';
  lit?: 'small' | 'half' | 'full' | 'grid';
  color?: number;
  sides?: number;
  narrow?: boolean;
  tall?: boolean;
  bars?: boolean;
  transom?: 'flat' | 'fan' | 'seg';
  high?: boolean;
  frame?: Frame;
  matter?: Matter;
  tint?: number;
  heavy?: boolean;
  arch?: 'round' | 'seg' | 'pointed';
  head?: 'tri' | 'seg';
  broken?: boolean;
  key?: boolean;
  cover?: 'flat' | 'gable' | 'hip' | 'curved';
  coverTint?: number;
  coverMatter?: Matter;
  roof?: 'flat' | 'gable' | 'hip' | 'shed' | 'curved' | 'dome';
  roofMatter?: 'fabric' | 'glass' | 'shingle' | 'concrete' | 'stone' | 'copper' | 'metal' | 'wood';
  roofTint?: number;
  fasciaTint?: number;
  rail?: 'one' | 'two';
  railTint?: number;
  lamp?: 'one' | 'pair' | 'over' | 'hang';
  lampKind?: 'globe' | 'tube' | 'lantern';
  lampTint?: number;
  bare?: boolean;
}

export const KEYS: Record<string, keyof Facts> = {
  n: 'leaves', u: 'units', l: 'leaf', f: 'face', g: 'lit', c: 'color', s: 'sides', w: 'narrow', t: 'tall', b: 'bars',
  o: 'transom', h: 'high', r: 'frame', m: 'matter', i: 'tint', v: 'heavy', a: 'arch', p: 'head', k: 'broken', y: 'key',
  d: 'cover', e: 'coverTint', q: 'coverMatter', x: 'bare',
  R: 'roof', M: 'roofMatter', C: 'roofTint', H: 'rail', I: 'railTint', L: 'lamp', K: 'lampKind', T: 'lampTint', F: 'fasciaTint',
};
const COUNTS = new Set(['n', 'u', 's']), COLORS = new Set(['c', 'i', 'e', 'C', 'I', 'T', 'F']);

export function decode(text: string): Facts {
  const out: Record<string, unknown> = {};
  for (const t of text.split(' ')) {
    const k = t[0], v = t.slice(1), name = KEYS[k];
    if (!name) continue;
    out[name] = !v ? true : COUNTS.has(k) ? Number(v) : COLORS.has(k) ? parseInt(v, 16) : v;
  }
  return out as Facts;
}

interface Row { x: number; z: number; text: string; facts?: Facts }
let index: Map<string, Row[]> | undefined;
function rowsOf(id: string) {
  if (!index) {
    index = new Map();
    for (const line of TABLE.split('\n')) {
      if (!line) continue;
      const [key, ...rows] = line.split('|');
      index.set(key, rows.map((r) => { const [x, z, ...rest] = r.split(' '); return { x: Number(x), z: Number(z), text: rest.join(' ') }; }));
    }
  }
  return index.get(id);
}

export const surveyed = (m: Model) => !(m as Model & { site?: unknown }).site && !!rowsOf(m.id) && !owned(m.id);

const known = new WeakMap<Door['src'], Facts>();
const seen = new WeakSet<Door[]>();

export function factsFor(m: Model, o: Door): Facts | undefined {
  const doors = m.doors;
  if (doors && !seen.has(doors)) {
    seen.add(doors);
    if (surveyed(m)) for (const r of rowsOf(m.id)!) {
      let best: Door | undefined, least = 0.3;
      for (const k of doors) {
        const d = Math.hypot(k.src.at[0] - r.x, k.src.at[1] - r.z);
        if (d < least) { least = d; best = k; }
      }
      if (best) known.set(best.src, (r.facts ??= decode(r.text)));
    }
  }
  return known.get(o.src);
}
export const tellDoor = (o: Door, f: Facts) => { known.set(o.src, f); };
