import * as THREE from 'three/webgpu';
import { indoorSave } from '../render/indoor-save.ts';

type N = any;

export const shadeSave = indoorSave;

const PBR = (THREE as N).PhysicalLightingModel?.prototype.direct;

export function gateShade(model: N, direct: N, sun: N) {
  if (shadeSave && PBR && direct === PBR) model.keyGate = { lit: sun.greaterThan(0) };
}
