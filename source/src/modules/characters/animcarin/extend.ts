import type { MotionExtension } from '../motionfx/registry.ts';
import { forcePose } from './force.ts';

export default { hook: () => forcePose } satisfies MotionExtension;
