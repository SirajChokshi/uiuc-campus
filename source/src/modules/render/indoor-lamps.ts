import * as THREE from 'three/webgpu';
import { indoorSave } from './indoor-save.ts';
import { T, max, dot, type N } from './tsl.ts';

const PBR: N = (THREE as N).PhysicalLightingModel?.prototype.direct;

export const lampsSave = { on: indoorSave };

const gated = (m: N): boolean => lampsSave.on && !!PBR && !!m?.lampGate && Object.hasOwn(m, 'lampGate') && m.direct === m.lampGate;

export function lampGate(b: N): ((near: N, v: N) => N) | null {
  const model = b.context.lightingModel;
  if (!gated(model)) return null;
  const coat = !!model.clearcoat;
  return (near, v) => {
    const facing = dot(T.normalView, v);
    return near.and((coat ? max(facing, dot(T.clearcoatNormalView, v)) : facing).greaterThan(0));
  };
}
