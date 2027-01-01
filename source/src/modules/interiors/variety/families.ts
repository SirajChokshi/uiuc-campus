import type { AssetEntry } from '../../../core/assets.ts';
import { usableEntry } from './floor.ts';

export interface Family {
  id: string; mix: 'group' | 'room';
  by: Map<string, AssetEntry>;
}
export class Families {
  private of = new Map<string, Family>();
  constructor(entries: Iterable<AssetEntry>) {
    const all = new Map<string, AssetEntry>();
    for (const e of entries) if (usableEntry(e) && !isArt(e)) all.set(e.id, e);
    for (const e of all.values()) {
      const root = e.extra?.variant_of;
      if (typeof root !== 'string' || !root || root === e.id) continue;
      let f = this.of.get(root);
      if (!f) {
        const base = all.get(root);
        this.of.set(root, (f = { id: root, mix: e.extra?.mix === 'group' ? 'group' : 'room', by: new Map(base ? [['', base]] : []) }));
      }
      if ([...f.by.values()].some((o) => !alike(o, e, 0.25))) continue;
      const letter = /_([a-z0-9])$/.exec(e.id)?.[1] ?? e.id;
      f.by.set(f.by.has(letter) ? e.id : letter, e);
      this.of.set(e.id, f);
    }
  }
  get(id: string) { const f = this.of.get(id); return f && f.by.size > 1 ? f : undefined; }
}

const isArt = (e: AssetEntry) => e.subcategory === 'art' || typeof e.extra?.art_family === 'string';
export function alike(a: AssetEntry, b: AssetEntry, slack: number) {
  const p = a.scale!.size_m!, q = b.scale!.size_m!;
  return (a.scale!.origin ?? 'ground_center') === (b.scale!.origin ?? 'ground_center') && Math.abs(p[0] / q[0] - 1) < slack && Math.abs(p[2] / q[2] - 1) < slack + 0.1 && Math.abs(p[1] / q[1] - 1) < 0.4;
}
