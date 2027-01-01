import type { WorldData } from '../../../core/data.ts';
import { Geo, boundsOf } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { Site, inRect, type Item } from '../site.ts';
import { ZONES, onCampus } from '../zones.ts';
import { loose } from './undress.ts';

class Open extends Site {
  override blocked(x: number, z: number) { return this.rects.some((q) => inRect(q, x, z)) ? null : 'outside zone'; }
}

export function plannedDressing(data: WorldData, id: string): Item[] {
  const b = data.buildings.find((q) => q.id === id);
  if (!b || !onCampus(data.manifest)) return [];
  const q = boundsOf(b.polygon[0]), near = ZONES.filter((z) => !z.held && z.rects.some((r) => r[0] < q.maxX + 40 && r[2] > q.minX - 40 && r[1] < q.maxZ + 40 && r[3] > q.minZ - 40));
  if (!near.length) return [];
  const ctx = { data, geo: new Geo(data), services: {}, config: { quality: 'high', params: new URLSearchParams() } } as unknown as Ctx;
  return near.flatMap((z) => { const s = new Open(ctx, z.key, z.rects); z.content.plan(s); return s.items.filter(loose); });
}
