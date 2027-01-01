import { RAPIER, type Tag } from '../../../core/physics.ts';

const SLENDER = new Set(['meter', 'emergency_phone', 'floodlight', 'crossbuck', 'charger', 'drinking', 'mailbox', 'bike_repair', 'bin', 'litter_bin', 'bus_stop', 'prop']);
const DRESSED = /^[^:]+:([^:]+):\d+$/;
const DRESSED_POSTS = new Set(['lights', 'standard', 'mast', 'sail-mast', 'banner', 'festoon', 'wayfinder', 'wayfinding', 'marker', 'clock', 'street-clock', 'totem']);
const WIDEST = 0.75;

export function girth(c: RAPIER.Collider, t: Tag | undefined, lx: number, lz: number) {
  if (!t || !SLENDER.has(t.kind)) return 0;
  if (t.kind === 'prop' && t.id && !DRESSED_POSTS.has(DRESSED.exec(t.id)?.[1] ?? '')) return 0;
  const type = c.shapeType();
  if (type === RAPIER.ShapeType.Cylinder) return c.radius() * 2 <= WIDEST ? c.radius() : 0;
  if (type !== RAPIER.ShapeType.Cuboid) return 0;
  const e = c.halfExtents();
  if (!e || Math.max(e.x, e.z) * 2 > WIDEST) return 0;
  const q = c.rotation(), cs = 1 - 2 * q.y * q.y, sn = 2 * q.y * q.w;
  return Math.abs(lx * cs - lz * sn) * e.x + Math.abs(lx * sn + lz * cs) * e.z;
}
