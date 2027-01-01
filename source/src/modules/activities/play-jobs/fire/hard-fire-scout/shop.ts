import type { Building, XZ } from '../../../../../core/data.ts';
import { yawForward } from '../../../../../core/geo.ts';
import type { Sites } from '../../../sites.ts';

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const byId = new WeakMap<Sites, Map<string, { name: string; storefront?: string }>>();

export function tenant(sites: Sites, b: Building, id: string): boolean {
  if (sites.data.manifest.fixture) return false;
  let all = byId.get(sites);
  if (!all) byId.set(sites, (all = new Map((sites.data.businesses ?? []).filter((s) => s?.name).map((s) => [s.id, s]))));
  const s = all.get(id);
  if (!s || s.storefront === 'whole_building') return false;
  const own = key(b.name ?? ''), name = key(s.name);
  return !(own && (own.includes(name) || name.includes(own)));
}

export function holdsFront(wall: { at: XZ; along: XZ; out: XZ; width: number }, front: XZ, yaw: number | undefined, span = 8): boolean {
  const dx = front[0] - wall.at[0], dz = front[1] - wall.at[1];
  const u = dx * wall.along[0] + dz * wall.along[1], o = dx * wall.out[0] + dz * wall.out[1];
  if (Math.abs(u) > wall.width / 2 + Math.min(span, 12) / 2 + 2) return false;
  if (yaw === undefined || !Number.isFinite(yaw)) return Math.abs(o) < 14;
  const n = yawForward(yaw);
  return n[0] * wall.out[0] + n[1] * wall.out[1] > 0.5 && Math.abs(o) < 8;
}
