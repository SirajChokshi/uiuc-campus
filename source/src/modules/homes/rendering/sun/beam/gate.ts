import * as THREE from 'three/webgpu';
import type { N } from '../../../hifi-reflect.ts';

const PBR = (THREE as N).PhysicalLightingModel?.prototype.direct;

export function gateSun(model: N, direct: N, reaches: N | null | undefined) {
  if (!PBR || direct !== PBR) return;
  model.keyGate = { get lit() { return reaches && !model.sheen ? reaches : null; } };
}
