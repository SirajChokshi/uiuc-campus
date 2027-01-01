import type { Shrub } from '../api.ts';
import type { Layout, Plant } from '../layout.ts';
import { arrange, type Copy, type Gardens } from '../realism/planting-beds.ts';
import { SIZE, type Kind } from '../realism/planting-grow.ts';
import type { Site } from '../site.ts';
import { bedShrub } from '../exterior/planting-beds.ts';

const LEAST = 0.7;
const FILL = 0.85;
const REACH = 8, MOVE = 3;
const WOODY = new Set<Kind>(['boxwood', 'yew', 'viburnum', 'privet', 'hydrangea']);

type Source = Pick<Layout, 'plantsNear'> & { site: Pick<Site, 'roadGap' | 'keepGap'> };
type Replanted = Pick<Gardens, 'replaces' | 'sown'>;

export function foliageOf(q: Copy, site: Source['site']): Shrub | null {
  if (!WOODY.has(q.kind)) return null;
  const w = q.sx * SIZE[q.kind][0], h = q.sy * SIZE[q.kind][1];
  if (h < LEAST) return null;
  const r = Math.min((w / 2) * FILL, site.roadGap(q.x, q.z), site.keepGap(q.x, q.z));
  return r < 0.25 ? null : { x: q.x, y: q.y, z: q.z, r, h };
}

export class Thicket {
  private from: Source;
  private gardens?: Replanted;
  private known = new WeakMap<Plant | Copy, Shrub | null>();
  private near: { p?: Plant; s: Shrub }[] = [];
  private list: Shrub[] = [];
  private x = Infinity;
  private z = Infinity;
  private age = 0;

  constructor(from: Source, gardens?: Replanted) { this.from = from; this.gardens = gardens; }

  private of(key: Plant | Copy, make: () => Copy | undefined) {
    let s = this.known.get(key);
    if (s === undefined) { const q = make(); this.known.set(key, (s = q ? foliageOf(q, this.from.site) : null)); }
    return s;
  }

  around(x: number, z: number): readonly Shrub[] {
    if (Math.hypot(x - this.x, z - this.z) > MOVE || ++this.age > 120) {
      this.x = x; this.z = z; this.age = 0;
      this.near = [];
      for (const p of this.from.plantsNear(x, z, REACH)) {
        if (p.kind !== 'shrub' || p.sy < LEAST || this.gardens?.replaces(p)) continue;
        const s = this.of(p, () => { const f = bedShrub(p, this.from); if (f !== undefined) return f ?? undefined; const out: Copy[] = []; arrange(p, () => p.y, out); return out[0]; });
        if (s) this.near.push({ p, s });
      }
      if (this.gardens) for (const g of this.gardens.sown()) {
        if (Math.abs(g.x - x) > REACH + 4 || Math.abs(g.z - z) > REACH + 4) continue;
        for (const q of g.copies) if (WOODY.has(q.kind)) { const s = this.of(q, () => q); if (s) this.near.push({ s }); }
      }
      this.list = this.near.map((n) => n.s);
    } else if (this.near.some((n) => n.p?.hidden)) {
      this.near = this.near.filter((n) => !n.p?.hidden);
      this.list = this.near.map((n) => n.s);
    }
    return this.list;
  }

  touches(x: number, y: number, z: number) {
    for (const s of this.around(x, z)) if (Math.abs(y - s.y) < 1.5 && Math.hypot(s.x - x, s.z - z) < s.r + 1) return true;
    return false;
  }
}
