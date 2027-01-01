import type * as THREE from 'three/webgpu';
import { NB } from '../../rig.ts';
import { RANGE } from '../../climb/pose/slots.ts';

interface Deform { drive(t: Float32Array, at: number, pivots: THREE.Vector3[], gain: number): void; TABLE: { to: number }[]; FIRST: number }
let found: Deform | null = null;
try {
  for (const m of Object.values(import.meta.glob<Deform>('../../climb/pose/deform/index.ts', { eager: true }))) found = m;
} catch {   }

const pivots: THREE.Vector3[] = [];
export function redress(t: Float32Array, o: number, rest: THREE.Vector3[]) {
  if (!found) return;
  const gain = t[o + (NB + found.FIRST) * 8 + 7];
  if (!(gain > 0)) return;
  for (let j = 0; j < found.TABLE.length; j++) pivots[j] = rest[found.TABLE[j].to];
  found.drive(t, o, pivots, gain);
}

export function still(t: Float32Array, o: number, keep: number) {
  const [first, n] = RANGE.runtime;
  for (let i = o + (NB + first) * 8, e = i + n * 8; i < e; i++) t[i] *= keep;
}
