import type { V3 } from '../../core/physics.ts';
import type { Body } from './body.ts';
import { wadeFeet } from './entry-awkward/wadein.ts';

export function turnBackSpot(body: Body, at: V3, yaw: number, seq: { entering: boolean; phase: string } | null) {
  if (!seq?.entering || seq.phase !== 'walk') return null;
  at = wadeFeet(seq, at);
  const f = body.floorAt(at.x, at.y + 0.6, at.z, 1.4), y = f?.y ?? at.y;
  const s = f && body.free(at.x, y, at.z) ? { x: at.x, y, z: at.z } : body.findSpot(at.x, y, at.z, { min: 0.1, max: 1.5, up: 0.6, down: 0.8 });
  return s && { x: s.x, y: s.y, z: s.z, yaw };
}
