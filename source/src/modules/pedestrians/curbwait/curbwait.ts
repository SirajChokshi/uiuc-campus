import { yawFromDir } from '../../../core/geo.ts';
import type { Agent } from '../agent.ts';
import { angleDiff } from '../util.ts';

interface Place { x: number; z: number; face: number; settled: boolean; since: number }
const places = new WeakMap<Agent, Place>();

function placeOf(a: Agent) {
  let q = places.get(a);
  if (!q || q.x !== a.waitX || q.z !== a.waitZ || a.timer < q.since) places.set(a, (q = { x: a.waitX, z: a.waitZ, face: a.face, settled: false, since: a.timer }));
  q.since = a.timer;
  return q;
}

export const curbFace = (a: Agent) => (a.state === 'wait' && places.has(a) ? placeOf(a).face : a.face);

export function toPlace(a: Agent, d: number) {
  const q = placeOf(a);
  if (d <= 0.2 || d >= 7 || a.timer >= 8) q.settled = true;
  else if (q.settled && d > 0.9) q.settled = false;
  if (q.settled) a.face = q.face;
  return !q.settled;
}

export function faceStep(a: Agent, d: number) {
  const q = placeOf(a), p = a.position;
  if (d < 0.8 || Math.abs(angleDiff(q.face, yawFromDir(a.waitX - p.x, a.waitZ - p.z))) < 0.6) a.face = q.face;
}

const stood = new WeakMap<Agent, Place>();
export function staysBy(a: Agent, d: number) {
  const L = a.group!.leader, q = places.get(L);
  if (!q || L.state !== 'wait') return false;
  if (d < 0.5) stood.set(a, q);
  else if (d < 1 && stood.get(a) === q) return true;
  else stood.delete(a);
  return false;
}
