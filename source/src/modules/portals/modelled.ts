import type * as THREE from 'three/webgpu';
import { portalSpec } from '../../core/portal-doors.ts';
import type { Crossing } from '../../core/portals.ts';
import type { Ctx } from '../../core/types.ts';

export function modelledAt(ctx: Pick<Ctx, 'services' | 'assets'>, c: Crossing): { model: THREE.Object3D; measured: boolean; sure: boolean } | null {
  const H = ctx.services.heroes, d = c.door;
  if (c.way !== 'enter' || d.exact || !H?.get) return null;
  const h = H.get(c.buildingId);
  if (!h?.object) return null;
  const e = ctx.assets?.get?.(h.id), own = e && portalSpec(e, c.street?.at ?? d.at);
  if (!own?.width && d.placed) return null;
  const x = e?.extra as { portal?: unknown; hero?: { portal?: unknown } } | undefined, told = !!(x?.portal || x?.hero?.portal || h.spec.doors?.some((q) => (q as { portal?: object }).portal));
  return { model: h.object, measured: !!own?.width, sure: told || h.lod !== 0 };
}
