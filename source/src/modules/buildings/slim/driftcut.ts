import type * as THREE from 'three/webgpu';
import { partsOf } from '../../../core/ranges.ts';
import type { Reach } from '../../../core/shadow-reach.ts';
import { castRuns } from '../casters.ts';

let boxes = new Float64Array(6 * 256);

export function castParts(caster: THREE.BufferGeometry, of: THREE.BufferGeometry, cam: THREE.Camera, reach: Reach | null) {
  const parts = partsOf.get(of);
  if (!parts) { caster.setDrawRange(0, Infinity); return true; }
  const n = parts.length;
  if (boxes.length < n * 6) boxes = new Float64Array(n * 12);
  for (let i = 0; i < n; i++) boxes.set(parts[i].box, i * 6);
  const span = castRuns(cam, reach, boxes, n);
  if (!span) return false;
  const a = parts[span[0]].start;
  caster.setDrawRange(a, parts[span[1]].end - a);
  return true;
}
