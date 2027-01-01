import type { Bounds, XZ } from '../../core/data.ts';
import { boundsOf, inPolygon } from '../../core/geo.ts';
import type { InsetCut } from '../../core/insets.ts';
import type { HeroClearance, HeroCleared, HeroSpec } from './api.ts';

type What = Exclude<HeroCleared, 'all'>;
const ALL: What[] = ['props', 'allprops', 'fences', 'plants', 'trees', 'grass', 'vehicles'];
interface Zone { ring: XZ[]; b: Bounds; what: Set<What> }

const disc = ([x, z]: XZ, r: number): XZ[] => Array.from({ length: 16 }, (_, k) => [x + Math.cos((k / 8) * Math.PI) * r, z + Math.sin((k / 8) * Math.PI) * r]);

export class Clearance implements HeroClearance {
  readonly bare: XZ[][] = [];
  readonly sites: { buildingId: string | null; at: XZ; radius: number; id: string }[] = [];
  private ids = new Set<string>();
  private zones = new Map<What, Zone[]>(ALL.map((w) => [w, []]));

  cut(c: InsetCut, ground: (x: number, z: number) => number) {
    for (const v of c.volumes) if (v.polygon.some(([x, z]) => { const y = ground(x, z); return v.bottom <= y + 0.75 && v.top >= y + 0.5; })) this.zone(v.polygon, ['plants', 'trees', 'grass']);
  }
  add(spec: HeroSpec) {
    for (const id of spec.hide ?? []) this.ids.add(id);
    const [ox, , oz] = spec.origin, W = (p: XZ): XZ => [ox + p[0], oz + p[1]];
    for (const c of spec.clear ?? []) {
      const ring = c.polygon && c.polygon.length >= 3 ? c.polygon.map(W) : disc(W(c.at!), c.radius!);
      const asked: HeroCleared[] = Array.isArray(c.what) && c.what.length ? c.what : ['props', 'plants'];
      this.zone(ring, asked.includes('all') ? ALL : ALL.filter((w) => asked.includes(w)));
    }
  }
  private zone(ring: XZ[], what: What[]) {
    const z = { ring, b: boundsOf(ring), what: new Set(what) };
    if (z.what.has('allprops')) z.what.add('props').add('vehicles');
    for (const w of z.what) this.zones.get(w)!.push(z);
    if (z.what.has('grass')) this.bare.push(ring);
  }
  hides(id: string | undefined) { return id !== undefined && this.ids.has(id); }
  clears(what: What, x: number, z: number, id?: string) {
    if (this.hides(id)) return true;
    for (const q of this.zones.get(what)!) if (x >= q.b.minX && x <= q.b.maxX && z >= q.b.minZ && z <= q.b.maxZ && inPolygon([q.ring], x, z)) return true;
    return false;
  }
}
