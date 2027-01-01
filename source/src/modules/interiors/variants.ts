import type { AssetEntry } from '../../core/assets.ts';
import type { Role } from './venue.ts';

const names = (v: unknown) => (Array.isArray(v) ? v : [v]).filter((q): q is string => typeof q === 'string' && !!q).map((q) => q.toLowerCase());

interface Variant { id: string; role: string; of: string[]; rooms: string[]; share: number }

export class Variants {
  private all: Variant[] = [];
  constructor(entries: Iterable<AssetEntry>) {
    for (const e of entries) {
      const x = e?.extra;
      if (e?.category !== 'materials' || x?.streamed !== true) continue;
      const tags = e.tags ?? [], role = ['floor', 'wall', 'ceiling'].find((r) => x.placement === r || e.subcategory === r || tags.includes(r)) ?? '';
      const of = names(x.variant_of), rooms = names(x.rooms);
      if (!of.length || x.buildings || x.businesses || !(rooms.length || tags.includes('indoor') || tags.includes('interior')) || tags.includes('outdoor')) continue;
      const share = Number(x.share);
      this.all.push({ id: e.id, role, of, rooms, share: share > 0 ? Math.min(1, share) : rooms.length ? 1 : 0 });
    }
  }
  pick(role: Role, finish: string | string[], rooms: string[], seed: number): string | undefined {
    const list = this.all.filter((v) => (!v.role || v.role === role) && v.of.includes([finish].flat().find((f) => !!f) ?? '') && (!v.rooms.length || v.rooms.some((r) => rooms.includes(r))));
    if (!list.length) return undefined;
    const own = list.filter((v) => v.rooms.length), from = own.length ? own : list;
    let h = seed | 0;
    for (const c of from[0].of[0]) h = Math.imul(h ^ c.charCodeAt(0), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    let u = ((h ^ (h >>> 12)) >>> 0) / 2 ** 32;
    const free = from.filter((v) => !v.share).length, rest = Math.max(0, 1 - from.reduce((s, v) => s + v.share, 0));
    for (const v of from) {
      u -= v.share || rest / (free + 1);
      if (u < 0) return v.id;
    }
    return free ? undefined : own[0]?.id;
  }
  get size() { return this.all.length; }
}
