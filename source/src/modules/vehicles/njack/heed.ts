import type { V3 } from '../../../core/physics.ts';
import type { Actor } from '../../pedestrians/api.ts';

const SLACK = 0.35;
const watched = new WeakMap<Actor, { x: number; z: number }>();

export function heed(a: Actor, look: V3 | undefined, live: boolean) {
  if (look && live) watched.set(a, { x: look.x, z: look.z }); else watched.delete(a);
}

export function keepHeed(a: Actor, to: V3) {
  const was = watched.get(a);
  if (!was || a.state !== 'idle') return;
  const p = a.position, turn = Math.atan2(to.x - p.x, to.z - p.z) - Math.atan2(was.x - p.x, was.z - p.z);
  if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < SLACK) return;
  was.x = to.x; was.z = to.z;
  a.face(to);
}
