import type { BufferGeometry } from 'three/webgpu';
import { refitJoints } from './index.ts';
import { restoreKnees } from './knees.ts';

export function settleJoints(geos: BufferGeometry[]) {
  restoreKnees(geos);
  refitJoints(geos);
}
