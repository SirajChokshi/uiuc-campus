import { Quaternion, Vector3 } from 'three';
import { RAPIER } from '../../../core/physics.ts';
import type { Car } from '../vehicle.ts';
import { clamp, type Slab } from '../impact/boxes.ts';
import type { Probe } from '../impact/corner.ts';
import type { Brush } from '../impact/glance.ts';
import type { Clip } from './deep.ts';

const NICK = 0.5, FADE = 0.35;

const reach = (s: Slab, ax: number, az: number) => s.hl * Math.abs(s.fx * ax + s.fz * az) + s.hw * Math.abs(-s.fz * ax + s.fx * az);

function pastPost(a: Slab, b: Slab, ux: number, uz: number, round: number, light: Brush | null, probe: Probe, fade: number): Clip | null {
  const way = a.fx * ux + a.fz * uz < 0 ? -1 : 1;
  if ((a.fx * ux + a.fz * uz) * way < 0.95) return null;
  const dx = b.x - a.x, dz = b.z - a.z, s = -uz * dx + ux * dz > 0 ? -1 : 1, nx = -uz * s, nz = ux * s;
  const wide = reach(a, nx, nz), long = reach(a, ux, uz);
  if (dx * ux + dz * uz < long * 0.5) return null;
  const gap = wide + (round || reach(b, nx, nz)) + dx * nx + dz * nz, span = clamp(wide - 0.1 - NICK, 0, fade);
  if (gap < 0.08 || (!light && (span < 0.02 || gap > NICK + span))) return null;
  const by = gap + 0.08, ox = a.x + nx * by, oz = a.z + nz * by;
  for (const k of [0.6, -0.6]) if (probe(a.x + ux * long * k, a.z + uz * long * k, nx, nz, wide + by + 0.2)) return null;
  for (const k of [1, 0, -1]) if (probe(ox + nx * (wide - 0.06) * k, oz + nz * (wide - 0.06) * k, ux, uz, long + 2)) return null;
  const G: Clip = { tx: ux, tz: uz, nx, nz, gap, bite: light?.bite ?? 1, cocked: 0, corner: 'edge' };
  if (!light) G.deep = clamp((gap - NICK) / span, 0.01, 1);
  return G;
}

const rot = new Quaternion(), fwd = new Vector3();

export function roundPost(v: Car, c: RAPIER.Collider, a: Slab, ux: number, uz: number, y: number, light: Brush | null, speed: number, probe: Probe, level: (y: number) => void): Brush | null {
  const T = v.chassis!.touch;
  if ((T && T.since < 0.4) || v.trailer || c.parent()?.isDynamic()) return light;
  const p = c.translation(), box = c.shapeType() === RAPIER.ShapeType.Cuboid ? c.halfExtents()! : null, r = box ? 0 : c.radius();
  fwd.set(0, 0, -1).applyQuaternion(rot.copy(c.rotation()));
  const l = Math.hypot(fwd.x, fwd.z) || 1;
  level(v.cur.y + clamp(y, 0.45, 1.6));
  return pastPost(a, { x: p.x, z: p.z, fx: fwd.x / l, fz: fwd.z / l, hw: box?.x ?? r, hl: box?.z ?? r }, ux, uz, r, light, probe, FADE * clamp((18 - speed) / 6, 0, 1)) ?? light;
}
