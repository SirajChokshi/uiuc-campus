
export { Lane } from './port-queue.ts';
export const scoreFor = (d: number, scale = 300, facing = 0, weight = 1) => (weight * (1 + 0.4 * facing)) / (0.05 + d / scale);

export { fadesFor } from './portsight-fade.ts';
export { hideBeside, occlusion, Occlusion } from './portsight-walls.ts';

export const blockPath = (id: string) => `prebuilt/b/${id}.bin`;
export const isCut = (_g?: unknown) => false;
export class ModelOccluders { update(_off?: boolean) {} }
