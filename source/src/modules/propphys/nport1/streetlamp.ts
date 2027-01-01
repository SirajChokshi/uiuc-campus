import { GROUP, type Physics, type RAPIER, type V3 } from '../../../core/physics.ts';
import type { PropProfile, PropQuery } from '../api.ts';
import { CAR, moving } from '../kinds/build.ts';
import type { Moves } from '../kinds/table.ts';
import { STREET_LAMP_MASS, STREET_LAMP_SPEED, isLampPost } from './marks.ts';

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const LAMP: Moves = { family: 'lamp', stuff: 'metal', anchor: 'bolted', mass: 220, bands: [['topple', STREET_LAMP_SPEED]], lit: true, glass: true, sparks: true, debris: ['shards', 0.5] };
const marked = (p: PropProfile): PropProfile => Object.freeze({ ...p, fx: Object.freeze({ ...p.fx, streetLamp: true }) });
const METAL = marked(moving('lamp_roadway', LAMP, 'kind'));
const CONCRETE = marked(moving('lamp_roadway_concrete', { ...LAMP, stuff: 'stone', anchor: 'embedded', mass: 320, debris: ['chips', 0.7, 0xa8a49c] }, 'kind'));

export function streetLamp(q: PropQuery, weight: number): PropProfile | undefined {
  if (q.source !== 'world' || weight !== STREET_LAMP_MASS || !isLampPost(q.kind)) return undefined;
  return q.material === 'stone' ? CONCRETE : METAL;
}
export const isStreetLamp = (p: PropProfile | undefined) => p?.fx?.streetLamp === true;

export const lampStriker = (p: PropProfile, M: number) => (isStreetLamp(p) ? CAR * clamp(Math.sqrt(M / CAR), 0.85, 1.6) : M);

export function lampToll(p: PropProfile, M: number, tough: number, speed: number) {
  const heavy = p.material === 'stone' ? 1.15 : 1, k = clamp(Math.sqrt(1500 / M), 0.35, 1.15) * heavy;
  const share = clamp((0.2 + 1.2 / Math.max(1, speed)) * k, 0.08, 0.38);
  return { jolt: speed * share, loss: clamp((6 + (speed - STREET_LAMP_SPEED) * 0.6) * k * clamp(tough, 0.6, 1.2), 3, 16) };
}

export function fallWay(dx: number, dz: number, side: number, length: number, room: (x: number, z: number) => number): [number, number] {
  let best: [number, number] = [dx, dz], most = -1;
  for (const [a, s] of [[0.4, side], [0.75, side], [0.4, -side], [0.1, side], [1.1, side], [0.75, -side], [1.1, -side]]) {
    const c = Math.cos(a * s), n = Math.sin(a * s), x = dx * c - dz * n, z = dz * c + dx * n, free = room(x, z);
    if (free >= length * 0.9) return [x, z];
    if (free > most + 0.5) { most = free; best = [x, z]; }
  }
  return best;
}

export function fallOf(ph: Physics, t: { home: V3; size: V3 }, dx: number, dz: number, side: number) {
  const { x, y, z } = t.home, L = t.size.y;
  return fallWay(dx, dz, side, L, (ux, uz) => {
    const hit = ph.raycast({ x: x + ux * 0.5, y: y + 1.2, z: z + uz * 0.5 }, { x: ux, y: 0, z: uz }, L, GROUP.static);
    return hit ? hit.dist + 0.5 : L;
  });
}

export function shaft(t: { size: V3; mid: V3 }, col: RAPIER.Collider) {
  t.size.x = t.size.z = 0.3; t.mid.x = t.mid.z = 0;
  col.setHalfExtents({ x: 0.15, y: t.size.y / 2, z: 0.15 }); col.setTranslationWrtParent(t.mid);
}
